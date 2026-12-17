import { MEDIDAS, contornoDe } from '../contorno';
import { colocarEnMano, type Punto } from '../colocar';
import type { Calca } from '../retrato';
import { DEDOS, FORMAS, type Dedo, type Forma } from '../opciones';

/**
 * Las uñas de la foto que trae la clienta: dónde está cada una, ajustar el contorno a su
 * borde y recortarlas para pegarlas en otra mano. Sin Three.js ni Angular.
 */

export interface Recorte {
  /** Cutícula, en píxeles de la foto. */
  x: number;
  y: number;
  /** Giro en radianes: 0 = la uña apunta hacia arriba de la foto. */
  angulo: number;
  /** Ancho de la uña en píxeles de la foto. */
  ancho: number;
  /** Largo de la uña entre su ancho. */
  proporcion: number;
  /** Si no se ve en la foto, se usa la uña de otro dedo. */
  visible: boolean;
}

export type Recortes = Record<Dedo, Recorte>;

export const PROPORCION_MIN = 0.8;
export const PROPORCION_MAX = 3;

/** Imagen reducida alrededor de una uña, para buscar su borde. */
export interface Parche {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Esquina del parche en la foto y píxeles del parche por píxel de la foto. */
  x0: number;
  y0: number;
  escala: number;
  /** Color de la piel junto a la cutícula (null si no se sabe dónde está el dedo). */
  piel: readonly [number, number, number] | null;
}

const porDedo = <T>(f: (d: Dedo) => T): Record<Dedo, T> =>
  Object.fromEntries(DEDOS.map((d) => [d.valor, f(d.valor)])) as Record<Dedo, T>;

/** Primer lugar de cada uña según los puntos de la mano. */
export function recortesDeMano(puntos: readonly Punto[]): Recortes {
  const base = colocarEnMano(puntos);
  return porDedo((d) => ({
    x: base[d].x,
    y: base[d].y,
    angulo: base[d].angulo,
    ancho: base[d].pxPorMm * MEDIDAS[d].ancho,
    proporcion: 1.5 * base[d].escorzo,
    visible: true,
  }));
}

/** Sin mano en la foto (solo tips, o muy de cerca): una uña al centro para acomodarla. */
export function recorteAlCentro(ancho: number, alto: number): Recortes {
  const w = Math.min(ancho, alto) * 0.22;
  return porDedo((d) => ({
    x: ancho / 2,
    y: alto / 2 + w * 0.8,
    angulo: 0,
    ancho: w,
    proporcion: 1.6,
    visible: d === 'medio',
  }));
}

// ---------- Ajustar al borde ----------

interface PuntoBorde {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

const bordes = new Map<string, readonly PuntoBorde[]>();

/** Puntos del contorno (ancho = 1, cutícula en el origen, punta hacia -y) y su normal hacia afuera. */
export function borde(forma: Forma, proporcion: number): readonly PuntoBorde[] {
  const p = Math.round(proporcion * 20) / 20;
  const clave = `${forma}-${p}`;
  const listo = bordes.get(clave);
  if (listo) return listo;

  const c = contornoDe(forma, 1, p);
  const lado: { x: number; y: number }[] = [];
  const pasos = 160;
  for (let i = 0; i <= pasos; i++) {
    const y = (i / pasos) * p;
    lado.push({ x: c.medioAncho(y), y: -y });
  }
  const vuelta = [...lado, ...lado.map((q) => ({ x: -q.x, y: q.y })).reverse()];
  // Puntos a distancias iguales sobre el contorno.
  const acumulado = [0];
  for (let i = 1; i < vuelta.length; i++) {
    acumulado.push(
      acumulado[i - 1] + Math.hypot(vuelta[i].x - vuelta[i - 1].x, vuelta[i].y - vuelta[i - 1].y),
    );
  }
  const total = acumulado[acumulado.length - 1];
  const puntos: PuntoBorde[] = [];
  const N = 44;
  let j = 1;
  for (let i = 0; i < N; i++) {
    const s = ((i + 0.5) / N) * total;
    while (acumulado[j] < s) j++;
    const a = vuelta[j - 1];
    const b = vuelta[j];
    const t = (s - acumulado[j - 1]) / (acumulado[j] - acumulado[j - 1] || 1);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    // El contorno se recorre por la derecha hacia la punta: afuera queda a la derecha del paso.
    puntos.push({ x: a.x + dx * t, y: a.y + dy * t, nx: -dy / l, ny: dx / l });
  }
  bordes.set(clave, puntos);
  return puntos;
}

/** Diferencia de tono con la piel, casi sin contar la sombra (la piel oscura sigue siendo piel). */
function distintoDePiel(
  data: Uint8ClampedArray,
  i: number,
  piel: readonly [number, number, number],
): number {
  const s = data[i] + data[i + 1] + data[i + 2] + 30;
  const p = piel[0] + piel[1] + piel[2] + 30;
  const a = (data[i] / s - piel[0] / p) * 255;
  const b = (data[i + 1] / s - piel[1] / p) * 255;
  const c = (data[i + 2] / s - piel[2] / p) * 255;
  const l = (s - p) / 24;
  return Math.sqrt(a * a + b * b + c * c + l * l);
}

/**
 * Qué tanto coincide el contorno con un borde de la imagen (0 a 1): la diferencia de color
 * entre lo que queda justo adentro y justo afuera, en promedio de todo el contorno.
 */
export function coincide(parche: Parche, r: Omit<Recorte, 'visible'>, forma: Forma): number {
  const w = r.ancho * parche.escala;
  const ox = (r.x - parche.x0) * parche.escala;
  const oy = (r.y - parche.y0) * parche.escala;
  const cos = Math.cos(r.angulo) * w;
  const sin = Math.sin(r.angulo) * w;
  const { data, width, height, piel } = parche;
  const lista = borde(forma, r.proporcion);
  const d = 0.07;
  let suma = 0;
  for (const p of lista) {
    const ax = p.x - p.nx * d;
    const ay = p.y - p.ny * d;
    const bx = p.x + p.nx * d;
    const by = p.y + p.ny * d;
    const x1 = (ox + ax * cos - ay * sin) | 0;
    const y1 = (oy + ax * sin + ay * cos) | 0;
    const x2 = (ox + bx * cos - by * sin) | 0;
    const y2 = (oy + bx * sin + by * cos) | 0;
    if (
      x1 < 0 ||
      y1 < 0 ||
      x2 < 0 ||
      y2 < 0 ||
      x1 >= width ||
      x2 >= width ||
      y1 >= height ||
      y2 >= height
    ) {
      continue;
    }
    const i = (y1 * width + x1) * 4;
    const k = (y2 * width + x2) * 4;
    const dr = data[i] - data[k];
    const dg = data[i + 1] - data[k + 1];
    const db = data[i + 2] - data[k + 2];
    // Con tope: un tramo muy marcado no compensa al resto del contorno.
    let borde = Math.min(1, Math.sqrt(dr * dr + dg * dg + db * db) / 80);
    if (piel) {
      // Junto a la cutícula y a los lados, afuera de la uña hay piel. Si no la hay, es la
      // orilla del dedo contra el fondo, que suele marcarse más que la de la uña.
      if (-p.y < r.proporcion * 0.6) {
        borde *= 0.7 + 0.3 * Math.max(0, 1 - distintoDePiel(data, k, piel) / 26);
      }
      // Y lo de adentro no debe parecer piel.
      borde = 0.85 * borde + 0.15 * Math.min(1, distintoDePiel(data, i, piel) / 22);
    }
    suma += borde;
  }
  return suma / lista.length;
}

/** Números al azar repetibles (la misma foto da siempre el mismo resultado). */
function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Busca, cerca del lugar inicial, el contorno que mejor sigue el borde de la uña. */
export function ajustarAlBorde(
  parche: Parche,
  inicial: Recorte,
  forma: Forma,
  rango: readonly number[] = [0.3, 0.45, 0.35, 0.5, 0.25],
  intentos = 1400,
  /** Al cambiar el ancho, conserva el largo (uñas marcadas a mano). */
  conservarLargo = false,
): { recorte: Recorte; puntos: number } {
  const al = azar(91);
  const dir = { c: Math.cos(inicial.angulo), s: Math.sin(inicial.angulo) };
  // Cambios: a lo ancho, a lo largo, ancho, proporción y giro.
  const aplicar = (v: readonly number[]): Recorte => {
    const lx = v[0] * inicial.ancho;
    const ly = v[1] * inicial.ancho;
    return {
      x: inicial.x + lx * dir.c - ly * dir.s,
      y: inicial.y + lx * dir.s + ly * dir.c,
      angulo: inicial.angulo + v[4],
      ancho: inicial.ancho * Math.exp(v[2]),
      proporcion: Math.min(
        PROPORCION_MAX,
        Math.max(
          PROPORCION_MIN,
          inicial.proporcion * Math.exp(conservarLargo ? v[3] - v[2] : v[3]),
        ),
      ),
      visible: inicial.visible,
    };
  };
  const valor = (v: readonly number[]) => {
    let castigo = 0;
    for (let i = 0; i < 5; i++) castigo += (v[i] / rango[i]) ** 2;
    return coincide(parche, aplicar(v), forma) - 0.022 * castigo;
  };

  let mejor = [0, 0, 0, 0, 0];
  let puntos = valor(mejor);
  for (const [parte, alcance] of [
    [1, 1],
    [0.36, 0.4],
    [0.25, 0.15],
    [0.18, 0.06],
  ]) {
    const centro = mejor;
    for (let n = 0; n < intentos * parte; n++) {
      const v = centro.map((m, i) => {
        const x = m + (al() * 2 - 1) * rango[i] * alcance;
        return Math.max(-rango[i] * 1.2, Math.min(rango[i] * 1.2, x));
      });
      const p = valor(v);
      if (p > puntos) {
        puntos = p;
        mejor = v;
      }
    }
  }
  const recorte = aplicar(mejor);
  return { recorte, puntos: coincide(parche, recorte, forma) };
}

/** Ajusta las cinco uñas y elige la forma que mejor les queda a todas. */
export function ajustarTodas(
  parches: Record<Dedo, Parche>,
  iniciales: Recortes,
): { recortes: Recortes; forma: Forma; puntos: Record<Dedo, number> } {
  let mejor: { recortes: Recortes; forma: Forma; puntos: Record<Dedo, number> } | null = null;
  let mejorSuma = -1;
  for (const { valor: forma } of FORMAS) {
    const r = porDedo((d) => ajustarAlBorde(parches[d], iniciales[d], forma));
    // Los tres mejores dedos deciden la forma: los tapados o de lado no cuentan.
    const orden = DEDOS.map((d) => r[d.valor].puntos).sort((a, b) => b - a);
    const suma = orden[0] + orden[1] + orden[2];
    if (suma > mejorSuma) {
      mejorSuma = suma;
      mejor = {
        forma,
        recortes: porDedo((d) => r[d].recorte),
        puntos: porDedo((d) => r[d].puntos),
      };
    }
  }
  return mejor!;
}

/** Copia el pedazo de foto alrededor de una uña, a un tamaño fijo (navegador). */
export function parcheDe(foto: HTMLCanvasElement, r: Recorte, conPiel = true): Parche {
  const lado = r.ancho * 5.2;
  const escala = 190 / lado;
  // La uña va de la cutícula hacia su punta: el centro queda a media uña.
  const cx = r.x + Math.sin(r.angulo) * r.ancho * 0.8;
  const cy = r.y - Math.cos(r.angulo) * r.ancho * 0.8;
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 190;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  const x0 = cx - lado / 2;
  const y0 = cy - lado / 2;
  ctx.drawImage(foto, -x0 * escala, -y0 * escala, foto.width * escala, foto.height * escala);
  const { data } = ctx.getImageData(0, 0, 190, 190);

  if (!conPiel) return { data, width: 190, height: 190, x0, y0, escala, piel: null };
  // Piel: color de en medio de varios puntos del dedo, antes de la cutícula.
  const colores: number[][] = [];
  for (const atras of [0.35, 0.5, 0.65]) {
    for (const lado of [-0.2, 0, 0.2]) {
      const px = r.x - Math.sin(r.angulo) * r.ancho * atras + Math.cos(r.angulo) * r.ancho * lado;
      const py = r.y + Math.cos(r.angulo) * r.ancho * atras + Math.sin(r.angulo) * r.ancho * lado;
      const i = (Math.floor((py - y0) * escala) * 190 + Math.floor((px - x0) * escala)) * 4;
      colores.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  colores.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  const [pr, pg, pb] = colores[4];
  return { data, width: 190, height: 190, x0, y0, escala, piel: [pr, pg, pb] };
}

export interface Hallazgo {
  recortes: Recortes;
  forma: Forma;
  /** Qué tan claras se ven las uñas en conjunto (más de 1.3 ya es buena). */
  nota: number;
}

/**
 * Ajusta las uñas de una mano encontrada. Devuelve `null` si no parece una mano de verdad:
 * a veces el detector "ve" una mano diminuta dentro de una uña o de la tela.
 */
export function unasDeMano(foto: HTMLCanvasElement, mano: readonly Punto[]): Hallazgo | null {
  const iniciales = recortesDeMano(mano);
  const lista = DEDOS.map((d) => iniciales[d.valor]);
  const lado = Math.min(foto.width, foto.height);
  if (lista[2].ancho < lado * 0.022) return null;
  for (let i = 1; i < lista.length - 1; i++) {
    const a = lista[i];
    const b = lista[i + 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < a.ancho * 0.6) return null;
  }
  const parches = porDedo((d) => parcheDe(foto, iniciales[d]));
  const conPiel = DEDOS.filter((d) => parecePiel(parches[d.valor].piel)).length;
  if (conPiel < 3) return null;
  const { recortes, puntos, forma } = ajustarTodas(parches, iniciales);
  const maximo = Math.max(...DEDOS.map((d) => puntos[d.valor]));
  return {
    forma,
    nota: DEDOS.reduce((s, d) => s + Math.max(0, puntos[d.valor] - 0.45), 0),
    recortes: porDedo((d) => ({
      ...recortes[d],
      visible: puntos[d] >= Math.max(0.5, maximo - 0.25) && !encimada(recortes, puntos, d),
    })),
  };
}

/** Dos dedos que acabaron sobre la misma uña: se queda el que mejor la sigue. */
function encimada(recortes: Recortes, puntos: Record<Dedo, number>, dedo: Dedo): boolean {
  const centro = (r: Recorte) => {
    const p = puntaDe(r);
    return { x: (r.x + p.x) / 2, y: (r.y + p.y) / 2 };
  };
  const c = centro(recortes[dedo]);
  return DEDOS.some(({ valor }) => {
    if (valor === dedo || puntos[valor] <= puntos[dedo]) return false;
    const o = centro(recortes[valor]);
    return Math.hypot(c.x - o.x, c.y - o.y) < recortes[valor].ancho * 0.55;
  });
}

/** Cualquier tono de piel tira a rojo; el esmalte, la tela y los brillos casi nunca. */
function parecePiel(c: Parche['piel']): boolean {
  if (!c) return false;
  const s = c[0] + c[1] + c[2];
  return s > 45 && c[0] / s > 0.36 && c[0] >= c[1] && c[1] >= c[2] * 0.85;
}

/** Uña marcada a mano: de la cutícula a la punta. */
export function recorteDeTrazo(cuticula: Punto, punta: Punto, ancho?: number): Recorte {
  const dx = punta.x - cuticula.x;
  const dy = punta.y - cuticula.y;
  const largo = Math.max(1, Math.hypot(dx, dy));
  const limite = (p: number) => Math.min(PROPORCION_MAX, Math.max(PROPORCION_MIN, p));
  const a = ancho ?? largo / 1.55;
  return {
    x: cuticula.x,
    y: cuticula.y,
    angulo: Math.atan2(dx, -dy),
    ancho: a,
    proporcion: limite(largo / a),
    visible: true,
  };
}

/** La punta de una uña, en píxeles de la foto. */
export function puntaDe(r: Recorte): Punto {
  const largo = r.ancho * r.proporcion;
  return { x: r.x + Math.sin(r.angulo) * largo, y: r.y - Math.cos(r.angulo) * largo };
}

/** Acomoda una uña marcada a mano: el trazo casi no se mueve, lo que se busca es el ancho. */
export function ajustarTrazo(
  foto: HTMLCanvasElement,
  trazo: Recorte,
  formas: readonly Forma[],
): { recorte: Recorte; forma: Forma } {
  const parche = parcheDe(foto, trazo, false);
  const opciones = formas.map((forma) => ({
    forma,
    ...ajustarAlBorde(parche, trazo, forma, [0.15, 0.07, 0.4, 0.08, 0.1], 900, true),
  }));
  opciones.sort((a, b) => b.puntos - a.puntos);
  return { recorte: opciones[0].recorte, forma: opciones[0].forma };
}

// ---------- Recortar ----------

/** Cuánto se mete el recorte (fracción del ancho) para no llevarse piel ni fondo. */
const MARGEN = 0.06;

export function trazoUna(forma: Forma, proporcion: number, ancho: number): Path2D {
  const c = contornoDe(forma, ancho, proporcion);
  const p = new Path2D();
  const pasos = 60;
  for (let i = 0; i <= pasos; i++) {
    const y = (i / pasos) * c.largo;
    p.lineTo(c.medioAncho(y), -y);
  }
  for (let i = pasos; i >= 0; i--) {
    const y = (i / pasos) * c.largo;
    p.lineTo(-c.medioAncho(y), -y);
  }
  p.closePath();
  return p;
}

/**
 * Dedo del que se toma la uña cuando la propia no se ve. El anular va al final: es donde
 * suele ir la uña distinta, y las demás llevan la de base.
 */
export function fuenteDe(recortes: Recortes, dedo: Dedo): Dedo {
  if (recortes[dedo].visible) return dedo;
  const orden: readonly Dedo[] = ['medio', 'indice', 'menique', 'pulgar', 'anular'];
  return orden.find((d) => recortes[d].visible) ?? dedo;
}

/** Las uñas de una misma mano se ven parejas: se usa la proporción de en medio. */
export function proporcionComun(recortes: Recortes): number {
  const lista = DEDOS.filter((d) => recortes[d.valor].visible)
    .map((d) => recortes[d.valor].proporcion)
    .sort((a, b) => a - b);
  return lista.length ? lista[Math.floor(lista.length / 2)] : 1.6;
}

/** Recorta las uñas de la foto como calcas, con las mismas medidas que las del probador. */
export function calcasDeFoto(
  foto: HTMLCanvasElement,
  recortes: Recortes,
  forma: Forma,
  pxPorMm = 16,
): Record<Dedo, Calca> {
  const proporcion = proporcionComun(recortes);
  return porDedo((dedo) => {
    const r = recortes[fuenteDe(recortes, dedo)];
    const ancho = MEDIDAS[dedo].ancho;
    const largo = ancho * proporcion;
    const margen = ancho * 0.1;
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round((ancho + margen * 2) * pxPorMm);
    lienzo.height = Math.round((largo + margen * 2) * pxPorMm);
    const origenX = (ancho / 2 + margen) * pxPorMm;
    const origenY = (largo + margen) * pxPorMm;

    const ctx = lienzo.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(origenX, origenY);
    ctx.clip(trazoUna(forma, proporcion, ancho * pxPorMm));
    // De la foto a la uña: se endereza, se lleva a su tamaño y se agranda un poco (MARGEN).
    const sx = ((ancho * pxPorMm) / r.ancho) * (1 + MARGEN * 2);
    const sy = ((largo * pxPorMm) / (r.ancho * r.proporcion)) * (1 + MARGEN * 2);
    ctx.translate(0, largo * pxPorMm * MARGEN);
    ctx.scale(sx, sy);
    ctx.rotate(-r.angulo);
    ctx.translate(-r.x, -r.y);
    ctx.drawImage(foto, 0, 0);
    return { lienzo, pxPorMm, origenX, origenY, ancho, largo };
  });
}
