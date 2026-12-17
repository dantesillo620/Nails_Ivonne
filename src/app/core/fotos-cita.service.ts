import { Injectable, signal } from '@angular/core';
import { leerFoto } from '../pages/probador/foto';

/** Igual que MAX_REFERENCIAS en la API. */
export const MAX_FOTOS_CITA = 3;

const CLAVE = 'nails-ivonne:fotos-cita';
const LADO = 1280;
/** Con tres fotos así, la solicitud queda por debajo de los 4.5 MB que acepta Vercel. */
const MAX_TEXTO = 1_150_000;

/**
 * Fotos del diseño que la clienta ya trae pensado. Viven en el teléfono (como data URL)
 * hasta que aparta la cita: se mandan junto con la solicitud, nunca antes.
 */
@Injectable({ providedIn: 'root' })
export class FotosCitaService {
  readonly fotos = signal<readonly string[]>([]);
  private leidas = false;

  /** Recupera las fotos si se recargó la página. Solo en el navegador. */
  recuperar(): void {
    if (this.leidas) return;
    this.leidas = true;
    try {
      const guardadas: unknown = JSON.parse(sessionStorage.getItem(CLAVE) ?? '[]');
      if (!Array.isArray(guardadas)) return;
      this.fotos.set(
        guardadas
          .filter((f): f is string => typeof f === 'string' && f.startsWith('data:image/'))
          .slice(0, MAX_FOTOS_CITA),
      );
    } catch {
      /* sin almacenamiento */
    }
  }

  /** @throws si el archivo no es una foto que el navegador pueda leer. */
  async agregar(archivo: Blob): Promise<void> {
    const { lienzo } = await leerFoto(archivo, LADO);
    this.agregarLienzo(lienzo);
  }

  /** Agrega una foto ya leída; si ya estaba, no se repite. */
  agregarLienzo(lienzo: HTMLCanvasElement): void {
    this.recuperar();
    const foto = comprimir(lienzo);
    if (this.fotos().includes(foto) || this.fotos().length >= MAX_FOTOS_CITA) return;
    this.guardar([...this.fotos(), foto]);
  }

  quitar(indice: number): void {
    this.guardar(this.fotos().filter((_, i) => i !== indice));
  }

  vaciar(): void {
    this.guardar([]);
  }

  private guardar(fotos: readonly string[]): void {
    this.fotos.set(fotos);
    try {
      if (fotos.length) sessionStorage.setItem(CLAVE, JSON.stringify(fotos));
      else sessionStorage.removeItem(CLAVE);
    } catch {
      /* sin espacio: se conservan mientras no se recargue la página */
    }
  }
}

function comprimir(original: HTMLCanvasElement): string {
  let lado = LADO;
  let calidad = 0.82;
  for (;;) {
    const escala = Math.min(1, lado / Math.max(original.width, original.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(original.width * escala);
    lienzo.height = Math.round(original.height * escala);
    const ctx = lienzo.getContext('2d')!;
    // Un PNG con fondo transparente se pone sobre blanco (JPEG lo dejaría negro).
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(original, 0, 0, lienzo.width, lienzo.height);
    const texto = lienzo.toDataURL('image/jpeg', calidad);
    if (texto.length <= MAX_TEXTO || lado < 500) return texto;
    lado *= 0.8;
    calidad = Math.max(0.6, calidad - 0.08);
  }
}
