import {
  aplicar,
  colocarEnFila,
  colocarEnMano,
  enEspejo,
  escorzoDe,
  suavizar,
  tocaUna,
} from './colocar';
import { CATALOGO_COMPILADO } from '../../core/catalogo.service';
import { contorno, malla } from './contorno';
import { luzGeneral, tonosDeLaFoto, type Muestra } from './luz';
import {
  DEDOS,
  DISENO_INICIAL,
  FORMAS,
  INSPIRACIONES,
  LARGOS,
  describir,
  disenoDeTrabajo,
  disenoDesdeTexto,
  esAcento,
  leerDiseno,
  planDe,
  type Diseno,
} from './opciones';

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
      'Diseño del probador: forma almendra, largo medio, color nude rosado con blanco leche, acabado brillante, estilo francés.',
    );
    const d: Diseno = {
      ...DISENO_INICIAL,
      acento: 'dos',
      estiloAcento: 'flores',
      pedreria: 'perlas',
      dondePedreria: 'acento',
      arreglo: 'linea',
    };
    expect(describir(d)).toContain('acento en medio y anular: flores');
    expect(describir(d)).toContain('pedrería: perlas en las de acento, en línea');
  });

  it('ignora valores guardados que no existen', () => {
    const d = leerDiseno({ forma: 'stiletto', color: '#123456', acabado: 'neón', largo: 'largo' });
    expect(d).toEqual({ ...DISENO_INICIAL, forma: 'stiletto', largo: 'largo' });
    // Diseños guardados antes del color secundario siguen sirviendo.
    expect(leerDiseno({ color: '#f1b9c4', acento: 'brillantes' }).color2).toBe(
      DISENO_INICIAL.color2,
    );
  });

  it('reparte acentos y pedrería entre los dedos', () => {
    const conAcento = (d: Partial<Diseno>) =>
      DEDOS.filter(({ valor }) => esAcento({ ...DISENO_INICIAL, ...d }, valor)).map((x) => x.valor);
    expect(conAcento({ acento: 'ninguno' })).toEqual([]);
    expect(conAcento({ acento: 'alternadas' })).toEqual(['indice', 'anular']);
    expect(conAcento({ acento: 'mix' })).toHaveLength(5);

    const d: Diseno = {
      ...DISENO_INICIAL,
      color2: '#c9a55a',
      acento: 'anular',
      estiloAcento: 'secundario',
      pedreria: 'cristales',
      dondePedreria: 'acento',
    };
    // La de acento es toda dorada y en espejo; las demás llevan el francés con punta de metal.
    expect(planDe(d, 'anular')).toMatchObject({
      estilo: 'liso',
      color: '#c9a55a',
      acabado: 'cromado',
      pedreria: 'cristales',
    });
    expect(planDe(d, 'medio')).toMatchObject({
      estilo: 'frances',
      metalico: true,
      pedreria: 'ninguna',
    });
    // "En todas" llega a los cinco dedos; "solo en una", al anular.
    const todas = DEDOS.map((x) => planDe({ ...d, dondePedreria: 'todas' }, x.valor).pedreria);
    expect(new Set(todas)).toEqual(new Set(['cristales']));
    const una = DEDOS.filter(
      (x) =>
        planDe({ ...d, acento: 'ninguno', dondePedreria: 'una' }, x.valor).pedreria !== 'ninguna',
    );
    expect(una.map((x) => x.valor)).toEqual(['anular']);
  });

  it('las inspiraciones son diseños válidos del catálogo', () => {
    for (const i of INSPIRACIONES) {
      expect(i.id).toMatch(/^NI-\d{2}$/);
      expect(leerDiseno({ ...i.diseno })).toEqual(i.diseno);
    }
  });

  it('todo el catálogo tiene su versión 3D hecha a mano', () => {
    const hechos = new Set(INSPIRACIONES.map((i) => i.id));
    for (const t of CATALOGO_COMPILADO.trabajos) expect(hechos).toContain(t.id);
    expect(hechos.size).toBe(INSPIRACIONES.length);
  });

  it('un diseño nuevo del catálogo se arma con su título y su descripción', () => {
    const nuevo = {
      id: 'NI-99',
      titulo: 'Francés rojo',
      alt: 'Uñas cuadradas cortas en tono nude con puntas francesas en rojo y un moño.',
    };
    const d = disenoDeTrabajo(nuevo);
    expect(d).toEqual(leerDiseno({ ...d }));
    expect(d).toMatchObject({
      forma: 'cuadrada',
      largo: 'corto',
      color: '#e3b9ab',
      color2: '#b0162b',
      estilo: 'frances',
      pedreria: 'mono',
    });

    // "verde olivo" no se lee también como "verde"; "dos de ellas" es un acento.
    expect(
      disenoDesdeTexto('Uñas almendradas en verde olivo; dos de ellas con estrellas blancas.'),
    ).toMatchObject({
      color: '#6f7444',
      color2: '#f3eee8',
      estilo: 'liso',
      acento: 'dos',
      estiloAcento: 'estrellas',
    });
    expect(disenoDesdeTexto('Algo sin pistas')).toEqual(
      expect.objectContaining({ forma: 'almendra', estilo: 'liso', pedreria: 'ninguna' }),
    );
  });
});

describe('Probador: uñas sobre la foto de la mano', () => {
  // Mano de frente con los dedos hacia arriba: cada dedo con su articulación y su punta.
  const puntos = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
  const dedo = (articulacion: number, punta: number, x: number) => {
    puntos[articulacion] = { x, y: 300 };
    puntos[punta] = { x, y: 200 };
  };
  dedo(3, 4, 100);
  dedo(7, 8, 200);
  dedo(11, 12, 300);
  dedo(15, 16, 400);
  dedo(19, 20, 500);

  it('pone la cutícula en la falange y la uña apuntando a la punta', () => {
    const c = colocarEnMano(puntos).indice;
    expect(c.x).toBe(200);
    expect(c.y).toBeCloseTo(258);
    expect(c.angulo).toBeCloseTo(0);
    // Ancho de uña ≈ 60 % de la falange (100 px) para un tip de 12.5 mm.
    expect(c.pxPorMm * 12.5).toBeCloseTo(60);
  });

  it('gira la uña con el dedo', () => {
    const girado = [...puntos];
    girado[7] = { x: 200, y: 300 };
    girado[8] = { x: 300, y: 300 };
    expect(colocarEnMano(girado).indice.angulo).toBeCloseTo(Math.PI / 2);
  });

  it('suma el ajuste propio y el de todas', () => {
    const base = colocarEnMano(puntos).medio;
    const c = aplicar(
      base,
      { dx: 10, dy: 0, giro: 90, tam: 2 },
      { dx: 0, dy: 5, giro: 0, tam: 1.5 },
    );
    expect(c.x).toBe(base.x + 10);
    expect(c.y).toBe(base.y + 5);
    expect(c.angulo).toBeCloseTo(base.angulo + Math.PI / 2);
    expect(c.pxPorMm).toBeCloseTo(base.pxPorMm * 3);
  });

  it('detecta si se tocó la uña', () => {
    const c = colocarEnMano(puntos).indice;
    // La uña va de la cutícula (y = 258) hacia arriba.
    expect(tocaUna({ x: 200, y: 240 }, c, 12.5, 20)).toBe(true);
    expect(tocaUna({ x: 200, y: 330 }, c, 12.5, 20)).toBe(false);
    expect(tocaUna({ x: 280, y: 240 }, c, 12.5, 20)).toBe(false);
  });

  it('sin mano detectada, deja las uñas en fila dentro de la foto', () => {
    const fila = colocarEnFila(1000, 800);
    for (const c of Object.values(fila)) {
      expect(c.x).toBeGreaterThan(0);
      expect(c.x).toBeLessThan(1000);
      expect(c.angulo).toBe(0);
    }
  });
});

describe('Probador: cámara en vivo', () => {
  const c = { x: 100, y: 100, angulo: 0, pxPorMm: 4, escorzo: 1 };

  it('suaviza el movimiento a medio camino y gira por el camino corto', () => {
    const s = suavizar(c, { x: 200, y: 0, angulo: 0, pxPorMm: 6, escorzo: 0.6 }, 0.5);
    expect(s).toEqual({ x: 150, y: 50, angulo: 0, pxPorMm: 5, escorzo: 0.8 });
    // De 170° a -170° hay 20° de diferencia, no 340°.
    const a = (g: number) => (g * Math.PI) / 180;
    const giro = suavizar({ ...c, angulo: a(170) }, { ...c, angulo: a(-170) }, 0.5).angulo;
    expect(Math.abs(Math.cos(giro) - Math.cos(a(180)))).toBeLessThan(1e-9);
  });

  it('refleja la colocación en espejo para la cámara frontal', () => {
    expect(enEspejo({ ...c, angulo: 0.3 }, 1000)).toEqual({ ...c, x: 900, angulo: -0.3 });
  });
});

describe('Probador: luz y perspectiva de la foto', () => {
  const muestra = (r: number, g: number, b: number, w = 8, h = 8): Muestra => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([r, g, b, 255], i * 4);
    return { data, width: w, height: h };
  };

  it('una foto clara y blanca no cambia las uñas', () => {
    const { exposicion, color } = luzGeneral(muestra(245, 245, 245));
    expect(exposicion).toBe(1);
    expect(color).toEqual([1, 1, 1]);
  });

  it('una foto oscura y cálida oscurece y entibia las uñas', () => {
    const { exposicion, color } = luzGeneral(muestra(120, 90, 60));
    expect(exposicion).toBeLessThan(0.7);
    expect(color[0]).toBe(1);
    expect(color[2]).toBeLessThan(color[1]);
    expect(color[2]).toBeGreaterThanOrEqual(0.82);
  });

  it('el dedo en sombra lleva la uña más oscura', () => {
    // Mitad izquierda oscura, mitad derecha clara.
    const m = muestra(230, 230, 230, 20, 20);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 10; x++) m.data.set([120, 120, 120], (y * 20 + x) * 4);
    const fila = colocarEnFila(20, 20);
    const tonos = tonosDeLaFoto(m, fila, 1);
    expect(tonos.pulgar[0]).toBeLessThan(tonos.menique[0]);
  });

  it('acorta la uña si el dedo apunta a la cámara', () => {
    expect(escorzoDe(100, 0)).toBe(1);
    expect(escorzoDe(100, 20)).toBe(1); // inclinación pequeña: se ignora
    expect(escorzoDe(100, 100)).toBeCloseTo(0.77, 2);
    expect(escorzoDe(10, 100)).toBe(0.5);
    // El ancho de la uña se calcula con el largo real del dedo.
    const puntos = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    puntos[7] = { x: 100, y: 200, z: 0 };
    puntos[8] = { x: 100, y: 100, z: -100 };
    const indice = colocarEnMano(puntos).indice;
    expect(indice.escorzo).toBeLessThan(0.8);
    const plano = colocarEnMano(puntos.map((p) => ({ ...p, z: 0 }))).indice;
    expect(indice.pxPorMm).toBeGreaterThan(plano.pxPorMm);
  });
});
