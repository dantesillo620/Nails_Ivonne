import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { claveFecha, fechaDeClave, formatoDia, formatoHora, relojEstudio } from '../../core/agenda';
import { SITE } from '../../core/site.config';
import {
  CitaPanel,
  EstadoCita,
  PanelAgendaService,
  confirmarCambio,
  telefonoLegible,
  whatsappCita,
} from '../panel-agenda.service';
import { explicarError } from '../sesion.service';
import { Mover } from '../mover/mover';
import { Visor, type QueVer } from '../visor/visor';

/**
 * Detalle de una cita: es lo que se abre al tocar una notificación. Trae todo lo que Ivonne
 * necesita para decidir (quién, cuándo, qué diseño) y los botones para responder.
 */
@Component({
  selector: 'app-cita',
  imports: [RouterLink, Mover, Visor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cita.html',
  styleUrl: './cita.scss',
})
export default class Cita {
  private readonly agenda = inject(PanelAgendaService);

  /** De la dirección: /admin/citas/<id> */
  readonly id = input.required<string>();

  protected readonly cita = signal<CitaPanel | null>(null);
  protected readonly error = signal('');
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly visor = signal<QueVer | null>(null);
  /** Está abierta la ventana para cambiarla de día u hora. */
  protected readonly moviendo = signal(false);

  protected readonly formatoHora = formatoHora;
  protected readonly telefonoLegible = telefonoLegible;
  protected readonly whatsapp = whatsappCita;

  protected readonly dia = computed(() => {
    const c = this.cita();
    return c ? formatoDia(fechaDeClave(c.fecha)) : '';
  });
  /** Ya empezó: no tiene caso confirmarla ni cancelarla. */
  protected readonly pasada = computed(() => {
    const c = this.cita();
    if (!c) return false;
    const { fecha, minutos } = relojEstudio(new Date(), SITE.agenda.zonaHoraria);
    const hoy = claveFecha(fecha);
    const [h, m] = c.hora.split(':').map(Number);
    return c.fecha < hoy || (c.fecha === hoy && h * 60 + m < minutos);
  });
  protected readonly conDiseno = computed(() => {
    const c = this.cita();
    return !!c && (c.referencias.length > 0 || !!c.probador || c.disenos.length > 0);
  });

  constructor() {
    // También si se toca otra notificación con esta pantalla abierta.
    effect(() => {
      const id = this.id();
      untracked(() => void this.cargar(id));
    });
  }

  protected async cargar(id = this.id()): Promise<void> {
    this.error.set('');
    this.aviso.set(null);
    this.visor.set(null);
    this.moviendo.set(false);
    this.cita.set(null);
    try {
      const cita = await this.agenda.cita(Number(id));
      if (id === this.id()) this.cita.set(cita);
    } catch (e) {
      if (id !== this.id()) return;
      this.error.set(
        e instanceof HttpErrorResponse && e.status === 404
          ? 'No encontramos esa cita.'
          : explicarError(e).mensaje,
      );
    }
  }

  protected async estado(c: CitaPanel, estado: EstadoCita): Promise<void> {
    if (this.ocupado() || !confirmarCambio(c, estado)) return;
    this.ocupado.set(true);
    this.aviso.set(null);
    try {
      const cita = await this.agenda.cambiarEstado(c.id, estado);
      if (!cita) return;
      this.cita.set(cita);
      this.aviso.set({
        texto: `Cita ${cita.estado === 'cancelada' ? 'cancelada' : 'confirmada'}. Avísale por WhatsApp.`,
        error: false,
      });
    } catch (e) {
      const { mensaje, campos } = explicarError(e);
      this.aviso.set({ texto: campos['hora'] ?? mensaje, error: true });
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Cambió de día u hora: el aviso de antes (p. ej. "Cita cancelada") ya no aplica. */
  protected alMover(cita: CitaPanel): void {
    this.cita.set(cita);
    this.aviso.set(null);
  }

  protected miniatura(d: CitaPanel['disenos'][number]): string {
    return `${d.imagen.base}-${d.imagen.widths[0]}.webp`;
  }
}
