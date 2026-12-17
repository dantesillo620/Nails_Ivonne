import { describe, expect, it } from 'vitest';
import { contornoDe } from '../contorno';
import { analizar, type Pixeles } from './esmalte';

const PX = 8;
const c = contornoDe('redonda', 12, 1.5);
const W = 96;
const H = 144;
type Rgb = [number, number, number];

/** Uña de un color, con lo que se le quiera pintar encima. */
function una(pintar: (x: number, y: number) => Rgb): Pixeles {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) data.set([...pintar(x, y), 255], (y * W + x) * 4);
  }
  return { data, width: W, height: H };
}
const en = (p: Pixeles, x: number, y: number) => [
  ...p.data.slice((y * W + x) * 4, (y * W + x) * 4 + 3),
];
const ROSA: Rgb = [214, 120, 140];

describe('esmalte de la foto', () => {
  it('una uña lisa queda de su color, sin relieve ni metal', () => {
    const e = analizar(
      una(() => ROSA),
      c,
      PX,
    );
    en(e.color, 48, 70).forEach((v, i) => expect(v / ROSA[i]).toBeCloseTo(1, 0));
    expect(Math.max(...e.volumen)).toBe(0);
    expect(en(e.superficie, 48, 70)[2]).toBe(0);
  });

  it('borra el reflejo alargado de la lámpara', () => {
    const reflejo = (x: number, y: number) => Math.abs(x - 60) < 5 && Math.abs(y - 60) < 25;
    const e = analizar(
      una((x, y) => (reflejo(x, y) ? [252, 250, 250] : ROSA)),
      c,
      PX,
    );
    expect(en(e.color, 60, 60)[1]).toBeLessThan(160);
  });

  it('respeta una figura blanca', () => {
    const lunar = (x: number, y: number) => Math.hypot(x - 48, y - 70) < 14;
    const e = analizar(
      una((x, y) => (lunar(x, y) ? [250, 250, 250] : ROSA)),
      c,
      PX,
    );
    expect(en(e.color, 48, 70)[1]).toBeGreaterThan(230);
  });

  it('vuelve metal una línea dorada, pero no un esmalte olivo', () => {
    const linea = (y: number) => Math.abs(y - 70) < 4;
    const oro = analizar(
      una((_, y) => (linea(y) ? [226, 178, 84] : ROSA)),
      c,
      PX,
    );
    expect(en(oro.superficie, 48, 70)[2]).toBeGreaterThan(60);
    const olivo = analizar(
      una((_, y) => (linea(y) ? [240, 235, 245] : [120, 108, 52])),
      c,
      PX,
    );
    expect(en(olivo.superficie, 48, 78)[2]).toBeLessThan(10);
  });

  it('levanta las piedras', () => {
    const piedra = (x: number, y: number) => Math.hypot(x - 48, y - 70) < 10;
    const faceta = (x: number, y: number): Rgb =>
      (Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? [250, 250, 255] : [60, 60, 70];
    const e = analizar(
      una((x, y) => (piedra(x, y) ? faceta(x, y) : ROSA)),
      c,
      PX,
    );
    expect(e.volumen[70 * W + 48]).toBeGreaterThan(0.5);
    expect(e.volumen[120 * W + 48]).toBe(0);
  });

  it('no deja huecos transparentes en la orilla', () => {
    const p = una(() => ROSA);
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < W; x++) p.data.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 4);
    const e = analizar(p, c, PX);
    expect(en(e.color, 48, 1)[0]).toBeGreaterThan(150);
  });
});
