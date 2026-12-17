import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm';
import { medirUna, separar, type Una } from './unas';

/**
 * Encuentra las uñas de una foto con una red neuronal (YOLOv8 de segmentación entrenada con
 * fotos de uñas, ver public/modelos/LEEME.txt). Corre en el teléfono con ONNX Runtime: la foto
 * no se manda a ningún lado. Este archivo se descarga solo cuando la clienta sube una foto.
 */
const MODELO = '/modelos/unas.onnx';
const CONFIANZA = 0.4;
const CANALES = 37;

export interface Region {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

let sesion: Promise<InferenceSession> | null = null;

export function cargar(): Promise<InferenceSession> {
  env.wasm.wasmPaths = { wasm: '/ort/ort-wasm-simd-threaded.wasm' };
  // Con varios hilos haría falta aislar el sitio (COOP/COEP); con uno basta.
  env.wasm.numThreads = 1;
  sesion ??= InferenceSession.create(MODELO, { executionProviders: ['wasm'] }).catch((e) => {
    sesion = null;
    throw e;
  });
  return sesion;
}

/**
 * Uñas de la foto (o de una parte de ella), medidas en píxeles de la foto. `lado` es el tamaño
 * con el que trabaja la red: más grande, más precisa y más lenta.
 */
export async function detectarUnas(
  foto: HTMLCanvasElement,
  r: Region,
  lado: number,
): Promise<Una[]> {
  const s = await cargar();
  const escala = lado / Math.max(r.ancho, r.alto);
  const w = Math.ceil((r.ancho * escala) / 32) * 32;
  const h = Math.ceil((r.alto * escala) / 32) * 32;
  const lienzo = document.createElement('canvas');
  lienzo.width = w;
  lienzo.height = h;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = 'rgb(114, 114, 114)';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(foto, r.x, r.y, r.ancho, r.alto, 0, 0, r.ancho * escala, r.alto * escala);
  const { data } = ctx.getImageData(0, 0, w, h);
  const n = w * h;
  const entrada = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    entrada[i] = data[i * 4] / 255;
    entrada[i + n] = data[i * 4 + 1] / 255;
    entrada[i + n * 2] = data[i * 4 + 2] / 255;
  }
  const salida = await s.run({ [s.inputNames[0]]: new Tensor('float32', entrada, [1, 3, h, w]) });
  const cajas = salida[s.outputNames[0]];
  const protos = salida[s.outputNames[1]];
  const p = cajas.data as Float32Array;
  const total = cajas.dims[2];
  const [, , mh, mw] = protos.dims;
  const proto = protos.data as Float32Array;

  // Las mejores cajas, sin repetir la misma uña.
  const candidatas: { i: number; c: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let i = 0; i < total; i++) {
    const c = p[4 * total + i];
    if (c < CONFIANZA) continue;
    const cx = p[i];
    const cy = p[total + i];
    const bw = p[2 * total + i] / 2;
    const bh = p[3 * total + i] / 2;
    candidatas.push({ i, c, x0: cx - bw, y0: cy - bh, x1: cx + bw, y1: cy + bh });
  }
  candidatas.sort((a, b) => b.c - a.c);
  const elegidas: typeof candidatas = [];
  for (const a of candidatas) {
    const repetida = elegidas.some((b) => {
      const iw = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const ih = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (iw <= 0 || ih <= 0) return false;
      const areaA = (a.x1 - a.x0) * (a.y1 - a.y0);
      const areaB = (b.x1 - b.x0) * (b.y1 - b.y0);
      return (iw * ih) / (areaA + areaB - iw * ih) > 0.5;
    });
    if (!repetida) elegidas.push(a);
  }

  const paso = w / mw;
  const cajasMascara = elegidas.map((a) => ({
    x0: a.x0 / paso,
    y0: a.y0 / paso,
    x1: a.x1 / paso,
    y1: a.y1 / paso,
  }));
  const mascaras = elegidas.map((a) => {
    const datos = new Float32Array(mw * mh);
    for (let k = 0; k < CANALES - 5; k++) {
      const peso = p[(5 + k) * total + a.i];
      const base = k * mw * mh;
      for (let j = 0; j < datos.length; j++) datos[j] += peso * proto[base + j];
    }
    return { datos, ancho: mw, alto: mh };
  });
  separar(mascaras, cajasMascara);

  // De la cuadrícula de la máscara a la foto.
  const k = paso / escala;
  return elegidas.flatMap((a, i) => {
    const una = medirUna(mascaras[i], cajasMascara[i], a.c);
    if (!una) return [];
    return [
      {
        ...una,
        x: r.x + una.x * k,
        y: r.y + una.y * k,
        ancho: una.ancho * k,
        largo: una.largo * k,
      },
    ];
  });
}
