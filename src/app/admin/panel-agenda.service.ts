import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigAgenda, aLas, fechaDeClave, formatoDia, formatoHora } from '../core/agenda';
import { SITE } from '../core/site.config';
import { Imagen } from '../data/trabajos';

export type EstadoCita = 'pendiente' | 'confirmada' | 'cancelada';

export interface CitaPanel {
  id: number;
  /** 'AAAA-MM-DD' */
  fecha: string;
  /** 'HH:MM' */
  hora: string;
  estado: EstadoCita;
  nombre: string;
  /** Internacional, solo dígitos (como lo usa wa.me). */
  telefono: string;
  nota: string | null;
  disenos: { id: number; codigo: string; titulo: string; imagen: Imagen }[];
  /** Diseño armado en el probador (/disena): forma, colores, estilo… (se lee con leerDiseno). */
  probador: Record<string, string> | null;
  /** Fotos del diseño que mandó la clienta. */
  referencias: { url: string; ancho: number; alto: number }[];
  creada: string | null;
}

export interface BloqueoPanel {
  id: number;
  fecha: string;
  /** null: el día completo. */
  hora: string | null;
  motivo: string | null;
}

/** Cita confirmada de mañana (o del siguiente día de trabajo), para recordársela a la clienta. */
export interface CitaPorRecordar {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  /** Cuándo le escribió Ivonne, o null si falta. */
  avisada: string | null;
  /** Pidió avisos en su teléfono: el recordatorio le llega solo. */
  automatico: boolean;
}

export interface SemanaPanel {
  desde: string;
  hasta: string;
  hoy: string;
  agenda: ConfigAgenda;
  citas: CitaPanel[];
  bloqueos: BloqueoPanel[];
  /** Citas por confirmar de hoy en adelante (en cualquier semana). */
  pendientes: number;
  recordar: CitaPorRecordar[];
}

export interface NuevaCita {
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  nota: string;
}

/**
 * Agenda del panel. Después de cada cambio se vuelve a pedir la semana a la API.
 *
 * Si una cita se encima con otra, o cae en algo que Ivonne bloqueó, se le pregunta antes de
 * guardarla. Si dice que no, el método devuelve null y nada cambia.
 */
@Injectable({ providedIn: 'root' })
export class PanelAgendaService {
  private readonly http = inject(HttpClient);
  private readonly api = `${SITE.api}/admin`;

  readonly semana = signal<SemanaPanel | null>(null);
  /** Para el aviso en la barra del panel. */
  readonly pendientes = signal(0);

  async cargar(semana?: string): Promise<void> {
    const params = semana ? { semana } : undefined;
    const s = await firstValueFrom(this.http.get<SemanaPanel>(`${this.api}/agenda`, { params }));
    this.semana.set(s);
    this.pendientes.set(s.pendientes);
  }

  /** Una sola cita, de cualquier semana. */
  async cita(id: number): Promise<CitaPanel> {
    const { cita } = await firstValueFrom(
      this.http.get<{ cita: CitaPanel }>(`${this.api}/citas/${id}`),
    );
    return cita;
  }

  /** La semana de esa fecha, sin cambiar la que se está viendo. */
  verSemana(fecha: string): Promise<SemanaPanel> {
    return firstValueFrom(
      this.http.get<SemanaPanel>(`${this.api}/agenda`, { params: { semana: fecha } }),
    );
  }

  cambiarEstado(id: number, estado: EstadoCita): Promise<CitaPanel | null> {
    return this.guardar('patch', `/citas/${id}`, { estado });
  }

  /** Cambia la cita de día u hora; conserva sus diseños, fotos y comentarios. */
  mover(id: number, fecha: string, hora: string): Promise<CitaPanel | null> {
    return this.guardar('patch', `/citas/${id}`, { fecha, hora });
  }

  crearCita(datos: NuevaCita): Promise<CitaPanel | null> {
    return this.guardar('post', '/citas', datos);
  }

  async bloquear(fecha: string, hora: string | null, motivo: string): Promise<void> {
    await firstValueFrom(
      this.http.post(`${this.api}/bloqueos`, { fecha, hora: hora ?? '', motivo }),
    );
    await this.recargar();
  }

  async desbloquear(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.api}/bloqueos/${id}`));
    await this.recargar();
  }

  /**
   * Anota que Ivonne abrió el WhatsApp para recordarle su cita. Se ve al momento; `keepalive`
   * porque el teléfono cambia a WhatsApp mientras se guarda.
   */
  async anotarRecordatorio(id: number): Promise<void> {
    const antes = this.semana()?.recordar.find((c) => c.id === id)?.avisada ?? null;
    this.marcarAvisada(id, new Date().toISOString());
    try {
      await firstValueFrom(
        this.http.post(`${this.api}/citas/${id}/recordatorio`, {}, { keepalive: true }),
      );
    } catch (e) {
      this.marcarAvisada(id, antes);
      throw e;
    }
  }

  private marcarAvisada(id: number, avisada: string | null): void {
    this.semana.update(
      (s) => s && { ...s, recordar: s.recordar.map((c) => (c.id === id ? { ...c, avisada } : c)) },
    );
  }

  private async guardar(
    metodo: 'post' | 'patch',
    ruta: string,
    datos: object,
  ): Promise<CitaPanel | null> {
    const pedir = (cuerpo: object) =>
      firstValueFrom(
        this.http.request<{ cita: CitaPanel }>(metodo, this.api + ruta, { body: cuerpo }),
      );
    let r: { cita: CitaPanel };
    try {
      r = await pedir(datos);
    } catch (e) {
      const motivo = motivoEncimada(e);
      if (!motivo) throw e;
      if (!confirm(`${motivo}.\n\n¿Quieres agendarla de todos modos?`)) return null;
      r = await pedir({ ...datos, encimar: true });
    }
    await this.recargar();
    return r.cita;
  }

  private recargar(): Promise<void> {
    return this.cargar(this.semana()?.desde);
  }
}

/** 'Se encima con la cita de Ana (2:00 p. m.)', si la API lo rechazó solo por eso. */
function motivoEncimada(e: unknown): string | null {
  if (!(e instanceof HttpErrorResponse) || e.status !== 422) return null;
  const cuerpo = (e.error ?? {}) as { message?: string; encimada?: boolean };
  return cuerpo.encimada ? (cuerpo.message ?? null) : null;
}

/** Enlace de WhatsApp a la clienta con un mensaje ya escrito. */
export function whatsappCliente(telefono: string, mensaje: string): string {
  return `https://wa.me/${telefono.replace(/\D/g, '')}?text=${encodeURIComponent(mensaje)}`;
}

/** WhatsApp a la clienta con el mensaje que toca según el estado de su cita. */
export function whatsappCita(c: CitaPanel): string {
  const cuando = cuandoEs(c);
  const nombre = c.nombre.split(' ')[0];
  const texto =
    c.estado === 'confirmada'
      ? `Hola, ${nombre}. Te confirmo tu cita ${cuando}. ¡Te espero! — Ivonne, Nails Ivonne`
      : c.estado === 'cancelada'
        ? `Hola, ${nombre}. Por un imprevisto no podré atenderte ${cuando}. ¿Te acomoda otro horario? — Ivonne, Nails Ivonne`
        : `Hola, ${nombre}. Recibí tu solicitud de cita para ${cuando}. En un momento te confirmo. — Ivonne, Nails Ivonne`;
  return whatsappCliente(c.telefono, texto);
}

/** WhatsApp a la clienta después de cambiar su cita de día u hora. */
export function whatsappMovida(c: CitaPanel): string {
  const nombre = c.nombre.split(' ')[0];
  return whatsappCliente(
    c.telefono,
    `Hola, ${nombre}. Tu cita cambió de horario: ahora es ${cuandoEs(c)}. Si no te queda, avísame. — Ivonne, Nails Ivonne`,
  );
}

/** WhatsApp para recordarle su cita a la clienta. `manana`: la cita es al día siguiente. */
export function whatsappRecordatorio(c: CitaPorRecordar, manana: boolean): string {
  const nombre = c.nombre.split(' ')[0];
  const cuando = manana
    ? `mañana, ${formatoDia(fechaDeClave(c.fecha))}, ${aLas(c.hora)}`.replace(/\.$/, '')
    : cuandoEs(c);
  return whatsappCliente(
    c.telefono,
    `Hola, ${nombre}. Te recuerdo tu cita de uñas: es ${cuando}. ¿Me confirmas que vienes? — Ivonne, Nails Ivonne`,
  );
}

/** 'el martes 29 de diciembre a las 4:00 p. m', sin el punto final: lo pone la frase. */
function cuandoEs(c: Pick<CitaPanel, 'fecha' | 'hora'>): string {
  return `el ${formatoDia(fechaDeClave(c.fecha))} ${aLas(c.hora)}`.replace(/\.$/, '');
}

/** Pregunta antes de cancelar; verdadero si se puede seguir con el cambio. */
export function confirmarCambio(c: CitaPanel, estado: EstadoCita): boolean {
  return (
    estado !== 'cancelada' ||
    confirm(
      `¿Cancelar la cita de ${c.nombre} (${formatoHora(c.hora)})?\n\nEl horario queda libre en la página.`,
    )
  );
}

/** '523312345678' -> '+52 33 1234 5678' (para leerlo, no para marcar). */
export function telefonoLegible(telefono: string): string {
  const d = telefono.replace(/\D/g, '');
  const m = d.match(/^(52)(\d{2})(\d{4})(\d{4})$/) ?? d.match(/^(1)(\d{3})(\d{3})(\d{4})$/);
  return m ? `+${m[1]} ${m[2]} ${m[3]} ${m[4]}` : `+${d}`;
}
