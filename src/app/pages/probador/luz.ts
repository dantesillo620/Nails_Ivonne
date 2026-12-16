import type { Colocacion } from './colocar';
import { DEDOS, type Dedo } from './opciones';

/**
 * Luz de la foto: para que las uñas no se vean "pegadas", se oscurecen y se entintan
 * como la luz real de la foto. Las calcas salen de un estudio con luz blanca y fuerte;
 * en una foto de interior, con luz cálida o con un dedo en sombra, eso delata el truco.
 *
 * Se mide sobre una copia pequeña de la imagen (unos 64 px), así cuesta muy poco.
 */

/** Píxeles en RGBA, como `ImageData` (sin depender del navegador para probarlo). */
export interface Muestra {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Multiplicadores de rojo, verde y azul (0 a 1) para cada uña. */
export type Tono = [number, number, number];

export const TONO_NEUTRO: Tono = [1, 1, 1];

const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Exposición y color de la luz de toda la imagen:
 * - Exposición: qué tan claras son las zonas más claras (si lo más claro de la foto es
 *   gris, la escena está oscura y las uñas también deben verse así).
 * - Color: el promedio de esas zonas claras es el color de la luz (cálida, fría…).
 *   Se aplica a medias, porque lo más claro también puede ser la piel.
 */
export function luzGeneral(m: Muestra): { exposicion: number; color: Tono } {
  const n = m.width * m.height;
  const luces = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    luces[i] = lum(m.data[i * 4], m.data[i * 4 + 1], m.data[i * 4 + 2]);
  }
  const ordenadas = Float32Array.from(luces).sort();
  const p90 = ordenadas[Math.floor(n * 0.9)];
  const p98 = ordenadas[Math.min(n - 1, Math.floor(n * 0.98))];

  let r = 0;
  let g = 0;
  let b = 0;
  let cuenta = 0;
  for (let i = 0; i < n; i++) {
    if (luces[i] < p90) continue;
    r += m.data[i * 4];
    g += m.data[i * 4 + 1];
    b += m.data[i * 4 + 2];
    cuenta++;
  }
  const mayor = Math.max(r, g, b, 1);
  const fuerza = 0.45;
  const canal = (v: number) => limitar(1 - (1 - v / mayor) * fuerza, 0.82, 1);
  return {
    exposicion: limitar(p98 / 0.86, 0.6, 1),
    color: cuenta ? [canal(r), canal(g), canal(b)] : TONO_NEUTRO,
  };
}

/** Promedio de luz en un cuadrito alrededor de (x, y), en coordenadas de la muestra. */
function luzLocal(m: Muestra, x: number, y: number, radio: number): number | null {
  let suma = 0;
  let cuenta = 0;
  const x0 = Math.max(0, Math.floor(x - radio));
  const x1 = Math.min(m.width - 1, Math.ceil(x + radio));
  const y0 = Math.max(0, Math.floor(y - radio));
  const y1 = Math.min(m.height - 1, Math.ceil(y + radio));
  for (let j = y0; j <= y1; j++) {
    for (let i = x0; i <= x1; i++) {
      const k = (j * m.width + i) * 4;
      suma += lum(m.data[k], m.data[k + 1], m.data[k + 2]);
      cuenta++;
    }
  }
  return cuenta ? suma / cuenta : null;
}

/**
 * Tono de cada uña. Además de la luz general, cada dedo se compara con los demás:
 * el que está en sombra lleva la uña un poco más oscura.
 *
 * `escala` = tamaño de la muestra / tamaño de la foto.
 */
export function tonosDeLaFoto(
  m: Muestra,
  colocaciones: Record<Dedo, Colocacion>,
  escala: number,
): Record<Dedo, Tono> {
  const { exposicion, color } = luzGeneral(m);
  const locales = {} as Record<Dedo, number | null>;
  for (const { valor } of DEDOS) {
    const c = colocaciones[valor];
    // La piel del dedo, justo antes de la cutícula (la uña apunta hacia "arriba" de su giro).
    const atras = c.pxPorMm * 5;
    const x = (c.x - Math.sin(c.angulo) * atras) * escala;
    const y = (c.y + Math.cos(c.angulo) * atras) * escala;
    locales[valor] = luzLocal(m, x, y, Math.max(1, c.pxPorMm * 2.5 * escala));
  }
  const validas = Object.values(locales).filter((v): v is number => v !== null);
  const media = validas.length ? validas.reduce((a, b) => a + b, 0) / validas.length : 0;

  const tonos = {} as Record<Dedo, Tono>;
  for (const { valor } of DEDOS) {
    const local = locales[valor];
    const sombra = local !== null && media > 0 ? limitar(local / media, 0.8, 1.06) : 1;
    const f = Math.min(1, exposicion * sombra);
    tonos[valor] = [color[0] * f, color[1] * f, color[2] * f];
  }
  return tonos;
}

/** Acerca un tono a otro (para que en video la luz cambie sin parpadeos). */
export function mezclarTonos(antes: Tono, ahora: Tono, k: number): Tono {
  return [
    antes[0] + (ahora[0] - antes[0]) * k,
    antes[1] + (ahora[1] - antes[1]) * k,
    antes[2] + (ahora[2] - antes[2]) * k,
  ];
}

/** Color CSS para multiplicar la calca; se redondea para poder reusar lo ya pintado. */
export function colorDeTono(t: Tono): string {
  const c = (v: number) => Math.round(limitar(v, 0, 1) * 51) * 5;
  return `rgb(${c(t[0])}, ${c(t[1])}, ${c(t[2])})`;
}
