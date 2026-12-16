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
