import { MEDIDAS } from './contorno';
import { DEDOS, type Dedo } from './opciones';

/**
 * Dónde va cada uña en la foto de la mano. Sin Three.js ni MediaPipe: solo geometría.
 */

export interface Punto {
  x: number;
  y: number;
  /** Profundidad (hacia la cámara es negativo), en la misma escala que x. */
  z?: number;
}

export interface Colocacion {
  /** Cutícula, en píxeles de la foto. */
  x: number;
  y: number;
  /** Giro en radianes: 0 = la uña apunta hacia arriba de la foto. */
  angulo: number;
  /** Píxeles de la foto por milímetro de uña. */
  pxPorMm: number;
  /**
   * Escorzo: si el dedo apunta hacia la cámara, la uña se ve más corta (1 = de frente,
   * 0.5 = la mitad de largo). El ancho no cambia.
   */
  escorzo: number;
}

/** Ajuste de la clienta sobre lo detectado. */
export interface Ajuste {
  dx: number;
  dy: number;
  /** Grados. */
  giro: number;
  /** Multiplicador del tamaño (1 = como se detectó). */
  tam: number;
}

export const SIN_AJUSTE: Ajuste = { dx: 0, dy: 0, giro: 0, tam: 1 };

/**
 * Puntos de MediaPipe de cada dedo: la punta y la articulación anterior (en el pulgar,
 * la única que tiene). La falange de la punta mide cerca de 1.7 veces el ancho de la uña,
 * y la cutícula queda un poco antes de la mitad de esa falange.
 */
const FALANGE: Record<Dedo, { punta: number; articulacion: number; ancho: number }> = {
  pulgar: { punta: 4, articulacion: 3, ancho: 0.56 },
  indice: { punta: 8, articulacion: 7, ancho: 0.6 },
  medio: { punta: 12, articulacion: 11, ancho: 0.6 },
  anular: { punta: 16, articulacion: 15, ancho: 0.6 },
  menique: { punta: 20, articulacion: 19, ancho: 0.58 },
};
const CUTICULA = 0.42;

/**
 * Cuánto se acorta la uña según la inclinación del dedo. La profundidad de MediaPipe es
 * aproximada: abajo de 8 % de inclinación se ignora y nunca se acorta a menos de la mitad.
 */
export function escorzoDe(plano: number, profundidad: number): number {
  const real = Math.hypot(plano, profundidad);
  if (!real) return 1;
  return Math.min(1, Math.max(0.5, plano / real / 0.92));
}

export function colocarEnMano(puntos: readonly Punto[]): Record<Dedo, Colocacion> {
  const resultado = {} as Record<Dedo, Colocacion>;
  for (const { valor: dedo } of DEDOS) {
    const f = FALANGE[dedo];
    const a = puntos[f.articulacion];
    const p = puntos[f.punta];
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const plano = Math.hypot(dx, dy);
    const escorzo = escorzoDe(plano, (p.z ?? 0) - (a.z ?? 0));
    // El ancho de la uña se mide con el largo real del dedo, no con el acortado.
    const largo = plano / escorzo;
    resultado[dedo] = {
      x: a.x + dx * CUTICULA,
      y: a.y + dy * CUTICULA,
      angulo: Math.atan2(dx, -dy),
      pxPorMm: (largo * f.ancho) / MEDIDAS[dedo].ancho,
      escorzo,
    };
  }
  return resultado;
}

/** Sin mano detectada: las uñas en fila a media foto, para acomodarlas a mano. */
export function colocarEnFila(ancho: number, alto: number): Record<Dedo, Colocacion> {
  const pxPorMm = (Math.min(ancho, alto) * 0.07) / 13;
  const resultado = {} as Record<Dedo, Colocacion>;
  DEDOS.forEach(({ valor: dedo }, i) => {
    resultado[dedo] = {
      x: ancho * (0.2 + i * 0.15),
      y: alto * 0.6,
      angulo: 0,
      pxPorMm,
      escorzo: 1,
    };
  });
  return resultado;
}

/** Colocación final: lo detectado más el ajuste de esa uña y el de todas. */
export function aplicar(base: Colocacion, propio: Ajuste, todas: Ajuste): Colocacion {
  return {
    x: base.x + propio.dx + todas.dx,
    y: base.y + propio.dy + todas.dy,
    angulo: base.angulo + ((propio.giro + todas.giro) * Math.PI) / 180,
    pxPorMm: base.pxPorMm * propio.tam * todas.tam,
    escorzo: base.escorzo,
  };
}

/**
 * ¿El punto (en píxeles de la foto) cae sobre la uña? Se lleva el punto al espacio de la
 * uña (cutícula en el origen, punta hacia -y) y se compara con su rectángulo, con holgura
 * para que sea fácil tocarla con el dedo.
 */
export function tocaUna(
  punto: Punto,
  c: Colocacion,
  ancho: number,
  largo: number,
  holgura = 1.35,
): boolean {
  const dx = punto.x - c.x;
  const dy = punto.y - c.y;
  const cos = Math.cos(-c.angulo);
  const sin = Math.sin(-c.angulo);
  const lx = (dx * cos - dy * sin) / c.pxPorMm;
  const ly = (dx * sin + dy * cos) / c.pxPorMm / c.escorzo;
  return Math.abs(lx) <= (ancho / 2) * holgura && ly <= largo * 0.15 && ly >= -largo * holgura;
}

/**
 * Suaviza el movimiento en video: cada cuadro se acerca a lo detectado sin brincar.
 * `k` = cuánto se acerca (0 = no se mueve, 1 = salta directo). El giro toma el camino corto.
 */
export function suavizar(antes: Colocacion, ahora: Colocacion, k: number): Colocacion {
  let giro = ahora.angulo - antes.angulo;
  giro = Math.atan2(Math.sin(giro), Math.cos(giro));
  return {
    x: antes.x + (ahora.x - antes.x) * k,
    y: antes.y + (ahora.y - antes.y) * k,
    angulo: antes.angulo + giro * k,
    pxPorMm: antes.pxPorMm + (ahora.pxPorMm - antes.pxPorMm) * k,
    escorzo: antes.escorzo + (ahora.escorzo - antes.escorzo) * k,
  };
}

/** Lo mismo visto en espejo (cámara frontal): para guardar la foto tal como se veía. */
export function enEspejo(c: Colocacion, ancho: number): Colocacion {
  return { ...c, x: ancho - c.x, angulo: -c.angulo };
}
