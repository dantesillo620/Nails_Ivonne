import type { Contorno } from '../contorno';

/**
 * De la uña recortada de la foto a una uña 3D: se separa el color del esmalte de la luz que
 * traía la foto y se adivina qué tiene volumen o es de metal. Sin navegador: se puede probar.
 */
export interface Pixeles {
  /** RGBA; la punta arriba y la cutícula abajo. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Esmalte {
  /** Color del esmalte, sin el reflejo ni la sombra de la foto. Cubre ancho × largo. */
  color: Pixeles;
  /** Mapa de normales: pinceladas, piedras y destellos. */
  relieve: Pixeles;
  /** Aspereza (verde) y metal (azul), como los lee Three.js. */
  superficie: Pixeles;
  /** Qué tanto sobresale cada punto (0 a 1): piedras y figuras en 3D. */
  volumen: Float32Array;
  /** Piedras y dorado (0 a 1), sin difuminar. */
  piedra: Float32Array;
  oro: Float32Array;
}

/** Aspereza del esmalte con brillo, sin nada encima. */
const ASPEREZA = 0.3;

/**
 * `uña` es el recorte con la forma final; afuera del contorno no importa lo que traiga.
 * `pxPorMm` es su tamaño.
 */
export function analizar(una: Pixeles, c: Contorno, pxPorMm: number): Esmalte {
  const { width: w, height: h } = una;
  const n = w * h;
  const data = new Uint8ClampedArray(una.data);
  const dentro = rellenarOrillas(data, w, h, c, pxPorMm);
  quitarReflejos(data, w, h, dentro, pxPorMm);
  emparejarLuz(data, w, h, dentro);

  const luz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    luz[i] = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  const fina = difuminar(luz, w, h, pxPorMm * 0.16);
  const media = difuminar(luz, w, h, pxPorMm * 1.1);

  // Las piedras y los destellos cambian de luz en cada punto; un lunar pintado, solo en su orilla.
  const chispa = new Float32Array(n);
  const contraste = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    chispa[i] = Math.abs(luz[i] - fina[i]) > 0.03 ? 1 : 0;
    contraste[i] = Math.abs(luz[i] - media[i]);
  }
  const densidad = difuminar(chispa, w, h, pxPorMm * 0.55);
  const fuerza = difuminar(contraste, w, h, pxPorMm * 0.6);

  // El oro de verdad tiene cerca un amarillo claro y vivo; un esmalte olivo o mostaza, no.
  const vivo = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    vivo[i] = r > 190 ? dorado(r, g, b) : 0;
  }
  const cercaDeOro = difuminar(vivo, w, h, pxPorMm * 0.8);

  const volumen = new Float32Array(n);
  const piedras = new Float32Array(n);
  const oros = new Float32Array(n);
  const superficie = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const piedra = paso(0.34, 0.6, densidad[i]) * paso(0.07, 0.14, fuerza[i]);
    const oro =
      dorado(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) *
      paso(0.05, 0.11, fuerza[i]) *
      paso(0.02, 0.07, cercaDeOro[i]);
    volumen[i] = dentro[i] ? Math.max(piedra, oro * 0.5) : 0;
    piedras[i] = dentro[i] ? piedra : 0;
    oros[i] = dentro[i] ? oro : 0;
    // La foto ya trae los destellos de las piedras: solo el oro se vuelve metal de verdad.
    const metal = Math.max(oro * 0.7, piedra * 0.15);
    superficie[i * 4 + 1] = (ASPEREZA - 0.14 * Math.max(piedra, oro)) * 255;
    superficie[i * 4 + 2] = metal * 255;
    superficie[i * 4 + 3] = 255;
  }

  return {
    color: { data, width: w, height: h },
    relieve: { data: normales(luz, volumen, w, h, pxPorMm), width: w, height: h },
    superficie: { data: superficie, width: w, height: h },
    volumen: difuminar(volumen, w, h, pxPorMm * 0.22),
    piedra: piedras,
    oro: oros,
  };
}

const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const paso = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** 0 a 1: qué tanto parece oro (amarillo anaranjado y con color, no nude). */
function dorado(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 50 || r < g || g < b) return 0;
  const tono = (60 * (g - b)) / Math.max(1, max - min);
  return paso(26, 33, tono) * (1 - paso(46, 51, tono)) * paso(0.3, 0.45, (max - min) / max);
}

/**
 * La malla llega justo hasta el contorno: el color de la orilla se alarga hacia afuera para
 * que no se asome un filo transparente. Devuelve qué puntos son uña.
 */
function rellenarOrillas(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  c: Contorno,
  pxPorMm: number,
): Uint8Array {
  const dentro = new Uint8Array(w * h);
  const filas: number[] = [];
  for (let y = 0; y < h; y++) {
    const medio = c.medioAncho((h - y - 0.5) / pxPorMm) * pxPorMm - 1.5;
    if (medio < 2) continue;
    let x0 = Math.max(0, Math.ceil(w / 2 - medio));
    let x1 = Math.min(w - 1, Math.floor(w / 2 + medio));
    // El recorte puede quedar a medio pintar en su filo: ahí no hay color que copiar.
    while (x0 < x1 && data[(y * w + x0) * 4 + 3] < 250) x0++;
    while (x1 > x0 && data[(y * w + x1) * 4 + 3] < 250) x1--;
    if (x1 - x0 < 2) continue;
    filas.push(y);
    dentro.fill(1, y * w + x0, y * w + x1 + 1);
    for (let x = 0; x < w; x++) {
      if (x >= x0 && x <= x1) continue;
      const de = (y * w + (x < x0 ? x0 : x1)) * 4;
      data.copyWithin((y * w + x) * 4, de, de + 4);
    }
  }
  const primera = filas[0];
  const ultima = filas[filas.length - 1];
  for (let y = 0; y < h; y++) {
    if (primera === undefined || (y >= primera && y <= ultima)) continue;
    const de = (y < primera ? primera : ultima) * w * 4;
    data.copyWithin(y * w * 4, de, de + w * 4);
  }
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return dentro;
}

/**
 * Reflejo de la lámpara o la ventana: una mancha casi blanca, alargada a lo largo de la uña y
 * que no toca sus orillas. Las figuras blancas (flores, estrellas, francés) no son así.
 */
function quitarReflejos(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  dentro: Uint8Array,
  pxPorMm: number,
): void {
  const n = w * h;
  const minimo = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    minimo[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) / 255;
  }
  const comun = mediana(minimo.filter((_, i) => dentro[i] === 1));
  const umbral = comun + Math.max(0.14, (1 - comun) * 0.3);
  const area = dentro.reduce((s, v) => s + v, 0);
  const visto = new Uint8Array(n);
  const manchas: number[][] = [];
  let grandes = 0;
  for (let i = 0; i < n; i++) {
    if (visto[i] || !dentro[i] || minimo[i] < umbral) continue;
    const mancha = [i];
    visto[i] = 1;
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    let y1 = 0;
    let toca = false;
    for (const k of mancha) {
      const x = k % w;
      const y = (k - x) / w;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const v of [k - 1, k + 1, k - w, k + w]) {
        if (v < 0 || v >= n || !dentro[v]) {
          toca = true;
          continue;
        }
        if (visto[v] || minimo[v] < umbral) continue;
        visto[v] = 1;
        mancha.push(v);
      }
    }
    if (mancha.length < area * 0.004) continue;
    grandes++;
    const ancho = x1 - x0 + 1;
    const alto = y1 - y0 + 1;
    const alargada = alto > ancho * 1.7 && ancho < w * 0.42 && mancha.length < area * 0.2;
    if (!toca && alargada) manchas.push(mancha);
  }
  // Muchas manchas claras son un dibujo, no un reflejo.
  if (manchas.length === 0 || grandes > 3) return;

  const falta = new Uint8Array(n);
  const orilla = Math.max(2, Math.round(pxPorMm * 0.35));
  for (const mancha of manchas) {
    for (const k of mancha) {
      const x = k % w;
      const y = (k - x) / w;
      for (let j = Math.max(0, y - orilla); j <= Math.min(h - 1, y + orilla); j++) {
        falta.fill(1, j * w + Math.max(0, x - orilla), j * w + Math.min(w - 1, x + orilla) + 1);
      }
    }
  }
  taparHuecos(data, w, h, falta);
}

/** Rellena los puntos que faltan con una transición entre los colores de alrededor. */
function taparHuecos(data: Uint8ClampedArray, w: number, h: number, falta: Uint8Array): void {
  for (let canal = 0; canal < 3; canal++) {
    const suma = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      // De lado a lado: la uña es más pareja a lo ancho que a lo largo del reflejo.
      for (let x = 0; x < w; x++) {
        if (!falta[y * w + x]) continue;
        let fin = x;
        while (fin < w && falta[y * w + fin]) fin++;
        const a = x > 0 ? data[(y * w + x - 1) * 4 + canal] : data[(y * w + fin) * 4 + canal];
        const b = fin < w ? data[(y * w + fin) * 4 + canal] : a;
        for (let k = x; k < fin; k++) suma[y * w + k] = a + ((b - a) * (k - x + 1)) / (fin - x + 1);
        x = fin;
      }
    }
    for (let i = 0; i < w * h; i++) if (!falta[i]) suma[i] = data[i * 4 + canal];
    const suave = difuminar(suma, w, h, 4);
    for (let i = 0; i < w * h; i++) if (falta[i]) data[i * 4 + canal] = suave[i];
  }
}

/**
 * La curva de la uña la oscurece hacia los lados y a lo mejor la foto es oscura. En 3D esa
 * sombra ya sale sola: aquí se quita casi toda para que no se cuente dos veces.
 */
function emparejarLuz(data: Uint8ClampedArray, w: number, h: number, dentro: Uint8Array): void {
  // log(luz) = a + b·x²: solo lo simétrico; un diseño cargado a un lado no se toca.
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let t0 = 0;
  let t1 = 0;
  const luces: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!dentro[i]) continue;
    const x2 = (((i % w) + 0.5) / w - 0.5) ** 2 * 4;
    const l = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const g = Math.log(l + 0.02);
    luces.push(l);
    s0++;
    s1 += x2;
    s2 += x2 * x2;
    t0 += g;
    t1 += g * x2;
  }
  if (s0 < 50) return;
  const b = (s0 * t1 - s1 * t0) / Math.max(1e-6, s0 * s2 - s1 * s1);
  const quita = Math.min(0, Math.max(-0.9, b)) * 0.45;
  const claras = luces.sort((p, q) => p - q)[Math.floor(luces.length * 0.95)];
  const sube = Math.min(1.12, Math.max(1, 0.8 / Math.max(0.05, claras)));
  for (let i = 0; i < w * h; i++) {
    const x2 = (((i % w) + 0.5) / w - 0.5) ** 2 * 4;
    const k = sube * Math.exp(-quita * x2);
    for (let c = 0; c < 3; c++) data[i * 4 + c] *= k;
  }
}

/** Normales a partir de la luz (detalle fino) y del volumen de las piedras. */
function normales(
  luz: Float32Array,
  volumen: Float32Array,
  w: number,
  h: number,
  pxPorMm: number,
): Uint8ClampedArray {
  const detalle = difuminar(luz, w, h, pxPorMm * 0.07);
  const salida = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const izq = y * w + Math.max(0, x - 1);
      const der = y * w + Math.min(w - 1, x + 1);
      const arr = Math.max(0, y - 1) * w + x;
      const aba = Math.min(h - 1, y + 1) * w + x;
      // Lo pintado casi no tiene relieve; una piedra, mucho.
      const k = 0.5 + volumen[i] * 5;
      const nx = (detalle[izq] - detalle[der]) * k;
      const ny = (detalle[aba] - detalle[arr]) * k;
      const largo = Math.hypot(nx, ny, 1);
      salida[i * 4] = (nx / largo / 2 + 0.5) * 255;
      salida[i * 4 + 1] = (ny / largo / 2 + 0.5) * 255;
      salida[i * 4 + 2] = (1 / largo / 2 + 0.5) * 255;
      salida[i * 4 + 3] = 255;
    }
  }
  return salida;
}

/** Desenfoque casi gaussiano: dos pasadas de caja en cada dirección. */
export function difuminar(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.round(sigma * 1.2));
  let b: Float32Array = a;
  for (let p = 0; p < 2; p++) {
    b = caja(b, w, h, r, 1, w);
    b = caja(b, h, w, r, w, 1);
  }
  return b;
}

/** Promedio móvil de `largo` puntos separados por `salto`, en cada una de las `lineas`. */
function caja(
  a: Float32Array,
  largo: number,
  lineas: number,
  r: number,
  salto: number,
  entre: number,
): Float32Array {
  const b = new Float32Array(a.length);
  for (let l = 0; l < lineas; l++) {
    const base = l * entre;
    const en = (i: number) => a[base + Math.min(largo - 1, Math.max(0, i)) * salto];
    let suma = 0;
    for (let i = -r; i <= r; i++) suma += en(i);
    for (let i = 0; i < largo; i++) {
      b[base + i * salto] = suma / (2 * r + 1);
      suma += en(i + r + 1) - en(i - r);
    }
  }
  return b;
}

const mediana = (a: Float32Array) => a.sort()[Math.floor(a.length / 2)] ?? 0;
