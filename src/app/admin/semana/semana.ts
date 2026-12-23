import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  OnInit,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  aLas,
  fechaDeClave,
  formatoDia,
  formatoHora,
  relojEstudio,
  seEnciman,
} from '../../core/agenda';
import {
  BloqueoPanel,
  CitaPanel,
  CitaPorRecordar,
  EstadoCita,
  PanelAgendaService,
  confirmarCambio,
  telefonoLegible,
  whatsappCita,
  whatsappRecordatorio,
} from '../panel-agenda.service';
import { AvisosService } from '../avisos.service';
import { Mover } from '../mover/mover';
import { Visor, type QueVer } from '../visor/visor';
import { explicarError } from '../sesion.service';

/** Un horario del día: con cita, bloqueado, ocupado por una cita a otra hora o libre. */
interface Hueco {
  hora: string;
  cita?: CitaPanel;
  bloqueo?: BloqueoPanel;
  /** Cita a otra hora que no deja lugar en este horario: la página tampoco lo ofrece. */
  encimada?: CitaPanel;
  /** Ya pasó: no se puede agregar ni bloquear. */
  pasado: boolean;
}

interface DiaPanel {
  clave: string;
  titulo: string;
  hoy: boolean;
  pasado: boolean;
  /** Bloqueo del día completo. */
  bloqueo?: BloqueoPanel;
  huecos: Hueco[];
  canceladas: CitaPanel[];
}

type Dialogo =
  | { tipo: 'cita'; fecha: string; hora: string }
  | { tipo: 'bloqueo'; fecha: string; hora: string | null };

const fmtMesLargo = new Intl.DateTimeFormat('es-MX', { month: 'long' });

function sumarDias(clave: string, n: number): string {
  const d = fechaDeClave(clave);
  d.setDate(d.getDate() + n);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Agenda del panel: la semana de Ivonne, día por día. */
@Component({
  selector: 'app-semana',
  imports: [RouterLink, Mover, Visor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './semana.html',
  styleUrl: './semana.scss',
})
export default class Semana implements OnInit {
  protected readonly agenda = inject(PanelAgendaService);
  protected readonly avisos = inject(AvisosService);

  /** ?semana=AAAA-MM-DD: abre la semana de ese día (enlace del detalle de una cita). */
  readonly semana = input<string>();
  private readonly dialogoRef = viewChild<ElementRef<HTMLDialogElement>>('ventana');

  protected readonly error = signal('');
  protected readonly aviso = signal<{ texto: string; error: boolean } | null>(null);
  protected readonly ocupado = signal(false);

  protected readonly dialogo = signal<Dialogo | null>(null);
  /** Diseños de una cita en grande (fotos del catálogo y el del probador en 3D). */
  protected readonly visor = signal<{ cita: CitaPanel; inicio: QueVer } | null>(null);
  /** Cita que se está cambiando de día u hora. */
  protected readonly moviendo = signal<CitaPanel | null>(null);
  protected readonly dNombre = signal('');
  protected readonly dTelefono = signal('');
  protected readonly dHora = signal('');
  protected readonly dNota = signal('');
  protected readonly dErrores = signal<Record<string, string>>({});

  protected readonly aLas = aLas;
  protected readonly formatoHora = formatoHora;
  protected readonly telefonoLegible = telefonoLegible;
  protected readonly whatsapp = whatsappCita;

  protected readonly titulo = computed(() => {
    const s = this.agenda.semana();
    if (!s) return '';
    const ini = fechaDeClave(s.desde);
    const fin = fechaDeClave(s.hasta);
    const mesIni = fmtMesLargo.format(ini);
    const mesFin = fmtMesLargo.format(fin);
    return mesIni === mesFin
      ? `${ini.getDate()} al ${fin.getDate()} de ${mesFin}`
      : `${ini.getDate()} de ${mesIni} al ${fin.getDate()} de ${mesFin}`;
  });

  protected readonly esSemanaActual = computed(() => {
    const s = this.agenda.semana();
    return !!s && s.hoy >= s.desde && s.hoy <= s.hasta;
  });

  protected readonly dias = computed<DiaPanel[]>(() => {
    const s = this.agenda.semana();
    if (!s) return [];
    const ahora = relojEstudio(new Date(), s.agenda.zonaHoraria);
    const horaAhora = `${String(Math.floor(ahora.minutos / 60)).padStart(2, '0')}:${String(ahora.minutos % 60).padStart(2, '0')}`;

    const dias: DiaPanel[] = [];
    for (let i = 0; i < 7; i++) {
      const clave = sumarDias(s.desde, i);
      const fecha = fechaDeClave(clave);
      const delDia = s.citas.filter((c) => c.fecha === clave);
      const activas = delDia.filter((c) => c.estado !== 'cancelada');
      const bloqueos = s.bloqueos.filter((b) => b.fecha === clave);
      const bloqueoDia = bloqueos.find((b) => b.hora === null);
      const horario = s.agenda.horas[fecha.getDay()] ?? [];
      // Sin horario y sin nada agendado (domingo): no se muestra.
      if (!horario.length && !delDia.length && !bloqueos.length) continue;

      const horas = [
        ...new Set([
          ...horario,
          ...activas.map((c) => c.hora),
          ...bloqueos.flatMap((b) => (b.hora ? [b.hora] : [])),
        ]),
      ].sort();
      const pasadoDia = clave < s.hoy;
      // Lo que ya pasó y quedó libre no ayuda a Ivonne: solo se muestran las citas que hubo.
      if (pasadoDia && !delDia.length) continue;
      const huecos = horas
        .map((hora) => ({
          hora,
          cita: activas.find((c) => c.hora === hora),
          bloqueo: bloqueos.find((b) => b.hora === hora),
          encimada: activas.find((c) => seEnciman(c.hora, hora, s.agenda.duracionMinutos)),
          pasado: pasadoDia || (clave === s.hoy && hora < horaAhora),
        }))
        .filter((h) => !h.pasado || h.cita);
      dias.push({
        clave,
        titulo: formatoDia(fecha),
        hoy: clave === s.hoy,
        pasado: pasadoDia,
        bloqueo: bloqueoDia,
        huecos,
        canceladas: delDia.filter((c) => c.estado === 'cancelada'),
      });
    }
    return dias;
  });

  /** Las citas de mañana que conviene recordar, con su WhatsApp ya escrito. */
  protected readonly recordar = computed(() => {
    const s = this.agenda.semana();
    if (!s) return [];
    const manana = sumarDias(s.hoy, 1);
    return (s.recordar ?? []).map((c) => ({
      ...c,
      cuando: `${c.fecha === manana ? 'Mañana' : formatoDia(fechaDeClave(c.fecha))}, ${formatoHora(c.hora)}`,
      url: whatsappRecordatorio(c, c.fecha === manana),
    }));
  });
  protected readonly faltaRecordar = computed(() =>
    this.recordar().some((c) => !c.avisada && !c.automatico),
  );

  protected readonly citasSemana = computed(() => {
    const citas = this.agenda.semana()?.citas ?? [];
    return {
      pendientes: citas.filter((c) => c.estado === 'pendiente').length,
      confirmadas: citas.filter((c) => c.estado === 'confirmada').length,
    };
  });

  private temporizador: ReturnType<typeof setTimeout> | undefined;

  ngOnInit(): void {
    const pedida = this.semana();
    this.error.set('');
    void this.agenda
      .cargar(pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : undefined)
      .catch((e) => this.error.set(explicarError(e).mensaje));
    // Para sugerir activar los avisos si en este dispositivo están apagados.
    void this.avisos.cargar().catch(() => undefined);
  }

  /** -1 semana anterior, +1 siguiente, 0 la actual. */
  protected async ir(delta = 0): Promise<void> {
    const s = this.agenda.semana();
    this.error.set('');
    try {
      await this.agenda.cargar(delta && s ? sumarDias(s.desde, delta * 7) : undefined);
    } catch (e) {
      this.error.set(explicarError(e).mensaje);
    }
  }

  /** Tocó "Recordarle": se abre WhatsApp (es un enlace) y aquí solo se anota. */
  protected anotarRecordatorio(c: CitaPorRecordar): void {
    this.agenda
      .anotarRecordatorio(c.id)
      .catch(() => this.avisar(`No se pudo anotar el recordatorio de ${c.nombre}.`, true));
  }

  protected abrirVisor(cita: CitaPanel, inicio: QueVer): void {
    this.visor.set({ cita, inicio });
  }

  protected miniatura(d: CitaPanel['disenos'][number]): string {
    return `${d.imagen.base}-${d.imagen.widths[0]}.webp`;
  }

  protected async estado(c: CitaPanel, estado: EstadoCita): Promise<void> {
    if (!confirmarCambio(c, estado)) return;
    const texto =
      estado === 'confirmada'
        ? `Cita de ${c.nombre} confirmada. Avísale por WhatsApp.`
        : estado === 'cancelada'
          ? `Cita de ${c.nombre} cancelada. Avísale por WhatsApp.`
          : `Cita de ${c.nombre} otra vez pendiente.`;
    await this.cambio(() => this.agenda.cambiarEstado(c.id, estado), texto);
  }

  protected async desbloquear(b: BloqueoPanel): Promise<void> {
    await this.cambio(
      () => this.agenda.desbloquear(b.id),
      b.hora ? 'Horario desbloqueado.' : 'Día desbloqueado.',
    );
  }

  protected abrir(d: Dialogo): void {
    this.dialogo.set(d);
    this.dNombre.set('');
    this.dTelefono.set('');
    this.dNota.set('');
    this.dHora.set(d.tipo === 'cita' ? d.hora : '');
    this.dErrores.set({});
    queueMicrotask(() => this.dialogoRef()?.nativeElement.showModal());
  }

  protected cerrar(): void {
    this.dialogoRef()?.nativeElement.close();
  }

  protected alCerrar(): void {
    this.dialogo.set(null);
  }

  protected texto(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected tituloDialogo(d: Dialogo): string {
    const dia = formatoDia(fechaDeClave(d.fecha));
    if (d.tipo === 'cita') return `Agregar cita · ${dia}`;
    return d.hora ? `Bloquear ${dia}, ${formatoHora(d.hora)}` : `Bloquear ${dia}`;
  }

  protected async guardarDialogo(event: Event): Promise<void> {
    event.preventDefault();
    const d = this.dialogo();
    if (!d || this.ocupado()) return;

    if (d.tipo === 'cita') {
      const errores: Record<string, string> = {};
      if (!this.dNombre().trim()) errores['nombre'] = 'Escribe el nombre.';
      if (this.dTelefono().replace(/\D/g, '').length < 10)
        errores['telefono'] = 'Escribe el WhatsApp con lada.';
      if (!/^\d{2}:\d{2}$/.test(this.dHora())) errores['hora'] = 'Elige la hora.';
      this.dErrores.set(errores);
      if (Object.keys(errores).length) return;
    }

    this.ocupado.set(true);
    try {
      if (d.tipo === 'cita') {
        const cita = await this.agenda.crearCita({
          nombre: this.dNombre().trim(),
          telefono: this.dTelefono().trim(),
          fecha: d.fecha,
          hora: this.dHora(),
          nota: this.dNota().trim(),
        });
        // Se encimaba y prefirió no agendarla: el formulario sigue abierto para cambiar la hora.
        if (!cita) return;
        this.avisar(`Cita de ${this.dNombre().trim()} agregada.`, false);
      } else {
        await this.agenda.bloquear(d.fecha, d.hora, this.dNota().trim());
        this.avisar(d.hora ? 'Horario bloqueado.' : 'Día bloqueado: no se ofrecerán citas.', false);
      }
      this.cerrar();
    } catch (e) {
      const { mensaje, campos } = explicarError(e);
      this.dErrores.set({ ...campos, general: mensaje });
    } finally {
      this.ocupado.set(false);
    }
  }

  private async cambio(accion: () => Promise<unknown>, exito: string): Promise<void> {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    try {
      // null: se le preguntó algo y prefirió no hacer el cambio.
      if ((await accion()) !== null) this.avisar(exito, false);
    } catch (e) {
      const { mensaje, campos } = explicarError(e);
      this.avisar(campos['hora'] ?? mensaje, true);
    } finally {
      this.ocupado.set(false);
    }
  }

  private avisar(texto: string, error: boolean): void {
    clearTimeout(this.temporizador);
    this.aviso.set({ texto, error });
    if (!error) this.temporizador = setTimeout(() => this.aviso.set(null), 5000);
  }
}
