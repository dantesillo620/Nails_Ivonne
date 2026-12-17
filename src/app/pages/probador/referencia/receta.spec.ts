import { describe, expect, it } from 'vitest';
import { contornoDe } from '../contorno';
import { analizar, type Pixeles } from './esmalte';
import { leerReceta } from './receta';

const PX = 8;
const c = contornoDe('redonda', 12, 1.5);
const W = 96;
const H = 144;
type Rgb = [number, number, number];

function una(pintar: (x: number, y: number) => Rgb): Pixeles {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) data.set([...pintar(x, y), 255], (y * W + x) * 4);
  }
  return { data, width: W, height: H };
}
const receta = (p: Pixeles) => leerReceta(analizar(p, c, PX), c, PX);
const ROSA: Rgb = [214, 120, 140];
const BLANCO: Rgb = [248, 246, 244];

describe('receta de una uña de foto (prueba)', () => {
  it('una uña lisa queda lisa, de su color y sin nada encima', () => {
    const r = receta(una(() => ROSA));
    expect(r.tipo).toBe('liso');
    r.base.forEach((v, i) => expect(Math.abs(v - ROSA[i])).toBeLessThan(30));
    expect(r.dibujo).toBeNull();
    expect(r.piedras).toHaveLength(0);
  });

  it('reconoce un francés y su punta', () => {
    // La punta va arriba (y chica).
    const r = receta(una((_, y) => (y < H * 0.25 ? BLANCO : ROSA)));
    expect(r.tipo).toBe('frances');
    expect(r.linea).toBeGreaterThan(0.6);
    expect(r.punta[1]).toBeGreaterThan(200);
  });

  it('un lunar pintado es dibujo, en color plano', () => {
    const lunar = (x: number, y: number) => Math.hypot(x - 48, y - 70) < 12;
    const r = receta(una((x, y) => (lunar(x, y) ? [40, 30, 35] : ROSA)));
    expect(r.dibujo).not.toBeNull();
    expect(r.dibujo!.indice[70 * W + 48]).toBeGreaterThan(0);
    expect(r.dibujo!.indice[120 * W + 20]).toBe(0);
  });
});
