import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  DiaAgenda,
  aLas,
  claveFecha,
  fechaDeClave,
  formatoDia,
  formatoHora,
  generarSemanas,
  mensajeAvisoCita,
  relojEstudio,
} from '../../core/agenda';
import { AgendaService } from '../../core/agenda.service';
import { AvisosCita } from '../../core/avisos-cita';
import { enlaceCalendario, type EnlaceCalendario } from '../../core/calendario';
import { CatalogoService } from '../../core/catalogo.service';
import { ChatService } from '../../core/chat.service';
import { whatsappUrl } from '../../core/contacto';
import { guardarContacto, leerContacto } from '../../core/contacto-guardado';
import { FotosCitaService, MAX_FOTOS_CITA } from '../../core/fotos-cita.service';
import { SeleccionService } from '../../core/seleccion.service';
import { Trabajo } from '../../data/trabajos';
import { leerParaAgenda, type ParaAgenda } from '../../pages/probador/opciones';

/** Diseño armado en /disena; lo guarda el probador al tocar "Agendar con este diseño". */
const CLAVE_PROBADOR = 'nails-ivonne:probador';
/** Días que se muestran antes de "Más días". */
const DIAS_VISIBLES = 6;
/** Diseños del catálogo que se ofrecen en el chat. */
const DISENOS_CHAT = 9;

type Paso =
  | 'espera'
  | 'diseno-elegido'
  | 'diseno'
  | 'catalogo'
  | 'foto'
  | 'dia'
  | 'hora'
  | 'contacto-guardado'
  | 'nombre'
  | 'telefono'
  | 'confirmar'
  | 'lista'
  | 'whatsapp';

interface Mensaje {
  id: number;
  de: 'bot' | 'yo';
  texto: string;
  /** Miniaturas que acompañan el mensaje (diseños o fotos). */
  imagenes?: readonly string[];
  /** Resumen de la cita antes de apartarla. */
  resumen?: readonly { etiqueta: string; valor: string }[];
  error?: boolean;
  /** La cita quedó apartada: se celebra con destellos. */
  exito?: boolean;
}

const fmtSemana = new Intl.DateTimeFormat('es-MX', { weekday: 'short' });
const fmtMes = new Intl.DateTimeFormat('es-MX', { month: 'short' });
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Chat para apartar una cita en pocos toques: diseño → día → hora → nombre y WhatsApp.
 *
 * No es inteligencia artificial: es un guion con botones sobre la misma agenda de la página
 * (horarios libres reales, misma API y mismos avisos para Ivonne). Si la API no responde,
 * manda a WhatsApp.
 */
@Component({
  selector: 'app-chat-cita',
  providers: [AvisosCita],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './chat-cita.html',
  styleUrls: ['./chat-cita.scss', './chat-acciones.scss'],
})
export class ChatCita {
  protected readonly chat = inject(ChatService);
  private readonly agenda = inject(AgendaService);
  private readonly catalogo = inject(CatalogoService);
  protected readonly seleccion = inject(SeleccionService);
  private readonly fotosCita = inject(FotosCitaService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly lista = viewChild.required<ElementRef<HTMLElement>>('lista');
  private readonly acciones = viewChild<ElementRef<HTMLElement>>('acciones');
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

  protected readonly formatoHora = formatoHora;
  /** Destello de cuatro puntas de la marca. */
  protected readonly destello =
    'M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z';
  protected readonly maxFotos = MAX_FOTOS_CITA;

  protected readonly mensajes = signal<readonly Mensaje[]>([]);
  protected readonly paso = signal<Paso>('espera');
  protected readonly escribiendo = signal(false);
  protected readonly dias = signal<readonly DiaAgenda[]>([]);
  protected readonly todosLosDias = signal(false);
  protected readonly dia = signal<DiaAgenda | null>(null);
  protected readonly hora = signal<string | null>(null);
  protected readonly nombre = signal('');
  protected readonly telefono = signal('');
  protected readonly fotos = this.fotosCita.fotos;
  protected readonly probador = signal<ParaAgenda | null>(null);
  protected readonly avisos = inject(AvisosCita);
  protected readonly urlAviso = signal<string | null>(null);
  protected readonly calendario = signal<EnlaceCalendario | null>(null);
  protected readonly urlWhatsapp = whatsappUrl();

  private siguienteId = 0;
  private reduceMovimiento = false;
  /** Se usa el teclado: el foco sigue a cada opción nueva. Con el dedo no hace falta. */
  private conTeclado = false;
  /** Reloj del estudio, para poner "Hoy" y "Mañana". */
  private hoy = '';
  private manana = '';

  protected readonly diasVisibles = computed(() =>
    this.todosLosDias() ? this.dias() : this.dias().slice(0, DIAS_VISIBLES),
  );

  /** Destacados primero; los ya elegidos siempre a la vista. */
  protected readonly disenos = computed<readonly Trabajo[]>(() => {
    const todos = [...this.catalogo.trabajos()].sort(
      (a, b) => Number(!!b.destacado) - Number(!!a.destacado),
    );
    const elegidos = this.seleccion.trabajos();
    const resto = todos.filter((t) => !elegidos.some((e) => e.id === t.id));
    return [...elegidos, ...resto].slice(0, Math.max(DISENOS_CHAT, elegidos.length));
  });

  constructor() {
    afterNextRender(() => {
      this.reduceMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;
      void this.empezar();
    });
    // Abre y cierra el diálogo según el servicio (el lanzador, la barra o la tecla Esc).
    afterRenderEffect(() => {
      const abierto = this.chat.abierto();
      const d = this.dialogo().nativeElement;
      if (abierto && !d.open) {
        d.showModal();
        untracked(() => {
          // Después de una cita apartada, volver a abrir empieza otra conversación.
          if (this.paso() === 'lista') void this.empezar();
          this.enfocar();
        });
      } else if (!abierto && d.open) d.close();
    });
  }

  protected tecla(): void {
    this.conTeclado = true;
  }

  protected toque(): void {
    this.conTeclado = false;
  }

  protected cerrar(): void {
    this.chat.cerrar();
  }

  /** Clic en el fondo oscuro (fuera de la ventana del chat). */
  protected clicFondo(e: MouseEvent): void {
    if (e.target === this.dialogo().nativeElement) this.cerrar();
  }

  // ---------- Guion ----------

  private async empezar(): Promise<void> {
    this.mensajes.set([]);
    this.paso.set('espera');
    this.dia.set(null);
    this.hora.set(null);
    this.urlAviso.set(null);
    this.todosLosDias.set(false);
    this.fotosCita.recuperar();
    this.leerProbador();
    const c = leerContacto();
    this.nombre.set(c.nombre);
    this.telefono.set(c.telefono);

    const cargando = this.agenda.cargar();
    const primer = c.nombre.trim().split(/\s+/)[0];
    await this.bot(
      `¡Hola${primer ? `, ${primer}` : ''}! Te ayudo a apartar tu cita con Ivonne en menos de un minuto.`,
    );
    await cargando;
    if (!this.agenda.disponibilidad()) {
      await this.bot(
        'Ahora no puedo ver la agenda. Escríbele a Ivonne por WhatsApp y te da un horario.',
      );
      this.paso.set('whatsapp');
      return;
    }
    await this.preguntarDiseno();
  }

  private async preguntarDiseno(): Promise<void> {
    const elegidos = this.seleccion.trabajos();
    const probador = this.probador();
    const fotos = this.fotos();
    if (elegidos.length || probador || fotos.length) {
      const partes: string[] = [];
      if (elegidos.length) partes.push(elegidos.map((t) => t.titulo).join(', '));
      if (probador) partes.push('el diseño que armaste');
      if (fotos.length) partes.push(fotos.length === 1 ? 'tu foto' : `tus ${fotos.length} fotos`);
      await this.bot(`Ya tienes tu diseño: ${unir(partes)}. ¿Lo usamos?`, {
        imagenes: [
          ...elegidos.map((t) => miniatura(t)),
          ...(probador?.imagen ? [probador.imagen] : []),
          ...fotos,
        ].slice(0, 6),
      });
      this.mostrar('diseno-elegido');
      return;
    }
    await this.bot('¿Qué diseño te quieres hacer?');
    this.mostrar('diseno');
  }

  protected async usarDisenoElegido(): Promise<void> {
    this.yo('Sí, con ese');
    await this.preguntarDia();
  }

  protected async cambiarDiseno(): Promise<void> {
    this.yo('Quiero cambiarlo');
    await this.bot('Va. ¿Cómo lo quieres elegir?');
    this.mostrar('diseno');
  }

  protected async verCatalogo(): Promise<void> {
    this.yo('Elegir del catálogo');
    await this.bot('Toca los que te gusten y luego "Listo".');
    this.mostrar('catalogo');
  }

  protected async catalogoListo(): Promise<void> {
    const elegidos = this.seleccion.trabajos();
    this.yo(
      elegidos.length ? elegidos.map((t) => t.titulo).join(', ') : 'Mejor lo platico con Ivonne',
      elegidos.map((t) => miniatura(t)),
    );
    await this.preguntarDia();
  }

  /** Lleva al catálogo completo; el chat conserva lo elegido. */
  protected irAlCatalogo(): void {
    this.cerrar();
    void this.router.navigate(['/'], { fragment: 'catalogo' });
  }

  protected async conFoto(): Promise<void> {
    this.yo('Tengo una foto');
    await this.bot(
      this.fotos().length
        ? 'Estas son tus fotos. Puedes agregar otra o seguir.'
        : 'Súbela y Ivonne la verá con tu cita. Puede ser captura de Instagram o Pinterest.',
    );
    this.mostrar('foto');
  }

  protected async subirFoto(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const archivos = [...(input.files ?? [])];
    input.value = '';
    for (const a of archivos.slice(0, MAX_FOTOS_CITA - this.fotos().length)) {
      try {
        await this.fotosCita.agregar(a);
      } catch {
        await this.bot('No pude abrir esa imagen. Prueba con otra foto.', { error: true });
      }
    }
  }

  protected quitarFoto(i: number): void {
    this.fotosCita.quitar(i);
  }

  protected async fotosListas(): Promise<void> {
    const n = this.fotos().length;
    this.yo(n === 1 ? 'Esta es mi foto' : `Estas son mis ${n} fotos`, this.fotos());
    await this.preguntarDia();
  }

  protected async sinDiseno(): Promise<void> {
    this.yo('Lo platico con Ivonne');
    await this.preguntarDia();
  }

  private async preguntarDia(texto = '¿Qué día te queda?'): Promise<void> {
    const disp = this.agenda.disponibilidad();
    if (!disp) {
      await this.bot('Ahora no puedo ver la agenda. Escríbele a Ivonne por WhatsApp.');
      this.paso.set('whatsapp');
      return;
    }
    const ahora = new Date();
    const hoy = relojEstudio(ahora, disp.agenda.zonaHoraria).fecha;
    this.hoy = claveFecha(hoy);
    this.manana = claveFecha(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1));
    const dias = generarSemanas(ahora, disp.agenda, disp.ocupacion)
      .flatMap((s) => s.dias)
      .filter((d) => d.horas.length > 0);
    this.dias.set(dias);
    if (dias.length === 0) {
      await this.bot(
        'Por ahora la agenda está llena. Escríbele a Ivonne por WhatsApp y te busca un espacio.',
      );
      this.paso.set('whatsapp');
      return;
    }
    await this.bot(texto);
    this.mostrar('dia');
  }

  protected masDias(): void {
    this.todosLosDias.set(true);
  }

  protected async elegirDia(d: DiaAgenda): Promise<void> {
    this.dia.set(d);
    this.yo(capitalizar(formatoDia(d.fecha)));
    await this.bot(
      d.horas.length === 1
        ? `Ese día me queda una hora libre:`
        : '¿A qué hora? Estas son las que siguen libres:',
    );
    this.mostrar('hora');
  }

  protected async otroDia(): Promise<void> {
    this.yo('Otro día');
    await this.preguntarDia('Claro. ¿Qué otro día?');
  }

  protected async elegirHora(h: string): Promise<void> {
    this.hora.set(h);
    this.yo(formatoHora(h));
    if (this.nombre().trim() && this.telefono().replace(/\D/g, '').length >= 10) {
      await this.bot(
        `¿La aparto a nombre de ${this.nombre().trim()}, con el WhatsApp ${this.telefono().trim()}?`,
      );
      this.mostrar('contacto-guardado');
      return;
    }
    await this.pedirNombre();
  }

  protected async contactoCorrecto(): Promise<void> {
    this.yo('Sí');
    await this.confirmar();
  }

  protected async otroContacto(): Promise<void> {
    this.yo('Usar otros datos');
    this.nombre.set('');
    this.telefono.set('');
    await this.pedirNombre();
  }

  private async pedirNombre(): Promise<void> {
    await this.bot('¿A nombre de quién la aparto?');
    this.mostrar('nombre');
  }

  protected async enviarCampo(e: Event): Promise<void> {
    e.preventDefault();
    const valor = (this.campo()?.nativeElement.value ?? '').trim();
    if (this.paso() === 'nombre') {
      if (!valor) return;
      this.nombre.set(valor.slice(0, 80));
      this.yo(this.nombre());
      if (this.telefono().replace(/\D/g, '').length >= 10) {
        await this.confirmar();
        return;
      }
      await this.bot('¿Y tu WhatsApp? Ahí te confirma Ivonne.');
      this.mostrar('telefono');
      return;
    }
    if (this.paso() === 'telefono') {
      if (!valor) return;
      this.yo(valor);
      if (valor.replace(/\D/g, '').length < 10) {
        await this.bot('Escríbelo con lada, son 10 dígitos. Por ejemplo: 33 1234 5678.', {
          error: true,
        });
        this.mostrar('telefono');
        return;
      }
      this.telefono.set(valor.slice(0, 20));
      await this.confirmar();
    }
  }

  private async confirmar(): Promise<void> {
    const d = this.dia();
    const h = this.hora();
    if (!d || !h) return this.preguntarDia();
    const diseno = this.descripcionDiseno();
    await this.bot('Revisa que todo esté bien:', {
      resumen: [
        { etiqueta: 'Día', valor: capitalizar(formatoDia(d.fecha)) },
        { etiqueta: 'Hora', valor: formatoHora(h) },
        { etiqueta: 'Diseño', valor: diseno },
        { etiqueta: 'Nombre', valor: this.nombre().trim() },
        { etiqueta: 'WhatsApp', valor: this.telefono().trim() },
      ],
    });
    this.mostrar('confirmar');
  }

  protected async cambiarHorario(): Promise<void> {
    this.yo('Cambiar día u hora');
    await this.preguntarDia('Va. ¿Qué día te queda?');
  }

  protected async apartar(): Promise<void> {
    const d = this.dia();
    const h = this.hora();
    if (!d || !h) return;
    this.yo('Apartar mi cita');
    this.paso.set('espera');
    this.escribiendo.set(true);
    const disenos = this.seleccion.trabajos();
    const fotos = this.fotos();
    const probador = this.probador();
    try {
      const {
        cita,
        fotosFallidas = 0,
        avisos,
      } = await this.agenda.apartar({
        nombre: this.nombre().trim(),
        telefono: this.telefono().trim(),
        fecha: d.clave,
        hora: h,
        nota: '',
        disenos: disenos.map((t) => t.id),
        probador: probador?.diseno ?? null,
        fotos,
        sitio: '',
      });
      guardarContacto({ nombre: this.nombre(), telefono: this.telefono() });
      this.urlAviso.set(
        whatsappUrl(
          mensajeAvisoCita({
            id: cita.id,
            nombre: this.nombre(),
            fecha: fechaDeClave(cita.fecha),
            hora: cita.hora,
            disenos,
            probador: probador?.descripcion ?? null,
            fotos: fotos.length - fotosFallidas,
            fotosFallidas,
          }),
        ),
      );
      this.avisos.preparar(cita.id, avisos);
      this.calendario.set(enlaceCalendario(cita.fecha, cita.hora));
      this.seleccion.vaciar();
      this.fotosCita.vaciar();
      this.quitarProbador();
      void this.agenda.cargar();
      this.escribiendo.set(false);
      const primer = this.nombre().trim().split(/\s+/)[0];
      await this.bot(
        `¡Listo, ${primer}! Tu cita quedó apartada para el ${formatoDia(fechaDeClave(cita.fecha))} ${conPunto(aLas(cita.hora))} Ivonne te confirma por WhatsApp.`,
        { exito: true },
      );
      if (fotosFallidas > 0) {
        await this.bot(
          fotosFallidas === 1
            ? 'Una foto no se pudo guardar; mándasela a Ivonne por WhatsApp.'
            : `${fotosFallidas} fotos no se pudieron guardar; mándaselas a Ivonne por WhatsApp.`,
          { error: true },
        );
      }
      this.mostrar('lista');
    } catch (e) {
      this.escribiendo.set(false);
      await this.errorAlApartar(e);
    }
  }

  private async errorAlApartar(e: unknown): Promise<void> {
    const cuerpo =
      e instanceof HttpErrorResponse
        ? ((e.error ?? {}) as {
            message?: string;
            errores?: Record<string, string>;
            ocupado?: boolean;
          })
        : {};
    if (cuerpo.ocupado) {
      await this.agenda.cargar();
      await this.preguntarDia('Uy, esa hora se acaba de ocupar. Elige otro horario:');
      return;
    }
    if (e instanceof HttpErrorResponse && e.status === 422 && cuerpo.errores) {
      const { nombre, telefono, fecha, hora } = cuerpo.errores;
      if (nombre) {
        await this.bot(nombre, { error: true });
        await this.pedirNombre();
      } else if (telefono) {
        await this.bot(telefono, { error: true });
        this.mostrar('telefono');
      } else {
        await this.bot(hora ?? fecha ?? cuerpo.message ?? 'Revisa el horario.', { error: true });
        await this.agenda.cargar();
        await this.preguntarDia('Elige otro horario:');
      }
      return;
    }
    await this.bot(
      e instanceof HttpErrorResponse && e.status === 429 && cuerpo.message
        ? cuerpo.message
        : e instanceof HttpErrorResponse && e.status === 0
          ? 'No hay conexión. Revisa tu internet e intenta de nuevo.'
          : 'No se pudo apartar la cita. Intenta de nuevo o escríbele a Ivonne por WhatsApp.',
      { error: true },
    );
    this.mostrar('confirmar');
  }

  protected async activarAvisos(): Promise<void> {
    await this.avisos.activar();
    const estado = this.avisos.estado();
    if (estado === 'activo') {
      await this.bot(
        'Avisos activados. Te llegan a este teléfono cuando Ivonne confirme o cambie tu cita, un día antes y dos horas antes.',
      );
    } else if (estado === 'bloqueado') {
      await this.bot('Tu navegador bloqueó los avisos. Puedes agregar la cita a tu calendario.');
    } else if (estado === 'error') {
      await this.bot('No se pudieron activar los avisos. Intenta de nuevo.', { error: true });
    }
  }

  protected async otraCita(): Promise<void> {
    await this.empezar();
  }

  // ---------- Apoyo ----------

  protected etiquetaDia(d: DiaAgenda): { arriba: string; abajo: string } {
    const dia = d.fecha.getDate();
    const mes = fmtMes.format(d.fecha).replace('.', '');
    if (d.clave === this.hoy) return { arriba: 'Hoy', abajo: `${dia} ${mes}` };
    if (d.clave === this.manana) return { arriba: 'Mañana', abajo: `${dia} ${mes}` };
    return {
      arriba: capitalizar(fmtSemana.format(d.fecha).replace('.', '')),
      abajo: `${dia} ${mes}`,
    };
  }

  /** El isotipo va junto al último mensaje de cada grupo del chat, como en WhatsApp. */
  protected conAvatar(i: number): boolean {
    const lista = this.mensajes();
    return lista[i]?.de === 'bot' && (lista[i + 1]?.de ?? 'yo') !== 'bot';
  }

  protected miniatura(t: Trabajo): string {
    return miniatura(t);
  }

  private descripcionDiseno(): string {
    const partes: string[] = [];
    const elegidos = this.seleccion.trabajos();
    if (elegidos.length) partes.push(elegidos.map((t) => t.titulo).join(', '));
    if (this.probador()) partes.push('el que armaste en 3D');
    const n = this.fotos().length;
    if (n) partes.push(n === 1 ? 'tu foto' : `${n} fotos`);
    return partes.length ? capitalizar(unir(partes)) : 'Lo platicas con Ivonne';
  }

  private leerProbador(): void {
    try {
      this.probador.set(leerParaAgenda(sessionStorage.getItem(CLAVE_PROBADOR)));
    } catch {
      this.probador.set(null);
    }
  }

  private quitarProbador(): void {
    this.probador.set(null);
    try {
      sessionStorage.removeItem(CLAVE_PROBADOR);
    } catch {
      /* sin almacenamiento */
    }
  }

  private agregar(m: Omit<Mensaje, 'id'>): void {
    this.mensajes.update((l) => [...l, { ...m, id: this.siguienteId++ }]);
    this.bajar();
  }

  private yo(texto: string, imagenes?: readonly string[]): void {
    this.paso.set('espera');
    this.agregar({ de: 'yo', texto, ...(imagenes?.length ? { imagenes } : {}) });
  }

  /** Mensaje del chat, con un instante de "escribiendo…" para que se lea como conversación. */
  private async bot(
    texto: string,
    extra: Partial<Omit<Mensaje, 'id' | 'de' | 'texto'>> = {},
  ): Promise<void> {
    this.paso.set('espera');
    this.escribiendo.set(true);
    this.bajar();
    await esperar(this.reduceMovimiento ? 0 : Math.min(900, 280 + texto.length * 6));
    this.escribiendo.set(false);
    this.agregar({ de: 'bot', texto, ...extra });
  }

  private mostrar(paso: Paso): void {
    this.paso.set(paso);
    this.bajar();
    this.enfocar();
  }

  private bajar(): void {
    afterNextRender(
      () => {
        const el = this.lista().nativeElement;
        el.scrollTo({ top: el.scrollHeight, behavior: this.reduceMovimiento ? 'auto' : 'smooth' });
      },
      { injector: this.injector },
    );
  }

  /** El foco va al campo de texto o a la primera opción, para seguir con el teclado. */
  private enfocar(): void {
    afterNextRender(
      () => {
        if (!this.dialogo().nativeElement.open) return;
        const destino =
          this.campo()?.nativeElement ??
          (this.conTeclado
            ? this.acciones()?.nativeElement.querySelector<HTMLElement>('button, a, input')
            : null);
        destino?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}

function miniatura(t: Trabajo): string {
  return `${t.imagen.base}-480.webp`;
}

/** '9:00 a. m.' ya termina en punto; no se agrega otro. */
function conPunto(texto: string): string {
  return texto.endsWith('.') ? texto : `${texto}.`;
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** ['a', 'b', 'c'] → 'a, b y c' */
function unir(partes: readonly string[]): string {
  return partes.length <= 1
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}
