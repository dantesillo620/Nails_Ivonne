import { describe, expect, it } from 'vitest';
import { contornoDe } from '../contorno';
import type { Forma } from '../opciones';
import {
  formaDe,
  fuenteDe,
  medirUna,
  mejorMano,
  orientar,
  pistasDe,
  repartir,
  separar,
  voltear,
  type ColorEn,
  type Mascara,
  type Una,
} from './unas';

const LADO = 80;

/** Máscara de una uña dibujada: positiva adentro y negativa afuera. */
function mascaraDe(x: number, y: number, angulo: number, ancho: number, forma: Forma = 'almendra') {
  const c = contornoDe(forma, ancho, 1.7);
  const datos = new Float32Array(LADO * LADO).fill(-1);
  for (let j = 0; j < LADO; j++) {
    for (let i = 0; i < LADO; i++) {
      const dx = i + 0.5 - x;
      const dy = j + 0.5 - y;
      const u = dx * Math.cos(angulo) + dy * Math.sin(angulo);
      const v = dx * Math.sin(angulo) - dy * Math.cos(angulo) + c.largo / 2;
      if (Math.abs(u) < c.medioAncho(v)) datos[j * LADO + i] = 1;
    }
  }
  return { datos, ancho: LADO, alto: LADO } satisfies Mascara;
}

const TODA = { x0: 1, y0: 1, x1: LADO - 2, y1: LADO - 2 };

const una = (x: number, y: number, angulo = 0, ancho = 20): Una => ({
  x,
  y,
  angulo,
  ancho,
  largo: ancho * 1.7,
  confianza: 0.9,
  izquierda: new Array<number>(32).fill(-0.5),
  derecha: new Array<number>(32).fill(0.5),
});

describe('uñas de una foto', () => {
  it('mide el centro, el tamaño y el giro de una uña', () => {
    const u = medirUna(mascaraDe(40, 38, 0.5, 20), TODA, 0.9)!;
    expect(u.x).toBeCloseTo(40, 0);
    expect(u.y).toBeCloseTo(38, 0);
    expect(Math.abs(u.ancho - 20)).toBeLessThan(2);
    expect(Math.abs(u.largo - 34)).toBeLessThan(2.5);
    // De la máscara sola no se sabe cuál es la punta.
    expect(Math.abs(Math.cos(u.angulo - 0.5))).toBeGreaterThan(0.99);
  });

  it('sin máscara no hay uña', () => {
    const vacia = { datos: new Float32Array(LADO * LADO).fill(-1), ancho: LADO, alto: LADO };
    expect(medirUna(vacia, TODA, 0.9)).toBeNull();
  });

  it('separa dos uñas que se tocan', () => {
    const a = mascaraDe(26, 40, 0, 20);
    const b = mascaraDe(48, 40, 0, 20);
    // La primera máscara se metió, con menos fuerza, en la uña de junto.
    b.datos.forEach((v, k) => {
      if (v > 0) a.datos[k] = Math.max(a.datos[k], 0.4);
    });
    const caja = (x: number) => ({ x0: x - 11, y0: 22, x1: x + 22, y1: 58 });
    separar([a, b], [caja(26), caja(48)]);
    expect(Math.abs(medirUna(a, caja(26), 0.9)!.ancho - 20)).toBeLessThan(2.5);
  });

  it('voltear dos veces deja la uña igual', () => {
    const u = medirUna(mascaraDe(40, 40, 0.2, 20), TODA, 0.9)!;
    const v = voltear(voltear(u));
    expect(v.angulo).toBeCloseTo(u.angulo);
    expect(v.izquierda).toEqual(u.izquierda);
  });

  it('la cutícula va del lado de la piel', () => {
    // Dedo que viene de arriba: piel arriba de la uña y fondo oscuro abajo.
    const color: ColorEn = (_, y) => (y < 40 ? [215, 165, 140] : [15, 15, 18]);
    const [u] = orientar([una(40, 40)], color);
    expect(Math.cos(u.angulo)).toBeCloseTo(-1);
  });

  it('manda la dirección del dedo aunque la piel diga otra cosa', () => {
    const color: ColorEn = (_, y) => (y < 40 ? [215, 165, 140] : [15, 15, 18]);
    const mano = Array.from({ length: 21 }, () => ({ x: 500, y: 500 }));
    mano[11] = { x: 40, y: 60 };
    mano[12] = { x: 40, y: 35 };
    const [u] = orientar([una(40, 40)], color, pistasDe(mano));
    expect(Math.cos(u.angulo)).toBeCloseTo(1);
  });

  it('de dos manos se queda con la que se ve mejor', () => {
    const cerca = [0, 1, 2, 3].map((i) => una(30 + i * 26, 50, 0, 20));
    const lejos = [0, 1, 2].map((i) => una(40 + i * 18, 400, Math.PI, 12));
    expect(mejorMano([...lejos, ...cerca])).toHaveLength(4);
  });

  it('reparte los dedos y copia los que no se ven', () => {
    // Del índice al meñique, sin pulgar; el meñique es el más angosto.
    const mano = [una(0, 5, 0, 20), una(26, 0, 0, 21), una(52, 4, 0, 20), una(76, 14, 0, 15)];
    const r = repartir(mano);
    expect(r.indice?.x).toBe(0);
    expect(r.medio?.x).toBe(26);
    expect(r.anular?.x).toBe(52);
    expect(r.menique?.x).toBe(76);
    expect(r.pulgar).toBeUndefined();
    expect(fuenteDe(r, 'pulgar').x).toBe(26);
  });

  it('un pulgar visto de lado no se usa', () => {
    const mano = [
      una(-60, 40, -1.1, 9),
      una(0, 5, 0, 20),
      una(26, 0, 0, 21),
      una(52, 4, 0, 20),
      una(76, 14, 0, 15),
    ];
    const r = repartir(mano);
    expect(r.pulgar).toBeUndefined();
    expect(r.menique?.x).toBe(76);
  });

  it('con una sola uña alcanza para las cinco', () => {
    const r = repartir([una(10, 10)]);
    expect(fuenteDe(r, 'menique').x).toBe(10);
  });

  it.each(['cuadrada', 'almendra', 'stiletto'] as const)('reconoce la forma %s', (forma) => {
    const u = medirUna(mascaraDe(40, 40, 0, 30, forma), TODA, 0.9)!;
    const c = contornoDe(forma, 30, 1.7);
    // La máscara no dice cuál es la punta: se pone hacia arriba.
    const arriba = Math.cos(u.angulo) > 0 ? u : voltear(u);
    const r = formaDe([arriba]);
    expect(r.forma).toBe(forma);
    expect(Math.abs(r.proporcion - c.largo / 30)).toBeLessThan(0.15);
  });
});
