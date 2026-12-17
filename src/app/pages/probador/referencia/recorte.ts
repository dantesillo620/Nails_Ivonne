import { MEDIDAS, contornoDe, type Contorno } from '../contorno';
import type { Dedo, Forma } from '../opciones';
import type { Calca } from '../retrato';
import { analizar, type Esmalte } from './esmalte';
import { leerReceta, type Receta } from './receta';
import type { Region } from './modelo';
import {
  RENGLONES,
  TODOS,
  formaDe,
  fuenteDe,
  mejorMano,
  orientar,
  pistasDe,
  repartir,
  type ColorEn,
  type Una,
} from './unas';

export interface UnasDeFoto {
  calcas: Record<Dedo, Calca>;
  /** Lo necesario para armarlas en 3D. */
  esmaltes: Record<Dedo, Esmalte>;
  /** Prueba: el mismo diseño hecho con código (ver receta.ts). */
  recetas: Record<Dedo, Receta>;
  modo?: 'foto' | 'codigo';
  /** Uñas que sí se vieron en la foto; las demás se copian de estas. */
  reparto: Partial<Record<Dedo, Una>>;
  forma: Forma;
  /** Largo entre ancho, igual para las cinco. */
  proporcion: number;
}

/** Tamaño con el que trabaja la red en cada mirada. */
const LADO_LEJOS = 416;
const LADO_CERCA = 576;

/** Va bajando el modelo mientras la clienta elige su foto. */
export async function prepararModelo(): Promise<void> {
  await (await import('./modelo')).cargar();
}

/** Busca las uñas de una foto y las recorta. Nulo si no se ve ninguna. */
export async function unasDeFoto(foto: HTMLCanvasElement): Promise<UnasDeFoto | null> {
  const [{ detectarUnas }, manos] = await Promise.all([
    import('./modelo'),
    // Saber dónde está la mano ayuda a nombrar los dedos; sin ella también se puede.
    import('../deteccion').catch(() => null),
  ]);
  const pistasEn = async (parte: Region) =>
    manos ? (await manos.buscarManos(foto, parte).catch(() => [])).flatMap(pistasDe) : [];
  const color = lector(foto);
  const todo: Region = { x: 0, y: 0, ancho: foto.width, alto: foto.height };
  let pistas = await pistasEn(todo);
  let mano = mejorMano(orientar(await detectarUnas(foto, todo, LADO_LEJOS), color, pistas));
  if (mano.length === 0) return null;

  // Segunda mirada, ya de cerca: las orillas de cada uña salen mucho más precisas.
  const margen = Math.max(...mano.map((u) => u.largo));
  const cerca = alrededor(mano, todo, margen * 1.3);
  if (pistas.length === 0) pistas = await pistasEn(alrededor(mano, todo, margen * 4));
  const otra = mejorMano(orientar(await detectarUnas(foto, cerca, LADO_CERCA), color, pistas));
  if (otra.length >= mano.length) mano = otra;

  const reparto = repartir(mano, pistas);
  const { forma, proporcion } = formaDe(Object.values(reparto));
  const calcas = Object.fromEntries(
    TODOS.map((d) => [d, recortar(foto, fuenteDe(reparto, d), d, forma, proporcion)]),
  ) as Record<Dedo, Calca>;
  const esmaltes = Object.fromEntries(
    TODOS.map((d) => [d, esmalteDe(calcas[d], contornoDe(forma, MEDIDAS[d].ancho, proporcion))]),
  ) as Record<Dedo, Esmalte>;
  const recetas = Object.fromEntries(
    TODOS.map((d) => [
      d,
      leerReceta(esmaltes[d], contornoDe(forma, MEDIDAS[d].ancho, proporcion), calcas[d].pxPorMm),
    ]),
  ) as Record<Dedo, Receta>;
  return { calcas, esmaltes, recetas, reparto, forma, proporcion };
}

/** El recorte sin su margen, ya separado en color, relieve y metal. */
function esmalteDe(calca: Calca, c: Contorno): Esmalte {
  const w = Math.round(calca.ancho * calca.pxPorMm);
  const h = Math.round(calca.largo * calca.pxPorMm);
  const ctx = calca.lienzo.getContext('2d')!;
  const x = Math.round(calca.origenX - w / 2);
  const y = Math.round(calca.origenY - h);
  return analizar(ctx.getImageData(x, y, w, h), c, calca.pxPorMm);
}

/** Lee colores de una copia chica de la foto. */
function lector(foto: HTMLCanvasElement): ColorEn {
  const k = Math.min(1, 640 / Math.max(foto.width, foto.height));
  const lienzo = document.createElement('canvas');
  const w = (lienzo.width = Math.max(1, Math.round(foto.width * k)));
  const h = (lienzo.height = Math.max(1, Math.round(foto.height * k)));
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(foto, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return (x, y) => {
    const i = Math.round(x * k);
    const j = Math.round(y * k);
    if (i < 0 || j < 0 || i >= w || j >= h) return null;
    const p = (j * w + i) * 4;
    return [data[p], data[p + 1], data[p + 2]];
  };
}

function alrededor(mano: readonly Una[], todo: Region, margen: number): Region {
  const x0 = Math.max(0, Math.min(...mano.map((u) => u.x)) - margen);
  const y0 = Math.max(0, Math.min(...mano.map((u) => u.y)) - margen);
  const x1 = Math.min(todo.ancho, Math.max(...mano.map((u) => u.x)) + margen);
  const y1 = Math.min(todo.alto, Math.max(...mano.map((u) => u.y)) + margen);
  return { x: x0, y: y0, ancho: x1 - x0, alto: y1 - y0 };
}

/** Cuánto se mete el recorte (fracción del ancho) para no llevarse piel ni fondo. */
const ORILLA = 0.045;
/** Lo más que se recorta de un lado si ahí todavía se ve piel. */
const ORILLA_MAXIMA = 0.2;
/** Del lado de la cutícula suele colarse más. */
const CUTICULA_MAXIMA = 0.32;
const PX_POR_MM = 16;

/**
 * Pasa la uña de la foto a la medida del dedo: se endereza y cada renglón se estira de orilla
 * a orilla, así la forma queda perfecta y no se cuela nada de piel.
 */
function recortar(
  foto: HTMLCanvasElement,
  u: Una,
  dedo: Dedo,
  forma: Forma,
  proporcion: number,
): Calca {
  const ancho = MEDIDAS[dedo].ancho;
  const largo = ancho * proporcion;
  const margen = ancho * 0.1;
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round((ancho + margen * 2) * PX_POR_MM);
  lienzo.height = Math.round((largo + margen * 2) * PX_POR_MM);
  const origenX = (ancho / 2 + margen) * PX_POR_MM;
  const origenY = (largo + margen) * PX_POR_MM;

  // Uña derecha, con la punta arriba, a un tamaño parecido al final y con algo de piel.
  const w = Math.round(ancho * PX_POR_MM * 1.6);
  const h = Math.round(largo * PX_POR_MM);
  const derecha = document.createElement('canvas');
  derecha.width = w;
  derecha.height = h;
  const d = derecha.getContext('2d', { willReadFrequently: true })!;
  d.imageSmoothingQuality = 'high';
  d.translate(w / 2, h / 2);
  d.scale((ancho * PX_POR_MM) / u.ancho, h / u.largo);
  d.rotate(-u.angulo);
  d.translate(-u.x, -u.y);
  d.drawImage(foto, 0, 0);
  const o = orillas(d.getImageData(0, 0, w, h), u, ancho * PX_POR_MM);

  const ctx = lienzo.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const c = contornoDe(forma, ancho, proporcion);
  for (let y = 0; y < h; y++) {
    const t = (y + 0.5) / h;
    const medio = c.medioAncho(t * largo) * PX_POR_MM;
    if (medio < 0.5) continue;
    const ts = o.cuticula + t * (1 - o.cuticula - o.punta);
    const izq = w / 2 + (en(u.izquierda, ts) + o.izquierda) * ancho * PX_POR_MM;
    const der = w / 2 + (en(u.derecha, ts) - o.derecha) * ancho * PX_POR_MM;
    if (der - izq < 1) continue;
    ctx.drawImage(
      derecha,
      izq,
      Math.min(h - 1, Math.max(0, h * (1 - ts) - 0.5)),
      der - izq,
      1,
      origenX - medio,
      origenY - y - 1,
      medio * 2,
      1.6,
    );
  }
  return { lienzo, pxPorMm: PX_POR_MM, origenX, origenY, ancho, largo };
}

interface Orillas {
  izquierda: number;
  derecha: number;
  cuticula: number;
  punta: number;
}

type Color = readonly [number, number, number];

/**
 * Cuánto hay que meterse de cada lado: si la uña es de otro color que la piel y en la orilla
 * todavía hay piel, se recorta un poco más. En uñas nude no se nota, y se deja como está.
 */
function orillas(img: ImageData, u: Una, anchoPx: number): Orillas {
  const { data, width: w, height: h } = img;
  const enUna = (x: number, t: number): Color => {
    const i = Math.min(w - 1, Math.max(0, Math.round(w / 2 + x * anchoPx)));
    const j = Math.min(h - 1, Math.max(0, Math.round((1 - t) * h)));
    const p = (j * w + i) * 4;
    return [data[p], data[p + 1], data[p + 2]];
  };
  const serie = (desde: number, hasta: number, n = 9) =>
    Array.from({ length: n }, (_, i) => desde + ((hasta - desde) * i) / (n - 1));

  // Piel: a los lados de la mitad de la cutícula. Uña: el centro.
  const piel = colorMedio(
    serie(0.12, 0.45).flatMap((t) => [
      enUna(en(u.izquierda, t) - 0.13, t),
      enUna(en(u.derecha, t) + 0.13, t),
    ]),
  );
  const centro = serie(0.25, 0.8).flatMap((t) => serie(-0.2, 0.2, 5).map((x) => enUna(x, t)));
  const dedo = colorMedio(serie(-0.2, 0.2).map((x) => enUna(x, 0.01)));
  const fija = { izquierda: ORILLA, derecha: ORILLA, cuticula: ORILLA, punta: ORILLA };
  if (centro.filter((c) => lejos(c, piel) < 70).length > centro.length * 0.25) return fija;

  const recorrer = (puntos: (m: number) => Color[], maxima = ORILLA_MAXIMA, otra = piel) => {
    let m = ORILLA;
    while (m < maxima) {
      const colores = puntos(m);
      const conPiel = colores.filter((c) => Math.min(lejos(c, piel), lejos(c, otra)) < 55);
      if (conPiel.length < colores.length * 0.4) break;
      m += 0.015;
    }
    return m;
  };
  const alto = serie(0.2, 0.75);
  const lado = serie(-0.2, 0.2);
  return {
    izquierda: recorrer((m) => alto.map((t) => enUna(en(u.izquierda, t) + m, t))),
    derecha: recorrer((m) => alto.map((t) => enUna(en(u.derecha, t) - m, t))),
    // La piel de la cutícula recibe otra luz: solo cuenta si tira a piel y no a esmalte.
    cuticula: recorrer(
      (m) => lado.map((x) => enUna(x, m)),
      CUTICULA_MAXIMA,
      lejos(dedo, piel) < 130 && lejos(dedo, colorMedio(centro)) > 90 ? dedo : piel,
    ),
    punta: recorrer((m) => lado.map((x) => enUna(x, 1 - m))),
  };
}

const lejos = (a: Color, b: Color) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function colorMedio(colores: readonly Color[]): Color {
  const canal = (i: 0 | 1 | 2) =>
    colores.map((c) => c[i]).sort((a, b) => a - b)[Math.floor(colores.length / 2)];
  return [canal(0), canal(1), canal(2)];
}

function en(perfil: readonly number[], t: number): number {
  const p = Math.min(RENGLONES - 1, Math.max(0, t * RENGLONES - 0.5));
  const i = Math.min(RENGLONES - 2, Math.floor(p));
  return perfil[i] + (perfil[i + 1] - perfil[i]) * (p - i);
}
