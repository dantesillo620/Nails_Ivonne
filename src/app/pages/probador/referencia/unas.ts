import { contornoDe } from '../contorno';
import { DEDOS, FORMAS, type Dedo, type Forma } from '../opciones';

/**
 * De las máscaras del modelo a cinco uñas con su dedo: cuánto miden, hacia dónde apuntan,
 * cuál es la mano que mejor se ve y qué dedo es cada una. Sin navegador: se puede probar.
 */
export interface Una {
  /** Centro de la uña. */
  x: number;
  y: number;
  /** Giro en radianes: 0 = apunta hacia arriba. Al medirla todavía puede estar de cabeza. */
  angulo: number;
  ancho: number;
  largo: number;
  confianza: number;
  /**
   * Orillas de la uña de la cutícula (0) a la punta, entre -0.5 y 0.5 del ancho respecto a
   * su eje.
   */
  izquierda: readonly number[];
  derecha: readonly number[];
}

export interface Mascara {
  datos: Float32Array;
  ancho: number;
  alto: number;
}

/** Renglones del perfil de la uña. */
export const RENGLONES = 32;
/** Puntos por celda de la máscara. */
const FINURA = 4;

interface Caja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Cuando dos uñas se tocan, la máscara de una se mete en la otra. Cada punto se queda con la
 * que más lo reclama, y de cada uña solo cuenta el pedazo más grande.
 */
export function separar(mascaras: readonly Mascara[], cajas: readonly Caja[]): void {
  const originales = mascaras.map((m) => m.datos.slice());
  mascaras.forEach((m, i) => {
    const c = cajas[i];
    const x0 = Math.max(0, Math.floor(c.x0) - 2);
    const y0 = Math.max(0, Math.floor(c.y0) - 2);
    const x1 = Math.min(m.ancho - 1, Math.ceil(c.x1) + 2);
    const y1 = Math.min(m.alto - 1, Math.ceil(c.y1) + 2);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * m.ancho + x;
        const ajena = cajas.some(
          (o, j) =>
            j !== i &&
            x >= o.x0 - 1 &&
            x <= o.x1 &&
            y >= o.y0 - 1 &&
            y <= o.y1 &&
            originales[j][k] > originales[i][k],
        );
        if (ajena && m.datos[k] > 0) m.datos[k] = -0.5;
      }
    }
    soloElMayor(m, x0, y0, x1, y1);
  });
}

function soloElMayor(m: Mascara, x0: number, y0: number, x1: number, y1: number): void {
  const visto = new Set<number>();
  let mayor: number[] = [];
  const pedazos: number[][] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const inicio = y * m.ancho + x;
      if (m.datos[inicio] <= 0 || visto.has(inicio)) continue;
      const pedazo = [inicio];
      visto.add(inicio);
      for (const k of pedazo) {
        const kx = k % m.ancho;
        const ky = Math.floor(k / m.ancho);
        for (const [vx, vy] of [
          [kx + 1, ky],
          [kx - 1, ky],
          [kx, ky + 1],
          [kx, ky - 1],
        ]) {
          const v = vy * m.ancho + vx;
          if (vx < x0 || vx > x1 || vy < y0 || vy > y1) continue;
          if (m.datos[v] <= 0 || visto.has(v)) continue;
          visto.add(v);
          pedazo.push(v);
        }
      }
      pedazos.push(pedazo);
      if (pedazo.length > mayor.length) mayor = pedazo;
    }
  }
  for (const pedazo of pedazos) if (pedazo !== mayor) for (const k of pedazo) m.datos[k] = -0.5;
}

/** Mide una uña en su máscara (positivo = uña). Nulo si casi no hay nada. */
export function medirUna(m: Mascara, caja: Caja, confianza: number): Una | null {
  const x0 = Math.max(0, caja.x0 - 1);
  const y0 = Math.max(0, caja.y0 - 1);
  const x1 = Math.min(m.ancho, caja.x1 + 1);
  const y1 = Math.min(m.alto, caja.y1 + 1);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = y0; y < y1; y += 1 / FINURA) {
    for (let x = x0; x < x1; x += 1 / FINURA) {
      if (valorEn(m, x - 0.5, y - 0.5) > 0) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  const n = xs.length;
  if (n < FINURA * FINURA * 6) return null;

  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += xs[i] / n;
    cy += ys[i] / n;
  }
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - cx) ** 2;
    syy += (ys[i] - cy) ** 2;
    sxy += (xs[i] - cx) * (ys[i] - cy);
  }
  // Eje más largo; el ángulo se mide desde "arriba".
  const eje = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return perfilar(xs, ys, cx, cy, eje + Math.PI / 2, confianza);
}

function perfilar(
  xs: number[],
  ys: number[],
  cx: number,
  cy: number,
  angulo: number,
  confianza: number,
): Una | null {
  const cos = Math.cos(angulo);
  const sin = Math.sin(angulo);
  const u: number[] = [];
  const v: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - cx;
    const dy = ys[i] - cy;
    u.push(dx * cos + dy * sin);
    v.push(dx * sin - dy * cos);
  }
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const a of v) {
    if (a < v0) v0 = a;
    if (a > v1) v1 = a;
  }
  const largo = v1 - v0;
  if (largo <= 0) return null;
  const izq = new Array<number>(RENGLONES).fill(Infinity);
  const der = new Array<number>(RENGLONES).fill(-Infinity);
  for (let i = 0; i < u.length; i++) {
    const k = Math.min(RENGLONES - 1, Math.floor(((v[i] - v0) / largo) * RENGLONES));
    if (u[i] < izq[k]) izq[k] = u[i];
    if (u[i] > der[k]) der[k] = u[i];
  }
  const [izquierda, derecha] = sinBultos(suave(rellenar(izq)), suave(rellenar(der)));
  let min = Infinity;
  let max = -Infinity;
  for (let k = 0; k < RENGLONES; k++) {
    min = Math.min(min, izquierda[k]);
    max = Math.max(max, derecha[k]);
  }
  const ancho = max - min;
  if (ancho <= 0) return null;
  // El eje pasa por el centro del ancho y del largo.
  const mu = (min + max) / 2;
  const mv = (v0 + v1) / 2;
  return {
    x: cx + mu * cos + mv * sin,
    y: cy + mu * sin - mv * cos,
    angulo: normalizar(angulo),
    ancho,
    largo,
    confianza,
    izquierda: izquierda.map((a) => (a - mu) / ancho),
    derecha: derecha.map((a) => (a - mu) / ancho),
  };
}

/**
 * Una uña es casi simétrica: si un lado se sale mucho más que el otro, ahí se coló la piel,
 * una piedra o la uña de junto.
 */
function sinBultos(izquierda: number[], derecha: number[]): [number[], number[]] {
  const centro = mediana(izquierda.map((a, k) => (a + derecha[k]) / 2));
  const tipico = mediana(izquierda.map((a, k) => (derecha[k] - a) / 2));
  const tope = (propio: number, otro: number) =>
    Math.min(propio, Math.max(otro, 0) * 1.12 + tipico * 0.08, tipico * 1.25);
  return [
    izquierda.map((a, k) => centro - tope(centro - a, derecha[k] - centro)),
    derecha.map((a, k) => centro + tope(a - centro, centro - izquierda[k])),
  ];
}

function valorEn(m: Mascara, x: number, y: number): number {
  const i = Math.min(m.ancho - 2, Math.max(0, Math.floor(x)));
  const j = Math.min(m.alto - 2, Math.max(0, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - i));
  const fy = Math.min(1, Math.max(0, y - j));
  const k = j * m.ancho + i;
  const d = m.datos;
  return (
    (d[k] * (1 - fx) + d[k + 1] * fx) * (1 - fy) +
    (d[k + m.ancho] * (1 - fx) + d[k + m.ancho + 1] * fx) * fy
  );
}

function rellenar(a: number[]): number[] {
  for (let k = 0; k < a.length; k++) {
    if (Number.isFinite(a[k])) continue;
    const vecino = [...a.slice(0, k).reverse(), ...a.slice(k)].find((x) => Number.isFinite(x));
    a[k] = vecino ?? 0;
  }
  return a;
}

const suave = (a: readonly number[]) =>
  a.map((x, i) => ((a[i - 1] ?? x) + 2 * x + (a[i + 1] ?? x)) / 4);

const normalizar = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** La misma uña, vista al revés (la cutícula estaba del otro lado). */
export function voltear(u: Una): Una {
  return {
    ...u,
    angulo: normalizar(u.angulo + Math.PI),
    izquierda: [...u.derecha].reverse().map((x) => -x),
    derecha: [...u.izquierda].reverse().map((x) => -x),
  };
}

/** Color de la foto en un punto, o nulo si cae afuera. */
export type ColorEn = (x: number, y: number) => readonly [number, number, number] | null;

/**
 * Hacia dónde apunta: después de la cutícula sigue el dedo (piel), y después de la punta casi
 * nunca. Positivo si ya está bien, negativo si hay que voltearla; cerca de 0, no se sabe.
 */
export function apunta(u: Una, color: ColorEn): number {
  const s = Math.sin(u.angulo);
  const c = Math.cos(u.angulo);
  const piel = (lado: 1 | -1) => {
    let suma = 0;
    let total = 0;
    for (const d of [0.14, 0.25, 0.38, 0.52]) {
      for (const l of [-0.28, 0, 0.28]) {
        const a = lado * (u.largo / 2 + d * u.ancho * 1.4);
        const p = color(u.x + s * a + c * l * u.ancho, u.y - c * a + s * l * u.ancho);
        if (p) suma += tonoPiel(p);
        total++;
      }
    }
    return suma / total;
  };
  return piel(-1) - piel(1);
}

/** 0 a 1: qué tanto parece piel, de cualquier tono. */
function tonoPiel([r, g, b]: readonly [number, number, number]): number {
  const s = r + g + b;
  if (s < 60) return 0;
  const tono = Math.min(1, Math.max(0, (r / s - 0.345) / 0.05));
  return g >= b * 0.92 ? tono : tono * 0.3;
}

const distancia = (a: Una, b: Una) => Math.hypot(a.x - b.x, a.y - b.y);
const giro = (a: number, b: number) => Math.abs(normalizar(a - b));
const mediana = (a: readonly number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** Punta de un dedo según el detector de manos. */
export interface Pista {
  x: number;
  y: number;
  /** Hacia dónde apunta el dedo, como en `Una`. */
  angulo: number;
  dedo: Dedo;
}

/** Puntas de los dedos de una mano: los 21 puntos de MediaPipe. */
export function pistasDe(mano: readonly { x: number; y: number }[]): Pista[] {
  return TODOS.map((dedo, i) => {
    const punta = mano[4 + i * 4];
    const antes = mano[3 + i * 4];
    return {
      x: punta.x,
      y: punta.y,
      angulo: Math.atan2(punta.x - antes.x, antes.y - punta.y),
      dedo,
    };
  });
}

/** La punta de dedo que le toca a una uña, si hay alguna que cuadre. */
export function pistaPara(u: Una, pistas: readonly Pista[]): Pista | null {
  let mejor: Pista | null = null;
  let menor = u.largo * 0.95;
  for (const p of pistas) {
    const d = Math.hypot(p.x - u.x, p.y - u.y);
    // El eje puede venir al revés, pero no atravesado.
    if (d < menor && Math.abs(Math.cos(p.angulo - u.angulo)) > 0.72) {
      menor = d;
      mejor = p;
    }
  }
  return mejor;
}

/**
 * Endereza cada uña. Manda la dirección del dedo cuando se encontró la mano; si no, la piel.
 * Las dudosas siguen a su vecina más cercana que no lo sea.
 */
export function orientar(
  unas: readonly Una[],
  color: ColorEn,
  pistas: readonly Pista[] = [],
): Una[] {
  const SEGURA = 0.3;
  const notas = unas.map((u) => {
    const p = pistaPara(u, pistas);
    return p ? 2 * Math.sign(Math.cos(p.angulo - u.angulo)) : apunta(u, color);
  });
  const derechas = unas.map((u, i) => ({
    u: notas[i] < 0 ? voltear(u) : u,
    nota: Math.abs(notas[i]),
  }));
  const mejores = Math.max(...derechas.map((x) => x.nota));
  // Con la mano encontrada, solo se le cree a la piel si es muy clara.
  const minima = mejores >= 2 ? 0.6 : SEGURA;
  const seguras = derechas.filter((x) => x.nota >= minima);
  return derechas.map(({ u, nota }) => {
    if (nota >= minima || seguras.length === 0) return u;
    const vecina = [...seguras].sort((a, b) => distancia(a.u, u) - distancia(b.u, u))[0].u;
    return giro(u.angulo, vecina.angulo) <= Math.PI / 2 ? u : voltear(u);
  });
}

/** Junta las uñas que parecen de la misma mano: cercanas y apuntando parecido. */
export function manos(unas: readonly Una[]): Una[][] {
  const grupo = unas.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : (grupo[i] = raiz(grupo[i])));
  const pares: { i: number; j: number; d: number }[] = [];
  for (let i = 0; i < unas.length; i++) {
    for (let j = i + 1; j < unas.length; j++) {
      const a = unas[i];
      const b = unas[j];
      const tam = (a.largo + b.largo) / 2;
      const parecidas = Math.max(a.largo, b.largo) / Math.min(a.largo, b.largo) < 2.4;
      const d = distancia(a, b) / tam;
      if (parecidas && d < 2.6 && giro(a.angulo, b.angulo) < 0.95) pares.push({ i, j, d });
    }
  }
  // Primero las más cercanas; una mano no pasa de cinco uñas.
  pares.sort((a, b) => a.d - b.d);
  const cuantas = unas.map(() => 1);
  for (const { i, j } of pares) {
    const a = raiz(i);
    const b = raiz(j);
    if (a === b || cuantas[a] + cuantas[b] > 5) continue;
    grupo[b] = a;
    cuantas[a] += cuantas[b];
  }
  const mapa = new Map<number, Una[]>();
  unas.forEach((u, i) => mapa.set(raiz(i), [...(mapa.get(raiz(i)) ?? []), u]));
  return [...mapa.values()];
}

/** La mano que mejor se ve: más uñas, más grandes y más claras. */
export function mejorMano(unas: readonly Una[]): Una[] {
  const nota = (m: Una[]) =>
    m.reduce((s, u) => s + u.confianza ** 2 * Math.sqrt(u.ancho * u.largo), 0);
  return manos(unas).sort((a, b) => nota(b) - nota(a))[0] ?? [];
}

/** Qué dedo es cada uña. Las que faltan o se ven de lado no aparecen. */
export function repartir(
  mano: readonly Una[],
  pistas: readonly Pista[] = [],
): Partial<Record<Dedo, Una>> {
  if (mano.length === 0) return {};
  // Dirección general de los dedos y su orden de un lado al otro.
  const dir = Math.atan2(
    mano.reduce((s, u) => s + Math.sin(u.angulo), 0),
    mano.reduce((s, u) => s + Math.cos(u.angulo), 0),
  );
  const lugar = (u: Una) => u.x * Math.cos(dir) + u.y * Math.sin(dir);
  const fila = [...mano].sort((a, b) => lugar(a) - lugar(b));

  // Lo que dice el detector de manos, si encontró al menos tres dedos distintos.
  const dichos = fila.map((u) => pistaPara(u, pistas)?.dedo ?? null);
  const conocidos = dichos.flatMap((d, i) => (d ? [{ d, i }] : []));
  const confiable =
    conocidos.length >= 3 && new Set(conocidos.map((c) => c.d)).size === conocidos.length;

  // El pulgar va en una orilla, más lejos o apuntando distinto que los demás.
  let pulgar: Una | null = null;
  const n = fila.length;
  if (confiable) {
    // De menique a pulgar.
    const numero = (d: Dedo) => -TODOS.indexOf(d);
    const primero = conocidos[0];
    const ultimo = conocidos[conocidos.length - 1];
    if (numero(primero.d) > numero(ultimo.d)) {
      fila.reverse();
      dichos.reverse();
    }
    if (dichos[n - 1] === 'pulgar' || n === 5) pulgar = fila.pop()!;
  } else if (n >= 3) {
    const raro = (u: Una, vecina: Una, resto: readonly Una[]) =>
      giro(u.angulo, mediana(resto.map((r) => r.angulo))) * 1.2 +
      distancia(u, vecina) / mediana(resto.map((r) => r.largo)) / 2;
    const a = raro(fila[0], fila[1], fila.slice(1));
    const b = raro(fila[n - 1], fila[n - 2], fila.slice(0, -1));
    if (n === 5 || Math.max(a, b) > 1.35) {
      if (a > b) fila.reverse();
      pulgar = fila.pop()!;
    }
  }
  // Sin pulgar a la vista, el meñique es la orilla más angosta.
  if (!confiable && !pulgar && n > 2 && fila[0].ancho > fila[n - 1].ancho) fila.reverse();

  const nombres: Record<number, readonly Dedo[]> = {
    1: ['medio'],
    2: ['anular', 'medio'],
    3: ['anular', 'medio', 'indice'],
    4: ['menique', 'anular', 'medio', 'indice'],
  };
  const reparto: Partial<Record<Dedo, Una>> = {};
  (nombres[fila.length] ?? []).forEach((d, i) => (reparto[d] = fila[i]));
  if (pulgar) reparto.pulgar = pulgar;

  // De lado, la uña se ve como una tira o muy angosta: mejor copiar la de otro dedo.
  const normal = mediana(fila.map((u) => u.largo / u.ancho));
  const ancha = mediana(fila.map((u) => u.ancho));
  const claras = Object.entries(reparto).filter(([dedo, u]) => {
    const p = u.largo / u.ancho / normal;
    // El pulgar es el dedo más ancho; si sale más angosto que los demás, está de lado.
    if (dedo === 'pulgar' && u.ancho < ancha) return false;
    return p < 1.4 && p > 0.6 && u.confianza > 0.5;
  });
  return claras.length ? Object.fromEntries(claras) : reparto;
}

/**
 * Dedo del que se toma la uña cuando la propia no se ve. El anular va al final: es donde
 * suele ir la uña distinta, y las demás llevan la de base.
 */
export function fuenteDe(reparto: Partial<Record<Dedo, Una>>, dedo: Dedo): Una {
  const orden: readonly Dedo[] = [dedo, 'medio', 'indice', 'menique', 'pulgar', 'anular'];
  return reparto[orden.find((d) => reparto[d])!]!;
}

/** Forma y largo que mejor describen a todas: en una misma mano las uñas son parejas. */
export function formaDe(unas: readonly Una[]): { forma: Forma; proporcion: number } {
  const proporcion = Math.min(3, Math.max(1, mediana(unas.map((u) => u.largo / u.ancho))));
  let forma: Forma = 'almendra';
  let mejor = Infinity;
  for (const { valor } of FORMAS) {
    const c = contornoDe(valor, 1, proporcion);
    let error = 0;
    for (const u of unas) {
      // Solo la mitad de la punta: la cutícula es igual en todas.
      for (let k = RENGLONES / 2; k < RENGLONES - 1; k++) {
        const y = ((k + 0.5) / RENGLONES) * proporcion;
        error += Math.abs(u.derecha[k] - u.izquierda[k] - c.medioAncho(y) * 2) / unas.length;
      }
    }
    if (error < mejor) {
      mejor = error;
      forma = valor;
    }
  }
  return { forma, proporcion };
}

export const TODOS: readonly Dedo[] = DEDOS.map((d) => d.valor);
