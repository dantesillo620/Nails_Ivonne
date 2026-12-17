import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { del, put } from '@vercel/blob';

/**
 * Convierte la foto que sube Ivonne en los archivos que usa el sitio, igual que
 * scripts/fotos.sh:
 *
 * - trabajos/web/<nombre>-<ancho>.webp en 480, 960 y 1440 px (sin ampliar; si la foto es más
 *   chica que 1440 también se guarda en su ancho original), calidad 78.
 * - trabajos/og/<nombre>.jpg de hasta 800 px para la vista previa de WhatsApp.
 *
 * Al recodificar se pierden los metadatos (EXIF, ubicación del celular). La orientación
 * del EXIF se aplica antes, para que la foto no salga de lado.
 */
export const ANCHOS = [480, 960, 1440];
export const ANCHO_MINIMO = 400;
/** 40 MP: más que cualquier celular actual. */
export const MAX_PIXELES = 40_000_000;
/** Vercel no acepta peticiones de más de 4.5 MB; el panel ya reduce la foto antes de subirla. */
export const MAX_BYTES = 4_400_000;
const ANCHO_COMPARTIR = 800;
const CALIDAD = 78;

export class FotoInvalida extends Error {}

/** Dónde se guardan las fotos: Vercel Blob en producción, una carpeta local con `npm run api`. */
export interface Almacen {
  /** Guarda el archivo y devuelve su URL pública. */
  guardar(ruta: string, datos: Buffer, tipo: string): Promise<string>;
  borrar(urls: string[]): Promise<void>;
  /** Si la imagen es de este almacén (las del repositorio, en /images, no se tocan). */
  esPropia(url: string): boolean;
}

export const almacenBlob: Almacen = {
  async guardar(ruta, datos, tipo) {
    const r = await put(ruta, datos, {
      access: 'public',
      contentType: tipo,
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    });
    return r.url;
  },
  async borrar(urls) {
    if (urls.length > 0) await del(urls);
  },
  esPropia: (url) => /^https:\/\/[^/]+\.blob\.vercel-storage\.com\/trabajos\/web\//.test(url),
};

let almacenActual: Almacen = almacenBlob;
export function almacen(): Almacen {
  return almacenActual;
}
export function usarAlmacen(a: Almacen): void {
  almacenActual = a;
}

export interface ImagenProcesada {
  imagen_base: string;
  imagen_ancho: number;
  imagen_alto: number;
  imagen_anchos: string;
}

/**
 * @param nombre Nombre base de los archivos ('ni-37-a1b2').
 * @throws FotoInvalida si la foto no sirve; el mensaje es para Ivonne.
 */
/**
 * Revisa rápido (sin descomprimirla) que la foto sirva, antes de darle un código al diseño.
 * @throws FotoInvalida con un mensaje para Ivonne.
 */
export async function revisarFoto(datos: Buffer): Promise<void> {
  if (datos.length > MAX_BYTES) throw new FotoInvalida('La foto pesa demasiado. Intenta con otra o recórtala.');

  let meta: sharp.Metadata;
  try {
    meta = await sharp(datos, { limitInputPixels: false }).metadata();
  } catch {
    throw new FotoInvalida('Ese archivo no es una foto JPG, PNG o WebP.');
  }
  if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '')) {
    throw new FotoInvalida('Ese archivo no es una foto JPG, PNG o WebP.');
  }
  if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_PIXELES) {
    throw new FotoInvalida('La foto es demasiado grande. Usa una de menos resolución.');
  }
  // Ancho ya enderezada según el EXIF (una foto vertical del celular suele venir "acostada").
  const ancho = meta.autoOrient?.width ?? meta.width ?? 0;
  if (ancho < ANCHO_MINIMO) {
    throw new FotoInvalida(
      `La foto es muy pequeña (${ancho} px de ancho). Usa una de al menos ${ANCHO_MINIMO} px.`,
    );
  }
}

/**
 * @param nombre Nombre base de los archivos ('ni-37-a1b2').
 * @throws FotoInvalida si la foto no sirve; el mensaje es para Ivonne.
 */
export async function procesarFoto(datos: Buffer, nombre: string, destino = almacen()): Promise<ImagenProcesada> {
  await revisarFoto(datos);

  // Se endereza según el EXIF y se descomprime una sola vez.
  let original: { data: Buffer; info: sharp.OutputInfo };
  try {
    original = await sharp(datos, { limitInputPixels: MAX_PIXELES })
      .rotate()
      .toColorspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new FotoInvalida('No se pudo leer la foto. Intenta con otra.');
  }
  const { width: ancho, height: alto } = original.info;

  const anchos = ANCHOS.filter((w) => w <= ancho);
  if (ancho < Math.max(...ANCHOS) && !anchos.includes(ancho)) anchos.push(ancho);
  anchos.sort((a, b) => a - b);

  const crudo = () =>
    sharp(original.data, { raw: { width: ancho, height: alto, channels: original.info.channels } });
  // Alto redondeado igual que imagenCompartir() (sitio y API), para que coincida con las meta tags.
  const altoPara = (w: number) => Math.round((alto * w) / ancho);

  const archivos: { ruta: string; datos: Buffer; tipo: string }[] = [];
  for (const w of anchos) {
    archivos.push({
      ruta: `trabajos/web/${nombre}-${w}.webp`,
      datos: await crudo().resize(w, altoPara(w), { fit: 'fill' }).webp({ quality: CALIDAD }).toBuffer(),
      tipo: 'image/webp',
    });
  }
  const wCompartir = Math.min(ANCHO_COMPARTIR, ancho);
  archivos.push({
    ruta: `trabajos/og/${nombre}.jpg`,
    // JPEG no tiene transparencia: un PNG con fondo transparente se pone sobre blanco.
    datos: await crudo()
      .resize(wCompartir, altoPara(wCompartir), { fit: 'fill' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: CALIDAD, mozjpeg: true })
      .toBuffer(),
    tipo: 'image/jpeg',
  });

  const urls: string[] = [];
  try {
    for (const a of archivos) urls.push(await destino.guardar(a.ruta, a.datos, a.tipo));
  } catch (e) {
    await destino.borrar(urls).catch(() => undefined);
    throw e;
  }

  return {
    // '…/trabajos/web/ni-37-a1b2-480.webp' -> '…/trabajos/web/ni-37-a1b2'
    imagen_base: urls[0]!.replace(/-\d+\.webp$/, ''),
    imagen_ancho: ancho,
    imagen_alto: alto,
    imagen_anchos: anchos.join(','),
  };
}

/** Foto del diseño que la clienta adjunta a su cita. */
export interface Referencia {
  url: string;
  ancho: number;
  alto: number;
}

/** Fotos que se pueden adjuntar a una cita. */
export const MAX_REFERENCIAS = 3;
const LADO_REFERENCIA = 1280;

/**
 * Guarda una foto de referencia (data URL en base64). Se vuelve a codificar: así se pierden
 * la ubicación y demás datos del teléfono, y solo se guarda algo que de verdad es una imagen.
 * El nombre es al azar porque la dirección es pública: solo la conoce quien abre el panel.
 * @throws FotoInvalida si no es una foto.
 */
export async function guardarReferencia(dataUrl: string, destino = almacen()): Promise<Referencia> {
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) throw new FotoInvalida('Ese archivo no es una foto JPG, PNG o WebP.');
  let foto: { data: Buffer; info: sharp.OutputInfo };
  try {
    foto = await sharp(Buffer.from(m[1]!, 'base64'), { limitInputPixels: MAX_PIXELES })
      .rotate()
      .resize(LADO_REFERENCIA, LADO_REFERENCIA, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: CALIDAD })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new FotoInvalida('No se pudo leer la foto. Intenta con otra.');
  }
  const url = await destino.guardar(`referencias/${randomUUID()}.webp`, foto.data, 'image/webp');
  return { url, ancho: foto.info.width, alto: foto.info.height };
}

/** Borra los archivos de una foto subida desde el panel. Las del repositorio no se tocan. */
export async function borrarFoto(t: { imagen_base: string; imagen_anchos: string }, destino = almacen()): Promise<number> {
  if (!destino.esPropia(t.imagen_base)) return 0;
  const urls = [
    ...t.imagen_anchos.split(',').map((w) => `${t.imagen_base}-${w}.webp`),
    t.imagen_base.replace(/\/web\/([^/]+)$/, '/og/$1') + '.jpg',
  ];
  await destino.borrar(urls);
  return urls.length;
}
