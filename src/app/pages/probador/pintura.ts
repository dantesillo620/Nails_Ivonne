import type { Contorno } from './contorno';
import type { Estilo } from './opciones';

/**
 * Pinta el diseño de un tip en un lienzo 2D que después se "pega" sobre la uña 3D.
 * El lienzo cubre el rectángulo ancho × largo del tip: la cutícula abajo y la punta arriba.
 * Lo que queda fuera del contorno no se ve, así que no hace falta recortarlo.
 */

export interface Pintura {
  estilo: Estilo;
  color: string;
  glitter: boolean;
  /** Para que las vetas y los destellos no cambien en cada redibujo. */
  semilla: number;
}

export interface Lienzos {
  color: HTMLCanvasElement;
  /** Mapa de relieve de los destellos (solo con glitter). */
  relieve: HTMLCanvasElement | null;
}

const ANCHO_LIENZO = 320;
/** Base translúcida del francés y del ombré. */
const BASE_NATURAL = '#f3d7ce';

function aleatorio(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mezclar(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `rgb(${c(r1, r2)}, ${c(g1, g2)}, ${c(b1, b2)})`;
}

/** Luminosidad relativa aproximada (0 = negro, 1 = blanco). */
export function luz(hex: string): number {
  const [r, g, b] = rgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function lienzo(ancho: number, alto: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = ancho;
  c.height = alto;
  return [c, c.getContext('2d')!];
}

export function pintar(contorno: Contorno, p: Pintura): Lienzos {
  const W = ANCHO_LIENZO;
  const H = Math.round((W * contorno.largo) / contorno.ancho);
  const [color, ctx] = lienzo(W, H);
  const azar = aleatorio(p.semilla);
  // Del espacio del tip (mm) al lienzo.
  const px = (x: number) => (x / contorno.ancho + 0.5) * W;
  const py = (y: number) => (1 - y / contorno.largo) * H;
  const mm = W / contorno.ancho;

  switch (p.estilo) {
    case 'liso':
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, W, H);
      break;

    case 'frances': {
      ctx.fillStyle = BASE_NATURAL;
      ctx.fillRect(0, 0, W, H);
      // Línea de sonrisa: más alta al centro y bajando hacia los lados.
      const { ancho, largo } = contorno;
      const centro = largo - (0.2 * ancho + 0.5 * Math.max(0, largo - ancho));
      const lados = 0.24 * ancho;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 0; i <= 40; i++) {
        const x = (i / 40 - 0.5) * ancho;
        const r = (2 * x) / ancho;
        ctx.lineTo(px(x), py(centro - lados * r * r));
      }
      ctx.lineTo(W, 0);
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      break;
    }

    case 'ombre': {
      const g = ctx.createLinearGradient(
        0,
        py(contorno.largo * 0.12),
        0,
        py(contorno.largo * 0.88),
      );
      g.addColorStop(0, BASE_NATURAL);
      g.addColorStop(1, p.color);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      break;
    }

    case 'marmol': {
      const claro = luz(p.color) > 0.72;
      ctx.fillStyle = '#f7f3ef';
      ctx.fillRect(0, 0, W, H);
      const veta = claro ? '#8f8789' : p.color;
      const vetas = 5;
      for (let k = 0; k < vetas + 1; k++) {
        const dorada = k === vetas;
        const x0 = azar() * W * 0.4 - W * 0.2;
        const y0 = H * (0.15 + azar() * 0.8);
        const x3 = W * (1 + azar() * 0.3);
        const y3 = y0 - H * (0.2 + azar() * 0.5);
        const c1 = [W * (0.2 + azar() * 0.3), y0 + (azar() - 0.5) * H * 0.4];
        const c2 = [W * (0.5 + azar() * 0.3), y3 + (azar() - 0.5) * H * 0.4];
        const trazo = (grosor: number, alfa: number) => {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], x3, y3);
          ctx.lineWidth = grosor;
          ctx.globalAlpha = alfa;
          ctx.stroke();
        };
        ctx.strokeStyle = dorada ? '#c9a55a' : veta;
        ctx.lineCap = 'round';
        if (dorada) {
          trazo(2.2, 0.95);
        } else {
          const ancho = 0.6 + azar() * 1.4;
          trazo(18 * ancho, 0.05);
          trazo(8 * ancho, 0.1);
          trazo(3 * ancho, 0.35);
          trazo(1.2 * ancho, 0.7);
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'puntos': {
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = luz(p.color) > 0.72 ? '#6b1f3a' : '#fbf7f2';
      const paso = contorno.ancho * 0.24 * mm;
      const radio = contorno.ancho * 0.055 * mm;
      let fila = 0;
      for (let y = H - paso * 0.8; y > -paso; y -= paso * 0.87, fila++) {
        for (let x = (fila % 2) * paso * 0.5 - paso * 0.25; x < W + paso; x += paso) {
          ctx.beginPath();
          ctx.arc(x, y, radio, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
  }

  if (!p.glitter) return { color, relieve: null };

  // Destellos: cada hojuela tiene su propio color y su propia inclinación en el relieve,
  // así brillan distinto según el ángulo.
  const [relieve, rtx] = lienzo(W, H);
  rtx.fillStyle = 'rgb(128, 128, 255)';
  rtx.fillRect(0, 0, W, H);
  const hojuelas = Math.round((W * H) / 26);
  for (let n = 0; n < hojuelas; n++) {
    const x = azar() * W;
    const y = azar() * H;
    const lado = 1.4 + azar() * 2.6;
    const giro = azar() * Math.PI;
    const tono = azar();
    ctx.fillStyle =
      tono < 0.18
        ? '#f3e2b3'
        : tono < 0.55
          ? mezclar(p.color, '#ffffff', 0.35 + azar() * 0.5)
          : mezclar(p.color, '#000000', azar() * 0.25);
    const nx = (azar() - 0.5) * 1.5;
    const ny = (azar() - 0.5) * 1.5;
    const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
    const largo = Math.hypot(nx, ny, nz);
    rtx.fillStyle = `rgb(${Math.round(((nx / largo) * 0.5 + 0.5) * 255)}, ${Math.round(((ny / largo) * 0.5 + 0.5) * 255)}, ${Math.round(((nz / largo) * 0.5 + 0.5) * 255)})`;
    for (const c of [ctx, rtx]) {
      c.save();
      c.translate(x, y);
      c.rotate(giro);
      c.fillRect(-lado / 2, -lado / 2, lado, lado);
      c.restore();
    }
  }
  return { color, relieve };
}
