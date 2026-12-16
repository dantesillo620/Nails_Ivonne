import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Punto } from './colocar';

/**
 * Detección de la mano con MediaPipe (Google), dentro del navegador: la foto no sale
 * del teléfono. Los archivos del motor se sirven desde este sitio (/mediapipe) y el
 * modelo de manos se descarga de Google la primera vez que alguien lo usa.
 */

const MODELO =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let detector: Promise<HandLandmarker> | null = null;

function cargar(): Promise<HandLandmarker> {
  detector ??= FilesetResolver.forVisionTasks('/mediapipe')
    .then((archivos) =>
      HandLandmarker.createFromOptions(archivos, {
        baseOptions: { modelAssetPath: MODELO, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numHands: 1,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
      }),
    )
    .catch((e) => {
      detector = null;
      throw e;
    });
  return detector;
}

/** Los 21 puntos de la mano en píxeles de la imagen, o `null` si no se encontró. */
export async function detectarMano(imagen: HTMLCanvasElement): Promise<Punto[] | null> {
  const d = await cargar();
  const puntos = d.detect(imagen).landmarks[0];
  if (!puntos?.length) return null;
  // Con fotos muy de cerca a veces "encuentra" una mano diminuta que no existe: se descarta.
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  const extension = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (extension < 0.2) return null;
  return puntos.map((p) => ({ x: p.x * imagen.width, y: p.y * imagen.height }));
}
