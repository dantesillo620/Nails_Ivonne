import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  claveFecha,
  fechaDeClave,
  formatoDia,
  formatoHora,
  relojEstudio,
  seEnciman,
} from '../../core/agenda';
import { SITE } from '../../core/site.config';
import {
  CitaPanel,
  PanelAgendaService,
  SemanaPanel,
  whatsappMovida,
} from '../panel-agenda.service';
import { explicarError } from '../sesion.service';

/**
 * Ventana para cambiar una cita de día u hora. Muestra qué horarios de ese día siguen libres y
 * también deja escribir otra hora. Al terminar ofrece avisarle a la clienta por WhatsApp.
 */
@Component({
  selector: 'app-mover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mover.html',
  styleUrl: './mover.scss',
})
export class Mover implements OnInit {
  private readonly agenda = inject(PanelAgendaService);

  readonly cita = input.required<CitaPanel>();
  readonly movida = output<CitaPanel>();
  readonly cerrar = output<void>();

  private readonly ventana = viewChild.required<ElementRef<HTMLDialogElement>>('ventana');

  protected readonly fecha = signal('');
  protected readonly hora = signal('');
  /** Semana del día elegido, para saber qué horas están ocupadas. */
  private readonly semana = signal<SemanaPanel | null>(null);
  protected readonly errores = signal<Record<string, string>>({});
  protected readonly guardando = signal(false);
  /** Ya se cambió: así quedó. */
  protected readonly lista = signal<CitaPanel | null>(null);

  protected readonly formatoHora = formatoHora;
  protected readonly whatsapp = whatsappMovida;
  protected readonly hoy = claveFecha(relojEstudio(new Date(), SITE.agenda.zonaHoraria).fecha);

  /** Las horas del horario de ese día; null mientras se consultan. */
  protected readonly horas = computed<{ hora: string; libre: boolean }[] | null>(() => {
    const s = this.semana();
    const fecha = this.fecha();
    if (!s || fecha < s.desde || fecha > s.hasta) return null;
    const { minutos } = relojEstudio(new Date(), s.agenda.zonaHoraria);
    const ahora = `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
    const otras = s.citas.filter(
      (c) => c.fecha === fecha && c.estado !== 'cancelada' && c.id !== this.cita().id,
    );
    const bloqueos = s.bloqueos.filter((b) => b.fecha === fecha);
    return (s.agenda.horas[fechaDeClave(fecha).getDay()] ?? []).map((hora) => ({
      hora,
      libre:
        !(fecha === s.hoy && hora < ahora) &&
        !bloqueos.some((b) => b.hora === null || b.hora === hora) &&
        !otras.some((c) => seEnciman(c.hora, hora, s.agenda.duracionMinutos)),
    }));
  });

  constructor() {
    afterNextRender(() => this.ventana().nativeElement.showModal());
  }

  ngOnInit(): void {
    this.fecha.set(this.cita().fecha);
    this.hora.set(this.cita().hora);
    void this.consultar(this.cita().fecha);
  }

  protected cuando(c: CitaPanel): string {
    return `${this.dia(c.fecha)}, ${formatoHora(c.hora)}`;
  }

  protected dia(fecha: string): string {
    return formatoDia(fechaDeClave(fecha));
  }

  protected async elegirDia(event: Event): Promise<void> {
    const fecha = (event.target as HTMLInputElement).value;
    this.fecha.set(fecha);
    this.errores.set({});
    if (!fecha) return;
    if (fecha < this.hoy) {
      this.errores.set({ fecha: 'Ese día ya pasó.' });
      return;
    }
    await this.consultar(fecha);
    // La hora se conserva solo si también está libre ese día.
    if (fecha === this.fecha() && !this.horas()?.some((h) => h.libre && h.hora === this.hora())) {
      this.hora.set('');
    }
  }

  protected elegirHora(hora: string): void {
    this.hora.set(hora);
    this.errores.set({});
  }

  protected escribirHora(event: Event): void {
    this.elegirHora((event.target as HTMLInputElement).value);
  }

  protected async guardar(event: Event): Promise<void> {
    event.preventDefault();
    if (this.guardando()) return;
    const c = this.cita();
    const errores: Record<string, string> = {};
    if (!this.fecha()) errores['fecha'] = 'Elige un día.';
    if (!/^\d{2}:\d{2}$/.test(this.hora())) errores['hora'] = 'Elige una hora.';
    else if (this.fecha() === c.fecha && this.hora() === c.hora) {
      errores['hora'] = 'Es el horario que ya tiene. Elige otro día u otra hora.';
    }
    this.errores.set(errores);
    if (Object.keys(errores).length) return;

    this.guardando.set(true);
    try {
      const nueva = await this.agenda.mover(c.id, this.fecha(), this.hora());
      // null: se encimaba y prefirió elegir otro horario.
      if (!nueva) return;
      this.lista.set(nueva);
      this.movida.emit(nueva);
    } catch (e) {
      const { mensaje, campos } = explicarError(e);
      this.errores.set(Object.keys(campos).length ? campos : { general: mensaje });
    } finally {
      this.guardando.set(false);
    }
  }

  protected salir(): void {
    this.ventana().nativeElement.close();
  }

  private async consultar(fecha: string): Promise<void> {
    const s = this.semana();
    if (s && fecha >= s.desde && fecha <= s.hasta) return;
    try {
      const nueva = await this.agenda.verSemana(fecha);
      if (fecha === this.fecha()) this.semana.set(nueva);
    } catch (e) {
      if (fecha === this.fecha()) this.errores.set({ general: explicarError(e).mensaje });
    }
  }
}
