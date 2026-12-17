import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerOptions,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { Punto } from './colocar';

/**
 * Detección de la mano con MediaPipe (Google), dentro del navegador: ni la foto ni el
 * video salen del teléfono. Los archivos del motor se sirven desde este sitio
 * (/mediapipe) y el modelo de manos se descarga de Google la primera vez que se usa.
 */

const MODELO =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const OPCIONES: HandLandmarkerOptions = {
  numHands: 1,
  minHandDetectionConfidence: 0.4,
  minHandPresenceConfidence: 0.4,
};

let archivos: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;
let detector: Promise<HandLandmarker> | null = null;

function motor(): ReturnType<typeof FilesetResolver.forVisionTasks> {
  archivos ??= FilesetResolver.forVisionTasks('/mediapipe').catch((e) => {
    archivos = null;
    throw e;
  });
  return archivos;
}

function cargar(): Promise<HandLandmarker> {
  detector ??= motor()
    .then((a) =>
      HandLandmarker.createFromOptions(a, {
        ...OPCIONES,
        baseOptions: { modelAssetPath: MODELO, delegate: 'CPU' },
        runningMode: 'IMAGE',
      }),
    )
    .catch((e) => {
      detector = null;
      throw e;
    });
  return detector;
}

/**
 * Puntos en píxeles, o `null` si no hay mano. Con fotos muy de cerca a veces "encuentra"
 * una mano diminuta que no existe: se descarta si abarca menos del 20 % de la imagen.
 */
function aPixeles(
  puntos: NormalizedLandmark[] | undefined,
  ancho: number,
  alto: number,
): Punto[] | null {
  if (!puntos?.length) return null;
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  const extension = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (extension < 0.2) return null;
  // MediaPipe da la profundidad (z) en la misma escala que x.
  return puntos.map((p) => ({ x: p.x * ancho, y: p.y * alto, z: p.z * ancho }));
}

/** Los 21 puntos de la mano en píxeles de la imagen, o `null` si no se encontró. */
export async function detectarMano(imagen: HTMLCanvasElement): Promise<Punto[] | null> {
  const d = await cargar();
  return aPixeles(d.detect(imagen).landmarks[0], imagen.width, imagen.height);
}

/**
 * Todas las manos que se puedan encontrar en una foto de referencia (de internet, con dos
 * manos, de lado o de lejos): además de la foto completa, se busca por pedazos y girada.
 * Los puntos siempre vienen en píxeles de la foto original. Deja de buscar en cuanto
 * `basta` dice que una mano ya sirve.
 */
export async function buscarManos(
  foto: HTMLCanvasElement,
  basta: (mano: Punto[]) => boolean,
): Promise<void> {
  const d = await cargar();
  const { width: w, height: h } = foto;
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d')!;
  let encontradas = 0;

  const buscar = (x: number, y: number, ancho: number, alto: number, giro: number): boolean => {
    const escala = Math.min(1.5, 900 / Math.max(ancho, alto));
    const a = Math.round(ancho * escala);
    const b = Math.round(alto * escala);
    const acostada = giro % 180 !== 0;
    lienzo.width = acostada ? b : a;
    lienzo.height = acostada ? a : b;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(lienzo.width / 2, lienzo.height / 2);
    ctx.rotate((giro * Math.PI) / 180);
    ctx.drawImage(foto, x, y, ancho, alto, -a / 2, -b / 2, a, b);
    const inversa = ctx.getTransform().inverse();
    for (const mano of d.detect(lienzo).landmarks) {
      const puntos = aPixeles(mano, lienzo.width, lienzo.height);
      if (!puntos) continue;
      const enFoto = puntos.map((p) => {
        const q = inversa.transformPoint({ x: p.x, y: p.y });
        return {
          x: x + (q.x + a / 2) / escala,
          y: y + (q.y + b / 2) / escala,
          z: (p.z ?? 0) / escala,
        };
      });
      encontradas++;
      if (basta(enFoto)) return true;
    }
    return false;
  };
  // Se suelta el hilo entre búsquedas para que la página no se congele.
  const respirar = () => new Promise((r) => setTimeout(r));

  await d.setOptions({ numHands: 2, minHandDetectionConfidence: 0.25 });
  try {
    if (buscar(0, 0, w, h, 0)) return;
    // Cuadros de casi 3/4 de la foto, encimados.
    const l = Math.min(w, h) * 0.72;
    for (const x of [(w - l) / 2, 0, w - l]) {
      for (const y of [(h - l) / 2, 0, h - l]) {
        await respirar();
        if (buscar(x, y, l, l, 0)) return;
      }
    }
    if (encontradas > 0) return;
    for (const giro of [90, 180, 270]) {
      await respirar();
      if (buscar(0, 0, w, h, giro)) return;
    }
  } finally {
    await d.setOptions({ numHands: 1, minHandDetectionConfidence: 0.4 });
  }
}

export interface Seguidor {
  /** Puntos de la mano en el cuadro actual del video (en píxeles del video). */
  detectar(video: HTMLVideoElement, tiempo: number): Punto[] | null;
  cerrar(): void;
}

/** Detector para video: sigue la mano cuadro por cuadro. Usa la tarjeta gráfica si puede. */
export async function crearSeguidor(): Promise<Seguidor> {
  const a = await motor();
  const crear = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(a, {
      ...OPCIONES,
      baseOptions: { modelAssetPath: MODELO, delegate },
      runningMode: 'VIDEO',
    });
  const d = await crear('GPU').catch(() => crear('CPU'));
  let ultimo = 0;
  return {
    detectar(video, tiempo) {
      // MediaPipe exige tiempos que siempre avancen.
      ultimo = Math.max(tiempo, ultimo + 1);
      return aPixeles(
        d.detectForVideo(video, ultimo).landmarks[0],
        video.videoWidth,
        video.videoHeight,
      );
    },
    cerrar() {
      d.close();
    },
  };
}
