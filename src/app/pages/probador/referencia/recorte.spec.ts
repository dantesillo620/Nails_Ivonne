import { describe, expect, it } from 'vitest';
import { DEDOS, type Forma } from '../opciones';
import {
  ajustarAlBorde,
  borde,
  fuenteDe,
  proporcionComun,
  puntaDe,
  recorteAlCentro,
  recorteDeTrazo,
  type Parche,
  type Recorte,
} from './recorte';
import { contornoDe } from '../contorno';

const LADO = 190;

/** Dibuja una uña de un color sobre piel de otro. */
function parcheCon(r: Recorte, forma: Forma): Parche {
  const data = new Uint8ClampedArray(LADO * LADO * 4);
  const c = contornoDe(forma, r.ancho, r.proporcion);
  const cos = Math.cos(-r.angulo);
  const sin = Math.sin(-r.angulo);
  for (let y = 0; y < LADO; y++) {
    for (let x = 0; x < LADO; x++) {
      const dx = x - r.x;
      const dy = y - r.y;
      const lx = dx * cos - dy * sin;
      const ly = -(dx * sin + dy * cos);
      const dentro = ly >= 0 && ly <= c.largo && Math.abs(lx) <= c.medioAncho(ly);
      data.set(dentro ? [140, 10, 50, 255] : [215, 170, 145, 255], (y * LADO + x) * 4);
    }
  }
  return { data, width: LADO, height: LADO, x0: 0, y0: 0, escala: 1, piel: [215, 170, 145] };
}

const base: Recorte = { x: 95, y: 130, angulo: 0.3, ancho: 40, proporcion: 1.7, visible: true };

describe('recorte de uñas de una foto', () => {
  it('las normales del contorno apuntan hacia afuera', () => {
    for (const p of borde('almendra', 1.6)) {
      // El centro de la uña queda siempre del lado contrario a la normal.
      expect(p.nx * p.x + p.ny * (p.y + 0.8)).toBeGreaterThan(0);
    }
  });

  it('encuentra el borde aunque el contorno empiece corrido', () => {
    const parche = parcheCon(base, 'almendra');
    const { recorte } = ajustarAlBorde(
      parche,
      { ...base, x: 101, y: 138, angulo: 0.18, ancho: 33, proporcion: 1.5 },
      'almendra',
    );
    expect(Math.hypot(recorte.x - base.x, recorte.y - base.y)).toBeLessThan(5);
    expect(Math.abs(recorte.ancho - base.ancho)).toBeLessThan(4);
    expect(Math.abs(recorte.angulo - base.angulo)).toBeLessThan(0.1);
  });

  it('un trazo de la cutícula a la punta define la uña', () => {
    const r = recorteDeTrazo({ x: 10, y: 50 }, { x: 60, y: 50 }, 25);
    expect(r.angulo).toBeCloseTo(Math.PI / 2);
    expect(r.proporcion).toBeCloseTo(2);
    expect(puntaDe(r).x).toBeCloseTo(60);
    expect(puntaDe(r).y).toBeCloseTo(50);
  });

  it('con una sola uña marcada, los demás dedos la copian', () => {
    const r = recorteAlCentro(800, 600);
    for (const { valor } of DEDOS) expect(fuenteDe(r, valor)).toBe('medio');
    expect(proporcionComun(r)).toBeCloseTo(1.6);
    // Con el acento en el anular, los otros dedos siguen con la de base.
    const conAcento = { ...r, anular: { ...r.medio } };
    expect(fuenteDe(conAcento, 'menique')).toBe('medio');
    expect(fuenteDe(conAcento, 'anular')).toBe('anular');
  });
});
