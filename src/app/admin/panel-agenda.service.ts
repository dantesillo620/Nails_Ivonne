import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigAgenda, fechaDeClave, formatoDia, formatoHora } from '../core/agenda';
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

export interface SemanaPanel {
  desde: string;
  hasta: string;
  hoy: string;
  agenda: ConfigAgenda;
  citas: CitaPanel[];
  bloqueos: BloqueoPanel[];
  /** Citas por confirmar de hoy en adelante (en cualquier semana). */
  pendientes: number;
}

export interface NuevaCita {
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  nota: string;
}

/** Agenda del panel. Después de cada cambio se vuelve a pedir la semana a la API. */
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

  async cambiarEstado(id: number, estado: EstadoCita): Promise<CitaPanel> {
    const { cita } = await firstValueFrom(
      this.http.patch<{ cita: CitaPanel }>(`${this.api}/citas/${id}`, { estado }),
    );
    await this.recargar();
    return cita;
  }

  async crearCita(datos: NuevaCita): Promise<CitaPanel> {
    const { cita } = await firstValueFrom(
      this.http.post<{ cita: CitaPanel }>(`${this.api}/citas`, datos),
    );
    await this.recargar();
    return cita;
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

  private recargar(): Promise<void> {
    return this.cargar(this.semana()?.desde);
  }
}

/** Enlace de WhatsApp a la clienta con un mensaje ya escrito. */
export function whatsappCliente(telefono: string, mensaje: string): string {
  return `https://wa.me/${telefono.replace(/\D/g, '')}?text=${encodeURIComponent(mensaje)}`;
}

/** WhatsApp a la clienta con el mensaje que toca según el estado de su cita. */
export function whatsappCita(c: CitaPanel): string {
  // La hora ya termina en punto ('4:00 p. m.'): no se le agrega otro.
  const cuando = `el ${formatoDia(fechaDeClave(c.fecha))} a las ${formatoHora(c.hora)}`.replace(
    /\.$/,
    '',
  );
  const nombre = c.nombre.split(' ')[0];
  const texto =
    c.estado === 'confirmada'
      ? `Hola, ${nombre}. Te confirmo tu cita ${cuando}. ¡Te espero! — Ivonne, Nails Ivonne`
      : c.estado === 'cancelada'
        ? `Hola, ${nombre}. Por un imprevisto no podré atenderte ${cuando}. ¿Te acomoda otro horario? — Ivonne, Nails Ivonne`
        : `Hola, ${nombre}. Recibí tu solicitud de cita para ${cuando}. En un momento te confirmo. — Ivonne, Nails Ivonne`;
  return whatsappCliente(c.telefono, texto);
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
