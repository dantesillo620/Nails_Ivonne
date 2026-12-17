import type { Contorno } from '../contorno';
import { difuminar, type Esmalte } from './esmalte';

/**
 * PRUEBA (/disena?prueba=codigo): en vez de pegar la foto de la uña, se lee qué lleva
 * (color, francés u ombré, dibujos, dorado y piedras) y se vuelve a hacer con código.
 * Sin navegador: se puede probar.
 */
export type Rgb = readonly [number, number, number];

export interface Piedra {
  /** Centro en mm: x de lado a lado (0 = centro), y desde la cutícula. */
  x: number;
  y: number;
  /** Radio en mm. */
  r: number;
  tipo: 'cristal' | 'perla' | 'gema' | 'oro';
  color: Rgb;
}

export interface Receta {
  tipo: 'liso' | 'ombre' | 'frances';
  base: Rgb;
  /** Color de la punta (francés) o del final del degradado (ombré). */
  punta: Rgb;
  /** Francés: altura de la línea al centro, en fracción del largo. */
  linea: number;
  glitter: boolean;
  /** Dibujos en colores planos: `indice` dice qué color lleva cada punto (0 = nada). */
  dibujo: { colores: Rgb[]; indice: Uint8Array } | null;
  /** Dónde va el dorado (0 a 1), ya limpio. */
  oro: Float32Array | null;
  piedras: Piedra[];
  /** Tamaño de los mapas, en píxeles. */
  ancho: number;
  alto: number;
}

const dist = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lum = (c: Rgb) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const paso = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export function leerReceta(e: Esmalte, c: Contorno, pxPorMm: number): Receta {
  const { width: w, height: h, data } = e.color;
  const n = w * h;
  const color = (i: number): Rgb => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const v = (i: number) => (h - Math.floor(i / w) - 0.5) / h;

  // Lo que sí es uña, sin la orilla (ahí se cuela la piel).
  const dentro = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const medio = c.medioAncho((h - y - 0.5) / pxPorMm) * pxPorMm * 0.86;
    if (medio < 1) continue;
    dentro.fill(
      1,
      y * w + Math.max(0, Math.ceil(w / 2 - medio)),
      y * w + Math.min(w, Math.floor(w / 2 + medio)),
    );
  }

  const piedraM = umbral(difuminar(e.piedra, w, h, pxPorMm * 0.12), 0.3);
  rellenarHuecos(piedraM, w, h);
  const oroM = umbral(difuminar(e.oro, w, h, pxPorMm * 0.08), 0.3);

  // Bolitas doradas: son piedras, no dibujo.
  const piedras: Piedra[] = [];
  const mm = (k: number) => k / pxPorMm;
  const aPiedra = (comp: number[], tipo?: Piedra['tipo']): Piedra => {
    let sx = 0;
    let sy = 0;
    const cs = comp.map(color);
    for (const k of comp) {
      sx += k % w;
      sy += Math.floor(k / w);
    }
    const medio = mediana(cs);
    const luces = cs.map(lum);
    const prom = luces.reduce((s, l) => s + l, 0) / luces.length;
    const varianza = luces.reduce((s, l) => s + (l - prom) ** 2, 0) / luces.length;
    const sat = (Math.max(...medio) - Math.min(...medio)) / Math.max(1, Math.max(...medio));
    return {
      x: mm(sx / comp.length + 0.5) - c.ancho / 2,
      y: mm(h - sy / comp.length - 0.5),
      r: mm(Math.sqrt(comp.length / Math.PI)),
      tipo:
        tipo ??
        (sat > 0.32
          ? 'gema'
          : lum(medio) > 0.68 && Math.sqrt(varianza) < 0.09
            ? 'perla'
            : 'cristal'),
      color: medio,
    };
  };
  const minima = Math.PI * (0.42 * pxPorMm) ** 2;
  for (const comp of componentes(oroM, w, h)) {
    const [x0, y0, x1, y1] = caja(comp, w);
    const lado = Math.max(x1 - x0, y1 - y0) + 1;
    const redonda =
      comp.length > minima && comp.length / (lado * lado) > 0.55 && lado < c.ancho * 0.28 * pxPorMm;
    if (!redonda) continue;
    piedras.push(aPiedra(comp, 'oro'));
    for (const k of comp) oroM[k] = 0;
  }
  for (const comp of componentes(piedraM, w, h)) {
    // Una piedra de verdad brilla fuerte en casi todo su interior; un reflejo suelto, no.
    const fuerza = comp.reduce((s, k) => s + e.piedra[k], 0) / comp.length;
    // Un lunar pintado solo "brilla" en su orilla y por dentro es parejo; una piedra no.
    const adentro = comp.filter((k) => e.piedra[k] < 0.2).map((k) => lum(color(k)));
    const prom = adentro.reduce((s, l) => s + l, 0) / Math.max(1, adentro.length);
    const desv = Math.sqrt(
      adentro.reduce((s, l) => s + (l - prom) ** 2, 0) / Math.max(1, adentro.length),
    );
    const pintado = adentro.length > Math.max(20, comp.length * 0.12) && desv < 0.05;
    if (comp.length >= minima && fuerza > 0.2 && !pintado) piedras.push(aPiedra(comp));
    else for (const k of comp) piedraM[k] = 0;
  }

  // Lo que queda limpio: ni piedras ni dorado (con un margen).
  const tapado = difuminar(
    Float32Array.from(piedraM, (p, i) => Math.max(p, oroM[i])),
    w,
    h,
    pxPorMm * 0.25,
  );
  const limpio = (i: number) => dentro[i] === 1 && tapado[i] < 0.04;

  // ¿Glitter? Casi todos los puntos cambian de luz respecto a sus vecinos.
  const luz = Float32Array.from({ length: n }, (_, i) => lum(color(i)));
  const suave = difuminar(luz, w, h, pxPorMm * 0.15);
  let chispas = 0;
  let cuenta = 0;
  for (let i = 0; i < n; i++) {
    if (!limpio(i)) continue;
    cuenta++;
    if (Math.abs(luz[i] - suave[i]) > 0.045) chispas++;
  }
  const glitter = cuenta > 0 && chispas / cuenta > 0.3;

  // Color por franjas, de la cutícula a la punta.
  const FRANJAS = 24;
  const franjas: Rgb[][] = Array.from({ length: FRANJAS }, () => []);
  for (let i = 0; i < n; i++) {
    const x = (i % w) / w - 0.5;
    if (limpio(i) && Math.abs(x) < 0.3)
      franjas[Math.min(FRANJAS - 1, Math.floor(v(i) * FRANJAS))].push(color(i));
  }
  const tramo = (a: number, b: number) =>
    mediana(franjas.slice(Math.floor(a * FRANJAS), Math.ceil(b * FRANJAS)).flat());
  const media = franjas.map((f) => (f.length > 8 ? mediana(f) : null));
  const baja = tramo(0.1, 0.35);
  const alta = tramo(0.8, 0.96);
  const base = glitter ? promedio(franjas.slice(3, 20).flat()) : baja;

  let tipo: Receta['tipo'] = 'liso';
  let linea = 0;
  const total = dist(baja, alta);
  if (total > 38) {
    // El salto más grande entre franjas: brusco = francés; repartido = degradado.
    let mayor = 0;
    let donde = 0;
    for (let k = Math.floor(FRANJAS * 0.4); k < FRANJAS - 2; k++) {
      const a = media[k - 1];
      const b = media[k + 1];
      if (!a || !b) continue;
      const salto = dist(a, b);
      if (salto > mayor) {
        mayor = salto;
        donde = (k + 0.5) / FRANJAS;
      }
    }
    // En un francés la punta es pareja; si está manchada, es un dibujo cerca de la punta.
    const arriba = franjas.slice(Math.ceil(donde * FRANJAS) + 1).flat();
    const pareja = arriba.filter((p) => dist(p, alta) < 45).length > arriba.length * 0.75;
    if (mayor > total * 0.55 && pareja) {
      tipo = 'frances';
      linea = Math.min(0.92, donde + 0.05);
    } else tipo = 'ombre';
  }

  // Lo esperado en cada punto; lo que se aparta mucho es un dibujo.
  const esperado = (i: number): Rgb => {
    const t = v(i);
    if (tipo === 'liso') return base;
    if (tipo === 'frances') {
      const x = ((i % w) / w - 0.5) * 2;
      return t > linea - 0.12 * (c.ancho / c.largo) * x * x ? alta : base;
    }
    const k = paso(0.15, 0.9, t);
    return [0, 1, 2].map((j) => base[j] + (alta[j] - base[j]) * k) as unknown as Rgb;
  };
  const corte = glitter ? 95 : 58;
  const marca = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (limpio(i) && v(i) > 0.08 && dist(color(i), esperado(i)) > corte) marca[i] = 1;
  }
  const detalle = umbral(difuminar(marca, w, h, pxPorMm * 0.07), 0.5);
  let area = 0;
  for (const comp of componentes(detalle, w, h)) {
    // Lo pintado es parejo y de orilla definida; un resto de reflejo o la sombra del costado no.
    const luces = comp.map((k) => luz[k]);
    const prom = luces.reduce((s, l) => s + l, 0) / luces.length;
    const disparejo = Math.sqrt(luces.reduce((s, l) => s + (l - prom) ** 2, 0) / luces.length);
    const costado = comp.filter((k) => Math.abs((k % w) / w - 0.5) > 0.32).length / comp.length;
    const chico = comp.length < 0.9 * pxPorMm * pxPorMm;
    if (chico || disparejo > 0.15 || costado > 0.6) for (const k of comp) detalle[k] = 0;
    else area += comp.length;
  }
  const areaUna = dentro.reduce((s, d) => s + d, 0);
  const dibujo = area > areaUna * 0.006 ? colorear(detalle, color) : null;

  const hayOro = oroM.some((o) => o > 0);
  // Casi toda dorada: es un cromo dorado, toda la uña de metal.
  const dorada = oroM.reduce((s, o, i) => s + (dentro[i] ? o : 0), 0) > areaUna * 0.4;
  if (dorada) oroM.fill(1);
  return {
    tipo,
    base,
    punta: alta,
    linea,
    glitter,
    dibujo,
    oro: hayOro ? difuminar(oroM, w, h, pxPorMm * 0.03) : null,
    piedras: piedras.slice(0, 30),
    ancho: w,
    alto: h,
  };
}

/** Pocos colores planos para el dibujo (k-medias). */
function colorear(mascara: Float32Array, color: (i: number) => Rgb): Receta['dibujo'] {
  const puntos: number[] = [];
  mascara.forEach((m, i) => m > 0 && puntos.push(i));
  const muestra = puntos
    .filter((_, k) => k % Math.max(1, Math.floor(puntos.length / 3000)) === 0)
    .map(color);
  const centros: Rgb[] = [muestra[0]];
  while (centros.length < 3) {
    let lejano = muestra[0];
    let mayor = 0;
    for (const p of muestra) {
      const d = Math.min(...centros.map((c) => dist(p, c)));
      if (d > mayor) {
        mayor = d;
        lejano = p;
      }
    }
    if (mayor < 45) break;
    centros.push(lejano);
  }
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const grupos: Rgb[][] = centros.map(() => []);
    for (const p of muestra) grupos[cercano(p, centros)].push(p);
    grupos.forEach((g, k) => g.length && (centros[k] = mediana(g)));
  }
  const indice = new Uint8Array(mascara.length);
  for (const i of puntos) indice[i] = cercano(color(i), centros) + 1;
  return { colores: centros, indice };
}

function cercano(p: Rgb, centros: readonly Rgb[]): number {
  let mejor = 0;
  centros.forEach((c, k) => dist(p, c) < dist(p, centros[mejor]) && (mejor = k));
  return mejor;
}

function mediana(cs: readonly Rgb[]): Rgb {
  if (!cs.length) return [200, 170, 160];
  const canal = (j: number) => cs.map((c) => c[j]).sort((a, b) => a - b)[Math.floor(cs.length / 2)];
  return [canal(0), canal(1), canal(2)];
}

function promedio(cs: readonly Rgb[]): Rgb {
  if (!cs.length) return [200, 170, 160];
  const s = cs.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
  return [s[0] / cs.length, s[1] / cs.length, s[2] / cs.length];
}

function umbral(a: Float32Array, u: number): Float32Array {
  return Float32Array.from(a, (x) => (x > u ? 1 : 0));
}

function caja(comp: readonly number[], w: number): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = 0;
  let y1 = 0;
  for (const k of comp) {
    const x = k % w;
    const y = Math.floor(k / w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** Grupos de puntos marcados que se tocan. */
function componentes(m: Float32Array, w: number, h: number): number[][] {
  const visto = new Uint8Array(m.length);
  const grupos: number[][] = [];
  for (let i = 0; i < m.length; i++) {
    if (visto[i] || !m[i]) continue;
    const grupo = [i];
    visto[i] = 1;
    for (let p = 0; p < grupo.length; p++) {
      const k = grupo[p];
      const x = k % w;
      for (const o of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
        if (o < 0 || o >= m.length || visto[o] || !m[o]) continue;
        visto[o] = 1;
        grupo.push(o);
      }
    }
    grupos.push(grupo);
  }
  return grupos;
}

/** Una piedra grande se marca por su orilla: se rellena el centro. */
function rellenarHuecos(m: Float32Array, w: number, h: number): void {
  const fuera = new Uint8Array(m.length);
  const cola: number[] = [];
  for (let x = 0; x < w; x++) cola.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) cola.push(y * w, y * w + w - 1);
  for (let p = 0; p < cola.length; p++) {
    const k = cola[p];
    if (fuera[k] || m[k]) continue;
    fuera[k] = 1;
    const x = k % w;
    if (x > 0) cola.push(k - 1);
    if (x < w - 1) cola.push(k + 1);
    if (k >= w) cola.push(k - w);
    if (k < m.length - w) cola.push(k + w);
  }
  for (let k = 0; k < m.length; k++) if (!fuera[k]) m[k] = 1;
}
