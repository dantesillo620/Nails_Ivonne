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
  | 'oculto'
  | 'ofrecer'
  | 'activando'
  | 'activo'
  /** Cerró la pregunta del navegador sin contestar: se puede volver a intentar. */
  | 'sin-permiso'
  | 'bloqueado'
  /** Hay permiso, pero el navegador o el servidor no pudieron registrar el teléfono. */
  | 'error';

/** Qué decirle a la clienta en cada caso. */
export const TEXTO_AVISOS = {
  activo:
    'Te llegan a este teléfono cuando Ivonne confirme o cambie tu cita, un día antes y dos horas antes.',
  'sin-permiso': 'Falta tu permiso. Toca otra vez el botón y elige «Permitir».',
  bloqueado:
    'Este navegador tiene bloqueados los avisos (en modo incógnito siempre lo están). Puedes agregar la cita a tu calendario.',
  error:
    'Este navegador no pudo activar los avisos. Intenta de nuevo o agrega la cita a tu calendario.',
} as const;

const ESPERA_REINTENTO = 1500;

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
      // Se pide aparte, al tocar el botón: así se sabe si no aceptó o si falló el navegador.
      if (Notification.permission === 'default') await Notification.requestPermission();
      if (Notification.permission !== 'granted') throw new Error('Sin permiso');
      const sub = await this.suscribir(cita.clavePublica);
      await firstValueFrom(
        this.http.post(`${SITE.api}/agenda/citas/${cita.id}/avisos`, {
          ...sub.toJSON(),
          firma: cita.firma,
        }),
      );
    } catch {
      estado = { granted: 'error', denied: 'bloqueado', default: 'sin-permiso' }[
        Notification.permission
      ] as EstadoAvisosCita;
    }
    // Si mientras tanto apartó otra, lo que se muestra es de la nueva.
    if (this.cita === cita) this.estado.set(estado);
  }

  /** El servicio de avisos del navegador puede no responder a la primera: se intenta dos veces. */
  private async suscribir(serverPublicKey: string): Promise<PushSubscription> {
    try {
      return await this.swPush.requestSubscription({ serverPublicKey });
    } catch {
      await new Promise((listo) => setTimeout(listo, ESPERA_REINTENTO));
      return this.swPush.requestSubscription({ serverPublicKey });
    }
  }
}
