/** Lado mayor de la foto con la que se trabaja (suficiente para verse bien y compartir). */
const LADO_MAXIMO = 1600;

export interface Foto {
  lienzo: HTMLCanvasElement;
  ancho: number;
  alto: number;
}

/** Lee la foto (respetando la orientación del teléfono) y la reduce si es muy grande. */
export async function leerFoto(archivo: Blob, ladoMaximo = LADO_MAXIMO): Promise<Foto> {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, ladoMaximo / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.max(1, Math.round(bitmap.width * escala));
  const alto = Math.max(1, Math.round(bitmap.height * escala));
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext('2d')!.drawImage(bitmap, 0, 0, ancho, alto);
  bitmap.close();
  return { lienzo, ancho, alto };
}
