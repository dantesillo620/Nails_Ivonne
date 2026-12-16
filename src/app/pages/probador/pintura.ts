import type { Contorno } from './contorno';
import type { Estilo } from './opciones';

/**
 * Pinta el diseño de un tip en un lienzo 2D que después se "pega" sobre la uña 3D.
 * El lienzo cubre el rectángulo ancho × largo del tip: la cutícula abajo y la punta arriba.
 * Lo que queda fuera del contorno no se ve, así que no hace falta recortarlo.
 */

export interface Pintura {
  estilo: Estilo;
  /** Base. */
  color: string;
  /** Detalles: punta, línea, marco, vetas, lunares y dibujos. */
  color2: string;
  /** Los detalles son de metal (dorado o plata). */
  metalico: boolean;
  glitter: boolean;
  /** Para que las vetas y los destellos no cambien en cada redibujo. */
  semilla: number;
}

export interface Lienzos {
  color: HTMLCanvasElement;
  /** Mapa de relieve de los destellos (solo con glitter). */
  relieve: HTMLCanvasElement | null;
  /** Blanco donde hay detalles de metal, transparente lo demás (solo dorado o plata). */
  metal: HTMLCanvasElement | null;
}

const ANCHO_LIENZO = 320;
const ORO = '#c9a55a';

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

/** Estrella de cinco picos centrada en (x, y). */
function estrella(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, giro: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = giro - Math.PI / 2 + (i * Math.PI) / 5;
    const radio = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * radio, y + Math.sin(a) * radio);
  }
  ctx.closePath();
  ctx.fill();
}

function corazon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, giro: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(giro);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.95);
  ctx.bezierCurveTo(-r * 1.25, r * 0.1, -r * 0.85, -r * 1, 0, -r * 0.35);
  ctx.bezierCurveTo(r * 0.85, -r * 1, r * 1.25, r * 0.1, 0, r * 0.95);
  ctx.fill();
  ctx.restore();
}

function flor(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, giro: number) {
  for (let i = 0; i < 5; i++) {
    const a = giro + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.ellipse(
      x + Math.cos(a) * r * 0.52,
      y + Math.sin(a) * r * 0.52,
      r * 0.5,
      r * 0.34,
      a,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

export function pintar(contorno: Contorno, p: Pintura): Lienzos {
  const W = ANCHO_LIENZO;
  const H = Math.round((W * contorno.largo) / contorno.ancho);
  const [color, ctx] = lienzo(W, H);
  const azar = aleatorio(p.semilla);
  const { ancho, largo } = contorno;
  // Del espacio del tip (mm) al lienzo.
  const px = (x: number) => (x / ancho + 0.5) * W;
  const py = (y: number) => (1 - y / largo) * H;
  const mm = W / ancho;

  // Base
  ctx.fillStyle = p.color;
  ctx.fillRect(0, 0, W, H);
  if (p.estilo === 'liso') return conGlitter(color, null);

  // Si el detalle es del mismo color que la base no se vería: se usa un tono que contraste.
  const detalle =
    p.color2.toLowerCase() === p.color.toLowerCase()
      ? luz(p.color) > 0.6
        ? '#6b1f3a'
        : '#fbf7f2'
      : p.color2;

  // Los detalles se dibujan en el lienzo de color y, si son de metal, también en la máscara.
  const [metal, mtx] = p.metalico ? lienzo(W, H) : [null, null];
  const capas = mtx ? [ctx, mtx] : [ctx];
  const pintarDetalle = (dibujo: (c: CanvasRenderingContext2D) => void, alfa = 1) => {
    for (const c of capas) {
      c.save();
      c.fillStyle = c === ctx ? detalle : '#fff';
      c.strokeStyle = c === ctx ? detalle : '#fff';
      c.globalAlpha = c === ctx ? alfa : 1;
      dibujo(c);
      c.restore();
    }
  };

  // Línea de sonrisa del francés: más alta al centro y bajando hacia los lados.
  const sonrisa = (alto: number) => {
    const centro = largo - (alto * ancho + 0.5 * Math.max(0, largo - ancho));
    const lados = 0.24 * ancho;
    return (x: number) => {
      const r = (2 * x) / ancho;
      return centro - lados * r * r;
    };
  };

  switch (p.estilo) {
    case 'frances': {
      const curva = sonrisa(0.2);
      pintarDetalle((c) => {
        c.beginPath();
        c.moveTo(0, 0);
        for (let i = 0; i <= 40; i++) {
          const x = (i / 40 - 0.5) * ancho;
          c.lineTo(px(x), py(curva(x)));
        }
        c.lineTo(W, 0);
        c.closePath();
        c.fill();
      });
      break;
    }

    case 'linea': {
      const curva = sonrisa(0.16);
      pintarDetalle((c) => {
        c.beginPath();
        for (let i = 0; i <= 40; i++) {
          const x = (i / 40 - 0.5) * ancho;
          c.lineTo(px(x), py(curva(x)));
        }
        c.lineWidth = 0.55 * mm;
        c.lineCap = 'round';
        c.stroke();
      });
      break;
    }

    case 'ombre': {
      const g = ctx.createLinearGradient(0, py(largo * 0.15), 0, py(largo * 0.9));
      g.addColorStop(0, p.color);
      g.addColorStop(1, detalle);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (mtx) {
        const gm = mtx.createLinearGradient(0, py(largo * 0.15), 0, py(largo * 0.9));
        gm.addColorStop(0, 'rgba(255, 255, 255, 0)');
        gm.addColorStop(1, '#fff');
        mtx.fillStyle = gm;
        mtx.fillRect(0, 0, W, H);
      }
      break;
    }

    case 'marco': {
      // El borde sigue el contorno de la uña; lo de afuera no se ve.
      pintarDetalle((c) => {
        c.beginPath();
        const pasos = 60;
        for (let i = 0; i <= pasos; i++) {
          const y = (i / pasos) * largo;
          c.lineTo(px(-contorno.medioAncho(y)), py(y));
        }
        for (let i = pasos; i >= 0; i--) {
          const y = (i / pasos) * largo;
          c.lineTo(px(contorno.medioAncho(y)), py(y));
        }
        c.lineWidth = 1.3 * mm * 2;
        c.lineJoin = 'round';
        c.stroke();
      });
      break;
    }

    case 'marmol': {
      for (let k = 0; k < 6; k++) {
        const fina = k === 5;
        const x0 = azar() * W * 0.4 - W * 0.2;
        const y0 = H * (0.15 + azar() * 0.8);
        const x3 = W * (1 + azar() * 0.3);
        const y3 = y0 - H * (0.2 + azar() * 0.5);
        const c1 = [W * (0.2 + azar() * 0.3), y0 + (azar() - 0.5) * H * 0.4];
        const c2 = [W * (0.5 + azar() * 0.3), y3 + (azar() - 0.5) * H * 0.4];
        const grueso = 0.6 + azar() * 1.4;
        const trazo = (c: CanvasRenderingContext2D, grosor: number, alfa: number) => {
          c.beginPath();
          c.moveTo(x0, y0);
          c.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], x3, y3);
          c.lineWidth = grosor;
          c.globalAlpha = c === ctx ? alfa : 1;
          c.stroke();
        };
        if (fina) {
          // Una veta dorada fina, como en los mármoles del catálogo.
          ctx.save();
          ctx.strokeStyle = p.metalico ? detalle : ORO;
          trazo(ctx, 2.2, 0.95);
          ctx.restore();
          continue;
        }
        pintarDetalle((c) => {
          c.lineCap = 'round';
          if (c === ctx && !p.metalico) {
            trazo(c, 18 * grueso, 0.05);
            trazo(c, 8 * grueso, 0.1);
            trazo(c, 3 * grueso, 0.35);
          }
          trazo(c, 1.2 * grueso, 0.75);
        });
      }
      break;
    }

    case 'puntos': {
      const paso = ancho * 0.24 * mm;
      const radio = ancho * 0.055 * mm;
      pintarDetalle((c) => {
        let fila = 0;
        for (let y = H - paso * 0.8; y > -paso; y -= paso * 0.87, fila++) {
          for (let x = (fila % 2) * paso * 0.5 - paso * 0.25; x < W + paso; x += paso) {
            c.beginPath();
            c.arc(x, y, radio, 0, Math.PI * 2);
            c.fill();
          }
        }
      });
      break;
    }

    case 'rayas': {
      pintarDetalle((c) => {
        c.lineWidth = 0.9 * mm;
        const paso = 3.2 * mm;
        c.beginPath();
        for (let x = -H; x < W + H; x += paso) {
          c.moveTo(x, H);
          c.lineTo(x + H * 0.7, 0);
        }
        c.stroke();
      });
      break;
    }

    case 'estrellas':
    case 'corazones':
    case 'flores': {
      // Un dibujo grande a media uña y dos pequeños, como en los diseños del catálogo.
      const figura = { estrellas: estrella, corazones: corazon, flores: flor }[p.estilo];
      const lugares: [number, number, number][] = [
        [0.08 * ancho, 0.5 * largo, 0.24 * ancho],
        [-0.2 * ancho, 0.78 * largo, 0.12 * ancho],
        [0.22 * ancho, 0.24 * largo, 0.1 * ancho],
      ];
      for (const [x, y, r] of lugares) {
        const giro = (azar() - 0.5) * 0.6;
        pintarDetalle((c) => figura(c, px(x), py(y), r * mm, giro));
        if (p.estilo === 'flores') {
          // Centro dorado (o blanco si la flor ya es dorada).
          ctx.fillStyle = p.metalico ? '#fbf7f2' : ORO;
          ctx.beginPath();
          ctx.arc(px(x), py(y), r * mm * 0.24, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
  }

  return conGlitter(color, metal);

  function conGlitter(color: HTMLCanvasElement, metal: HTMLCanvasElement | null): Lienzos {
    if (!p.glitter) return { color, relieve: null, metal };
    return { color, relieve: destellos(color, p.color, azar), metal };
  }
}

/**
 * Destellos: cada hojuela tiene su propio color y su propia inclinación en el relieve,
 * así brillan distinto según el ángulo.
 */
function destellos(color: HTMLCanvasElement, tono: string, azar: () => number): HTMLCanvasElement {
  const W = color.width;
  const H = color.height;
  const ctx = color.getContext('2d')!;
  const [relieve, rtx] = lienzo(W, H);
  rtx.fillStyle = 'rgb(128, 128, 255)';
  rtx.fillRect(0, 0, W, H);
  const hojuelas = Math.round((W * H) / 26);
  for (let n = 0; n < hojuelas; n++) {
    const x = azar() * W;
    const y = azar() * H;
    const lado = 1.4 + azar() * 2.6;
    const giro = azar() * Math.PI;
    const t = azar();
    ctx.fillStyle =
      t < 0.18
        ? '#f3e2b3'
        : t < 0.55
          ? mezclar(tono, '#ffffff', 0.35 + azar() * 0.5)
          : mezclar(tono, '#000000', azar() * 0.25);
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
  return relieve;
}
