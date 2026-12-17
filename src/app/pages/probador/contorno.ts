import type { Dedo, Forma, Largo } from './opciones';

/**
 * Geometría de un tip de uña, sin Three.js (se puede probar aparte).
 *
 * Cada uña vive en su propio espacio: la cutícula en y = 0, la punta en y = largo,
 * el ancho en x (centrado) y la cara visible hacia +z. Las medidas son milímetros
 * aproximados de un tip real.
 */

/** Ancho de cada tip (mm) y su lugar en el abanico. */
export const MEDIDAS: Record<Dedo, { ancho: number; angulo: number; radio: number }> = {
  pulgar: { ancho: 15, angulo: -30, radio: 58 },
  indice: { ancho: 12.5, angulo: -15, radio: 62 },
  medio: { ancho: 13.5, angulo: 0, radio: 64 },
  anular: { ancho: 12.5, angulo: 15, radio: 62 },
  menique: { ancho: 10.5, angulo: 30, radio: 58 },
};

/** Largo total del tip en proporción a su ancho. */
const PROPORCION: Record<Largo, number> = { corto: 1.2, medio: 1.6, largo: 2.15 };

interface Perfil {
  /** Cuánto se angosta el cuerpo antes de la punta (0 = lados rectos). */
  angosta: number;
  /** Dónde empieza a angostarse (fracción del largo). */
  desde: number;
  /** Largo de la punta, en proporción al ancho. */
  punta: number;
  /** Exponente de la punta: 2 = circular, más alto = cuadrada, menos de 2 = en pico. */
  exponente: number;
}

const PERFILES: Record<Forma, Perfil> = {
  cuadrada: { angosta: 0, desde: 0.5, punta: 0.14, exponente: 5 },
  redonda: { angosta: 0.04, desde: 0.4, punta: 0.5, exponente: 2 },
  almendra: { angosta: 0.12, desde: 0.35, punta: 0.85, exponente: 1.75 },
  bailarina: { angosta: 0.32, desde: 0.3, punta: 0.12, exponente: 5 },
  stiletto: { angosta: 0.1, desde: 0.3, punta: 1.35, exponente: 1.22 },
};

export interface Contorno {
  ancho: number;
  largo: number;
  /** Medio ancho del tip a la altura y (0 fuera de la uña). */
  medioAncho(y: number): number;
  /** Altura de la cara visible en (x, y): curva de lado a lado, punta que baja y ápice. */
  altura(x: number, y: number): number;
}

const suave = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Superelipse: 1 en el inicio del tramo, 0 al final. */
const tapa = (t: number, exponente: number) =>
  t <= 0 ? 1 : t >= 1 ? 0 : Math.pow(1 - Math.pow(t, exponente), 1 / exponente);

export function contorno(forma: Forma, largo: Largo, dedo: Dedo): Contorno {
  return contornoDe(forma, MEDIDAS[dedo].ancho, PROPORCION[largo]);
}

/** Contorno con cualquier proporción de largo a ancho (para las uñas de una foto). */
export function contornoDe(forma: Forma, ancho: number, proporcion: number): Contorno {
  const total = ancho * proporcion;
  const p = PERFILES[forma];
  // La punta nunca ocupa más del 70 % del tip (un stiletto corto sigue siendo en pico).
  const punta = Math.min(p.punta * ancho, total * 0.7);
  const base = ancho * 0.24;

  const medioAncho = (y: number): number => {
    if (y <= 0 || y >= total) return 0;
    const cuticula = tapa((base - y) / base, 2.4);
    const lados = 1 - p.angosta * suave(p.desde * total, total - punta * 0.4, y);
    const extremo = tapa((y - (total - punta)) / punta, p.exponente);
    return (ancho / 2) * cuticula * lados * extremo;
  };

  // Curva C (de lado a lado), la punta baja un poco y el ápice da volumen al centro.
  const curvaC = ancho * 0.17;
  const caida = 0.07;
  const apice = ancho * 0.035;
  const altura = (x: number, y: number): number => {
    const r = x / (ancho / 2);
    const v = y / total;
    return curvaC * (1 - r * r) - caida * total * v * v + apice * Math.sin(Math.PI * v);
  };

  return { ancho, largo: total, medioAncho, altura };
}

export interface Malla {
  posiciones: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  /** Triángulos de la cara visible y del canto (diseño). */
  frente: { inicio: number; cuenta: number };
  /** Triángulos de la cara interior (plástico del tip). */
  reverso: { inicio: number; cuenta: number };
}

/**
 * Malla del tip: cara visible, cara interior y canto. La rejilla va de lado a lado (u)
 * y de la cutícula a la punta (v); en los extremos el ancho llega a cero y se cierra sola.
 */
export function malla(c: Contorno, columnas = 28, filas = 110): Malla {
  const grosor = c.ancho * 0.035;
  const porCara = (columnas + 1) * (filas + 1);
  const porCanto = (filas + 1) * 2 * 2;
  const posiciones = new Float32Array((porCara * 2 + porCanto) * 3);
  const uvs = new Float32Array((porCara * 2 + porCanto) * 2);
  let p = 0;
  let t = 0;
  const punto = (x: number, y: number, z: number) => {
    posiciones[p++] = x;
    posiciones[p++] = y;
    posiciones[p++] = z;
    uvs[t++] = x / c.ancho + 0.5;
    uvs[t++] = y / c.largo;
  };

  // Las filas se juntan cerca de la cutícula y la punta, donde cambia la forma.
  const ys: number[] = [];
  for (let j = 0; j <= filas; j++) {
    const v = j / filas;
    ys.push(c.largo * (v - (Math.sin(2 * Math.PI * v) / (2 * Math.PI)) * 0.6));
  }

  for (const cara of [0, 1]) {
    for (const y of ys) {
      const m = c.medioAncho(y);
      for (let i = 0; i <= columnas; i++) {
        const x = ((i / columnas) * 2 - 1) * m;
        punto(x, y, c.altura(x, y) - cara * grosor);
      }
    }
  }
  // Canto: borde izquierdo y derecho, de la cara visible a la interior.
  for (const lado of [-1, 1]) {
    for (const y of ys) {
      const x = lado * c.medioAncho(y);
      const z = c.altura(x, y);
      punto(x, y, z);
      punto(x, y, z - grosor);
    }
  }

  const indices: number[] = [];
  const cara = (desde: number, invertir: boolean) => {
    for (let j = 0; j < filas; j++) {
      for (let i = 0; i < columnas; i++) {
        const a = desde + j * (columnas + 1) + i;
        const b = a + 1;
        const d = a + columnas + 1;
        const e = d + 1;
        if (invertir) indices.push(a, d, b, b, d, e);
        else indices.push(a, b, e, a, e, d);
      }
    }
  };
  cara(0, false);
  const inicioCanto = porCara * 2;
  for (const [n, lado] of [
    [0, -1],
    [1, 1],
  ] as const) {
    const desde = inicioCanto + n * (filas + 1) * 2;
    for (let j = 0; j < filas; j++) {
      const arriba = desde + j * 2;
      const abajo = arriba + 1;
      const arriba2 = arriba + 2;
      const abajo2 = arriba + 3;
      if (lado > 0) indices.push(arriba, abajo, abajo2, arriba, abajo2, arriba2);
      else indices.push(arriba, abajo2, abajo, arriba, arriba2, abajo2);
    }
  }
  const cuentaFrente = indices.length;
  cara(porCara, true);

  return {
    posiciones,
    uvs,
    indices: Uint32Array.from(indices),
    frente: { inicio: 0, cuenta: cuentaFrente },
    reverso: { inicio: cuentaFrente, cuenta: indices.length - cuentaFrente },
  };
}
