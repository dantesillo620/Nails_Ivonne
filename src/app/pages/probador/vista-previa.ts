import { contorno, MEDIDAS } from './contorno';
import {
  DEDOS,
  esMetalico,
  planDe,
  type Dedo,
  type Diseno,
  type EstiloAcento,
  type Forma,
  type PlanUna,
} from './opciones';
import { pintar } from './pintura';

/**
 * Vistas previas en 2D del diseño (sin Three.js): los botones del probador, la sección
 * de la página de inicio y la tarjeta de la agenda. Usan la misma pintura que el 3D.
 * Todo lo que pinta necesita el navegador (canvas); `silueta()` no.
 */

/** Silueta de cada forma (para los botones), en una caja de 24 × 44 con la cutícula en y = 42. */
export function silueta(forma: Forma): string {
  const c = contorno(forma, 'medio', 'medio');
  const escala = 40 / c.largo;
  const pasos = 48;
  const lado: string[] = [];
  for (let i = 0; i <= pasos; i++) {
    const y = (i / pasos) * c.largo;
    lado.push(`${(12 + c.medioAncho(y) * escala).toFixed(2)},${(42 - y * escala).toFixed(2)}`);
  }
  const otro = lado.map((p) => {
    const [x, y] = p.split(',').map(Number);
    return `${(24 - x).toFixed(2)},${y.toFixed(2)}`;
  });
  return `M${lado.join('L')}L${otro.reverse().join('L')}Z`;
}

/** Muestra pequeña de un estilo con los colores elegidos (para los botones de estilo). */
export function muestra(
  estilo: EstiloAcento,
  color: string,
  color2: string,
  forma: Path2D,
): string {
  const c = contorno('redonda', 'medio', 'medio');
  const especial: Partial<Record<EstiloAcento, [string, boolean]>> = {
    secundario: [color2, false],
    glitter: ['#c9a55a', true],
    cromo: ['#d9d9df', false],
  };
  const [base, glitter] = especial[estilo] ?? [color, false];
  const lienzos = pintar(c, {
    estilo:
      estilo in especial
        ? 'liso'
        : (estilo as Exclude<EstiloAcento, 'secundario' | 'glitter' | 'cromo'>),
    color: base,
    color2,
    metalico: esMetalico(color2),
    glitter,
    semilla: 7,
  });
  const lienzo = document.createElement('canvas');
  lienzo.width = 48;
  lienzo.height = 88;
  const ctx = lienzo.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.clip(forma);
  // Mismo encuadre que `silueta()`: 40 de alto, cutícula en y = 42.
  const escala = 40 / c.largo;
  ctx.drawImage(lienzos.color, 12 - (c.ancho / 2) * escala, 2, c.ancho * escala, 40);
  if (estilo === 'cromo') {
    const brillo = ctx.createLinearGradient(0, 0, 24, 44);
    brillo.addColorStop(0.3, 'rgb(255 255 255 / 0)');
    brillo.addColorStop(0.45, 'rgb(255 255 255 / 0.7)');
    brillo.addColorStop(0.6, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = brillo;
    ctx.fillRect(0, 0, 24, 44);
  }
  return lienzo.toDataURL();
}

/** Contorno de la uña como trazo de canvas, con la cutícula en (0, 0) y la punta hacia -y. */
function trazo(c: ReturnType<typeof contorno>, mm: number): Path2D {
  const p = new Path2D();
  const pasos = 60;
  for (let i = 0; i <= pasos; i++) {
    const y = (i / pasos) * c.largo;
    p.lineTo(c.medioAncho(y) * mm, -y * mm);
  }
  for (let i = pasos; i >= 0; i--) {
    const y = (i / pasos) * c.largo;
    p.lineTo(-c.medioAncho(y) * mm, -y * mm);
  }
  p.closePath();
  return p;
}

/** Piedras en 2D: un punto de luz por piedra, con el mismo acomodo que en el 3D. */
function piedras(
  ctx: CanvasRenderingContext2D,
  plan: PlanUna,
  c: ReturnType<typeof contorno>,
  mm: number,
): void {
  if (plan.pedreria === 'ninguna') return;
  const a = c.ancho;
  const L = c.largo;
  const sitios: [number, number, number][] =
    plan.pedreria === 'mono'
      ? [[0, 0.32 * a, 0.2 * a]]
      : plan.arreglo === 'linea'
        ? [0, 1, 2, 3, 4].map((i) => [0, 0.25 * a + i * 0.12 * L, (0.085 - i * 0.009) * a])
        : plan.arreglo === 'punta'
          ? [-2, -1, 0, 1, 2].map((k) => [
              k * 0.15 * a,
              L - 0.3 * a - Math.abs(k) * 0.05 * a,
              0.06 * a,
            ])
          : plan.arreglo === 'esparcida'
            ? [
                [-0.2, 0.3],
                [0.15, 0.42],
                [-0.08, 0.6],
                [0.2, 0.72],
                [-0.18, 0.84],
              ].map(([x, y]) => [x * a, y * L, 0.05 * a])
            : [
                [0, 0.3 * a, 0.085 * a],
                [-0.15 * a, 0.36 * a, 0.065 * a],
                [0.15 * a, 0.36 * a, 0.065 * a],
              ];
  const colores: Record<string, string[]> = {
    cristales: ['#ffffff'],
    perlas: ['#f6f0e6'],
    gemas: ['#1f9d63', '#7b4bc4', '#e2559a', '#2f7bd8', '#f0b429'],
    oro: ['#d8b46a'],
    mono: ['#d8b46a'],
  };
  const lista = colores[plan.pedreria] ?? ['#fff'];
  sitios.forEach(([x, y, r], i) => {
    const g = ctx.createRadialGradient(
      (x - r * 0.3) * mm,
      (-y - r * 0.3) * mm,
      0,
      x * mm,
      -y * mm,
      r * mm,
    );
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, lista[i % lista.length]);
    g.addColorStop(1, 'rgb(0 0 0 / 0.35)');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (plan.pedreria === 'mono') {
      // Dos lazos y el nudo.
      ctx.ellipse(-r * 0.5 * mm, -y * mm, r * 0.55 * mm, r * 0.32 * mm, 0.35, 0, Math.PI * 2);
      ctx.ellipse(r * 0.5 * mm, -y * mm, r * 0.55 * mm, r * 0.32 * mm, -0.35, 0, Math.PI * 2);
    } else {
      ctx.arc(x * mm, -y * mm, r * mm, 0, Math.PI * 2);
    }
    ctx.fill();
  });
}

/**
 * Dibuja una uña del diseño con la cutícula en el origen actual del contexto
 * (la punta hacia arriba), con brillo de gel y sus piedras.
 */
export function dibujarUna(
  ctx: CanvasRenderingContext2D,
  diseno: Diseno,
  dedo: Dedo,
  pxPorMm: number,
  semilla = 7,
): void {
  const c = contorno(diseno.forma, diseno.largo, dedo);
  const plan = planDe(diseno, dedo);
  const lienzos = pintar(c, {
    estilo: plan.estilo,
    color: plan.color,
    color2: plan.color2,
    metalico: plan.metalico,
    glitter: plan.acabado === 'glitter',
    semilla,
  });
  const forma = trazo(c, pxPorMm);
  ctx.save();
  ctx.save();
  ctx.shadowColor = 'rgb(94 44 62 / 0.3)';
  ctx.shadowBlur = pxPorMm * 1.6;
  ctx.shadowOffsetY = pxPorMm * 0.6;
  ctx.fillStyle = plan.color;
  ctx.fill(forma);
  ctx.restore();
  ctx.clip(forma);
  const w = c.ancho * pxPorMm;
  const h = c.largo * pxPorMm;
  ctx.drawImage(lienzos.color, -w / 2, -h, w, h);

  // Volumen: más oscuro en los bordes y un reflejo a lo largo, como el gel.
  const lados = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  lados.addColorStop(0, 'rgb(40 10 20 / 0.28)');
  lados.addColorStop(0.22, 'rgb(40 10 20 / 0)');
  lados.addColorStop(0.78, 'rgb(40 10 20 / 0)');
  lados.addColorStop(1, 'rgb(40 10 20 / 0.32)');
  ctx.fillStyle = lados;
  ctx.fillRect(-w / 2, -h, w, h);
  if (plan.acabado !== 'mate') {
    const fuerza = plan.acabado === 'cromado' ? 0.85 : 0.6;
    const reflejo = ctx.createLinearGradient(-w * 0.32, 0, -w * 0.08, 0);
    reflejo.addColorStop(0, 'rgb(255 255 255 / 0)');
    reflejo.addColorStop(0.5, `rgb(255 255 255 / ${fuerza})`);
    reflejo.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = reflejo;
    ctx.fillRect(-w / 2, -h * 0.92, w, h * 0.78);
  }
  piedras(ctx, plan, c, pxPorMm);
  ctx.restore();
}

/**
 * Las cinco uñas en abanico, del pulgar al meñique, en un lienzo transparente: tan
 * grandes como quepan y centradas. Devuelve el lienzo para mostrarlo o hacerlo imagen.
 */
export function abanico(diseno: Diseno, ancho: number, alto: number): HTMLCanvasElement {
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d')!;
  // Cinco lugares parejos en un arco suave; el pulgar un poco más abajo y girado. En mm.
  const paso = MEDIDAS.pulgar.ancho / 0.86;
  const lugares = DEDOS.map(({ valor }, i) => {
    const k = i - 2;
    return {
      dedo: valor,
      x: k * paso,
      y: (k / 2) ** 2 * paso * 0.26 + (i === 0 ? paso * 0.13 : 0),
      giro: k * 0.13,
    };
  });

  // Lo que ocupan ya giradas, con aire para la sombra: así ninguna sale cortada.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const { dedo, x, y, giro } of lugares) {
    const c = contorno(diseno.forma, diseno.largo, dedo);
    for (const px of [-c.ancho / 2, c.ancho / 2]) {
      for (const py of [0, -c.largo]) {
        xs.push(x + px * Math.cos(giro) - py * Math.sin(giro));
        ys.push(y + px * Math.sin(giro) + py * Math.cos(giro));
      }
    }
  }
  const aire = 2.4;
  const izquierda = Math.min(...xs) - aire;
  const derecha = Math.max(...xs) + aire;
  const arriba = Math.min(...ys) - aire;
  const abajo = Math.max(...ys) + aire;
  const pxPorMm = Math.min(ancho / (derecha - izquierda), alto / (abajo - arriba));

  lugares.forEach(({ dedo, x, y, giro }, i) => {
    ctx.save();
    ctx.translate(
      ancho / 2 + (x - (izquierda + derecha) / 2) * pxPorMm,
      alto / 2 + (y - (arriba + abajo) / 2) * pxPorMm,
    );
    ctx.rotate(giro);
    dibujarUna(ctx, diseno, dedo, pxPorMm, 1234 + i * 977);
    ctx.restore();
  });
  return lienzo;
}
