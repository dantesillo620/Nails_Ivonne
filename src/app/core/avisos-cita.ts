import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { SITE } from './site.config';

/** Lo que entrega la API al apartar, para poder pedir los avisos de esa cita. */
export interface PermisoAvisos {
  clavePublica: string;
  firma: string;
}

export type EstadoAvisosCita =
  /** Este navegador no puede recibirlos (p. ej. Safari en iPhone sin instalar la página). */
  'oculto' | 'ofrecer' | 'activando' | 'activo' | 'bloqueado' | 'error';

/**
 * Avisos de una cita en el teléfono de la clienta: cuando Ivonne la confirma, la cambia o la
 * cancela, un día antes y dos horas antes. Cada pantalla que lo usa tiene el suyo (`providers`).
 */
@Injectable()
export class AvisosCita {
  private readonly http = inject(HttpClient);
  private readonly swPush = inject(SwPush);
  private cita: ({ id: number } & PermisoAvisos) | null = null;

  readonly estado = signal<EstadoAvisosCita>('oculto');

  /** La cita se acaba de apartar. Si ya había dado permiso en este navegador, se activan solos. */
  preparar(id: number, permiso: PermisoAvisos | null | undefined): void {
    this.cita = permiso ? { id, ...permiso } : null;
    if (!this.cita || !this.swPush.isEnabled || !('Notification' in window)) {
      this.estado.set('oculto');
    } else if (Notification.permission === 'granted') {
      void this.activar();
    } else {
      this.estado.set(Notification.permission === 'denied' ? 'oculto' : 'ofrecer');
    }
  }

  /** Pide permiso al navegador y registra este teléfono para la cita. */
  async activar(): Promise<void> {
    const cita = this.cita;
    if (!cita || this.estado() === 'activando') return;
    this.estado.set('activando');
    let estado: EstadoAvisosCita = 'activo';
    try {
      const sub = await this.swPush.requestSubscription({ serverPublicKey: cita.clavePublica });
      await firstValueFrom(
        this.http.post(`${SITE.api}/agenda/citas/${cita.id}/avisos`, {
          ...sub.toJSON(),
          firma: cita.firma,
        }),
      );
    } catch {
      estado = Notification.permission === 'denied' ? 'bloqueado' : 'error';
    }
    // Si mientras tanto apartó otra, lo que se muestra es de la nueva.
    if (this.cita === cita) this.estado.set(estado);
  }
}
