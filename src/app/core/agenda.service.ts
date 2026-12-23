import { HttpClient } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ConfigAgenda, Ocupacion } from './agenda';
import type { PermisoAvisos } from './avisos-cita';
import { SITE } from './site.config';

interface RespuestaDisponibilidad {
  agenda: ConfigAgenda;
  hoy: string;
  ocupados: string[];
  diasBloqueados: string[];
}

export interface Disponibilidad {
  agenda: ConfigAgenda;
  ocupacion: Ocupacion;
}

export interface SolicitudApartar {
  nombre: string;
  telefono: string;
  /** 'AAAA-MM-DD' */
  fecha: string;
  /** 'HH:MM' */
  hora: string;
  nota: string;
  /** Códigos de los diseños elegidos ('NI-25'). */
  disenos: string[];
  /** Diseño armado en el probador (/disena), si lo hay. */
  probador?: object | null;
  /** Fotos del diseño que ya trae la clienta (data URL). */
  fotos?: readonly string[];
  /** Campo trampa: siempre vacío para personas. */
  sitio: string;
}

export interface CitaPublica {
  id: number;
  fecha: string;
  hora: string;
  estado: string;
}

export interface RespuestaApartar {
  cita: CitaPublica;
  /** Fotos que no se pudieron guardar (la cita sí quedó apartada). */
  fotosFallidas?: number;
  /** Para pedir avisos de esta cita en el teléfono; null si el servidor no los tiene activos. */
  avisos?: PermisoAvisos | null;
}

/**
 * Agenda con la API: qué horarios están libres y apartar una cita.
 * Si la API no responde, `disponible` queda en false y la agenda vuelve a
 * funcionar solo con WhatsApp, como antes de existir el backend.
 */
@Injectable({ providedIn: 'root' })
export class AgendaService {
  private readonly http = inject(HttpClient);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));

  /** null mientras se consulta; luego la disponibilidad, o false si la API no respondió. */
  readonly disponibilidad = signal<Disponibilidad | false | null>(null);

  async cargar(): Promise<void> {
    if (!this.navegador) return;
    try {
      const r = await firstValueFrom(
        this.http.get<RespuestaDisponibilidad>(`${SITE.api}/agenda/disponibilidad`),
      );
      this.disponibilidad.set({
        agenda: { ...SITE.agenda, ...r.agenda },
        ocupacion: { ocupados: new Set(r.ocupados), diasBloqueados: new Set(r.diasBloqueados) },
      });
    } catch {
      this.disponibilidad.set(false);
    }
  }

  apartar(solicitud: SolicitudApartar): Promise<RespuestaApartar> {
    return firstValueFrom(this.http.post<RespuestaApartar>(`${SITE.api}/agenda/citas`, solicitud));
  }
}
