import { Injectable, signal } from '@angular/core';

/** Abre y cierra el chat para agendar (layout/chat-cita) desde cualquier parte del sitio. */
@Injectable({ providedIn: 'root' })
export class ChatService {
  readonly abierto = signal(false);
  /** Ya se abrió alguna vez: desde entonces el chat se queda cargado. */
  readonly usado = signal(false);

  abrir(): void {
    this.usado.set(true);
    this.abierto.set(true);
  }

  cerrar(): void {
    this.abierto.set(false);
  }
}
