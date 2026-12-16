import { contorno, malla } from './contorno';
import { DEDOS, DISENO_INICIAL, FORMAS, LARGOS, describir, leerDiseno } from './opciones';

describe('Probador: contorno del tip', () => {
  it('se cierra en la cutícula y en la punta, y tiene ancho en medio', () => {
    for (const { valor: forma } of FORMAS) {
      for (const { valor: largo } of LARGOS) {
        for (const { valor: dedo } of DEDOS) {
          const c = contorno(forma, largo, dedo);
          expect(c.medioAncho(0)).toBe(0);
          expect(c.medioAncho(c.largo)).toBe(0);
          const medio = c.medioAncho(c.largo * 0.4);
          expect(medio).toBeGreaterThan(c.ancho * 0.4);
          expect(medio).toBeLessThanOrEqual(c.ancho / 2);
        }
      }
    }
  });

  it('el stiletto termina más angosto que la cuadrada', () => {
    const cerca = (c: ReturnType<typeof contorno>) => c.medioAncho(c.largo * 0.95);
    expect(cerca(contorno('stiletto', 'medio', 'medio'))).toBeLessThan(
      cerca(contorno('cuadrada', 'medio', 'medio')) / 2,
    );
  });

  it('el largo cambia la proporción del tip', () => {
    const corto = contorno('almendra', 'corto', 'indice');
    const largo = contorno('almendra', 'largo', 'indice');
    expect(largo.largo).toBeGreaterThan(corto.largo * 1.5);
    expect(largo.ancho).toBe(corto.ancho);
  });

  it('la malla no tiene valores inválidos ni índices fuera de rango', () => {
    const m = malla(contorno('bailarina', 'largo', 'pulgar'));
    expect(m.posiciones.every(Number.isFinite)).toBe(true);
    const vertices = m.posiciones.length / 3;
    expect(Math.max(...m.indices)).toBeLessThan(vertices);
    expect(m.frente.cuenta + m.reverso.cuenta).toBe(m.indices.length);
    expect(m.indices.length % 3).toBe(0);
  });
});

describe('Probador: opciones', () => {
  it('describe el diseño para los comentarios de la cita', () => {
    expect(describir(DISENO_INICIAL)).toBe(
      'Diseño del probador: forma almendra, largo medio, color rosa ballet, acabado brillante, estilo francés.',
    );
    expect(describir({ ...DISENO_INICIAL, acento: 'brillantes' })).toContain(
      'acento brillantes en el anular',
    );
  });

  it('ignora valores guardados que no existen', () => {
    const d = leerDiseno({ forma: 'stiletto', color: '#123456', acabado: 'neón', largo: 'largo' });
    expect(d).toEqual({ ...DISENO_INICIAL, forma: 'stiletto', largo: 'largo' });
  });
});
