import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CatalogoService } from '../../core/catalogo.service';
import {
  ACABADOS,
  ACENTOS,
  ARREGLOS,
  COLORES,
  DISENO_INICIAL,
  DONDE_PEDRERIA,
  ESTILOS,
  ESTILOS_ACENTO,
  FORMAS,
  LARGOS,
  PEDRERIAS,
  describir,
  disenoDeTrabajo,
  leerDiseno,
  nombreColor,
  type Dedo,
  type Diseno,
  type EstiloAcento,
  type Vista,
  type ParaAgenda,
} from './opciones';
import { muestra, silueta } from './vista-previa';
import type { Probador as Escena } from './escena';
import { Mano } from './mano/mano';
import type { UnasDeFoto } from './referencia/recorte';
import { Referencia } from './referencia/referencia';
import { RutaProbador } from './ruta/ruta';
import { VerDedos, type Cerca } from './ver-dedos/ver-dedos';

/** Diseño en curso, para no perderlo al recargar. */
const CLAVE_DISENO = 'nails-ivonne:probador-diseno';
/** Diseño que la agenda manda con la cita (ver Agenda y `leerParaAgenda`). */
export const CLAVE_PARA_AGENDA = 'nails-ivonne:probador';

type Paso = 'ideas' | 'forma' | 'color' | 'estilo' | 'combinar' | 'piedras';

/** Un grupo de opciones a la vez: así el 3D queda a la vista mientras se elige. */
const PASOS: readonly { valor: Paso; nombre: string }[] = [
  { valor: 'ideas', nombre: 'Ideas' },
  { valor: 'forma', nombre: 'Forma' },
  { valor: 'color', nombre: 'Color' },
  { valor: 'estilo', nombre: 'Estilo' },
  // Oculto por ahora (2026-12-17): se sentía revoltoso. Los diseños de Ideas conservan sus
  // uñas distintas; para volver a mostrarlo basta con descomentar esta línea.
  // { valor: 'combinar', nombre: 'Combinar' },
  { valor: 'piedras', nombre: 'Piedras' },
];

const mirar = (cerca: Cerca): [Vista, Dedo] =>
  cerca === 'todas' ? ['set', 'medio'] : ['una', cerca];

@Component({
  selector: 'app-probador',
  imports: [Mano, Referencia, RutaProbador, VerDedos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './probador.html',
  styleUrl: './probador.scss',
})
export default class Probador {
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly catalogo = inject(CatalogoService);
  /** /disena?desde=ni-25&en=vivo: la cámara en vivo se abre sola con ese diseño. */
  protected readonly enVivo = this.ruta.snapshot.queryParamMap.get('en') === 'vivo';
  /** /disena?foto=cita: abre la foto que ya adjuntó en la agenda. */
  protected readonly fotoDeCita = this.ruta.snapshot.queryParamMap.get('foto') === 'cita';
  /** PRUEBA: /disena?prueba=codigo arma las uñas de la foto con código (ver receta.ts). */
  protected readonly conCodigo = this.ruta.snapshot.queryParamMap.get('prueba') === 'codigo';
  private readonly injector = inject(Injector);
  private readonly mano = viewChild.required(Mano);
  private readonly referencia = viewChild.required(Referencia);
  /** Uñas recortadas de la foto del diseño que trae la clienta. */
  protected readonly unasFoto = signal<UnasDeFoto | null>(null);
  protected readonly usarFoto = signal(true);
  private readonly rejilla = viewChild.required<ElementRef<HTMLElement>>('rejilla');
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');

  protected readonly formas = FORMAS.map((f) => ({ ...f, silueta: silueta(f.valor) }));
  protected readonly largos = LARGOS;
  protected readonly colores = COLORES;
  protected readonly acabados = ACABADOS;
  protected readonly estilos = ESTILOS;
  protected readonly acentos = ACENTOS;
  protected readonly estilosAcento = ESTILOS_ACENTO;
  protected readonly pedrerias = PEDRERIAS;
  /** "En las distintas" solo tiene sentido si hay alguna distinta. */
  protected readonly dondePedreria = computed(() => {
    const { acento, dondePedreria } = this.diseno();
    return DONDE_PEDRERIA.filter(
      (d) => d.valor !== 'acento' || acento !== 'ninguno' || dondePedreria === 'acento',
    );
  });
  protected readonly arreglos = ARREGLOS;
  /** Todo el catálogo: cada diseño tiene su versión para el probador. */
  protected readonly inspiraciones = this.catalogo.trabajos;
  protected readonly pasos = PASOS;
  protected readonly paso = signal<Paso>('ideas');
  protected readonly siguiente = computed(
    () => PASOS[PASOS.findIndex((p) => p.valor === this.paso()) + 1] ?? null,
  );
  /** Muestras de cada estilo pintadas con los colores elegidos (solo en el navegador). */
  protected readonly muestras = signal<Partial<Record<EstiloAcento, string>>>({});
  protected readonly inspiracion = signal<string | null>(null);

  protected readonly diseno = signal<Diseno>(DISENO_INICIAL);
  protected readonly cerca = signal<Cerca>('todas');
  protected readonly estado = signal<'cargando' | 'listo' | 'sin-3d'>('cargando');

  protected readonly nombreColor = computed(() => nombreColor(this.diseno().color));
  protected readonly nombreColor2 = computed(() => nombreColor(this.diseno().color2));
  protected readonly ayudaColor2 = computed(() => {
    const { estilo, acento } = this.diseno();
    return estilo === 'liso' && acento === 'ninguno'
      ? 'Se nota al elegir puntas, dibujos o una uña distinta.'
      : 'Para puntas, dibujos y uñas distintas.';
  });
  protected readonly descripcion = computed(() => describir(this.diseno()));

  private escena: Escena | null = null;
  /** No se guarda nada hasta leer lo guardado (si no, el diseño inicial lo borraría). */
  private restaurado = false;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(async () => {
      this.restaurar();
      void this.desdeElCatalogo();
      const movimiento = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        const { montar } = await import('./escena');
        if (destroyRef.destroyed) return;
        this.escena = montar(this.lienzo().nativeElement, this.diseno(), ...mirar(this.cerca()), {
          movimiento,
          aire: 1.35,
        });
        this.estado.set('listo');
      } catch (e) {
        console.error('[probador]', e);
        this.estado.set('sin-3d');
      }
    });

    effect(() => {
      const d = this.diseno();
      untracked(() => {
        this.escena?.actualizar(d);
        if (!this.restaurado) return;
        try {
          localStorage.setItem(CLAVE_DISENO, JSON.stringify(d));
        } catch {
          /* sin almacenamiento */
        }
      });
    });

    // Las muestras de los estilos se repintan solo cuando cambian los colores.
    const colores = computed(() => [this.diseno().color, this.diseno().color2] as const, {
      equal: (a, b) => a[0] === b[0] && a[1] === b[1],
    });
    afterNextRender(() => {
      const forma = new Path2D(silueta('redonda'));
      effect(
        () => {
          const [color, color2] = colores();
          const lista: Partial<Record<EstiloAcento, string>> = {};
          for (const { valor } of ESTILOS_ACENTO)
            lista[valor] = muestra(valor, color, color2, forma);
          lista.liso = muestra('liso', color, color2, forma);
          this.muestras.set(lista);
        },
        { injector: this.injector },
      );
    });

    effect(() => {
      const mirada = mirar(this.cerca());
      untracked(() => this.escena?.ver(...mirada));
    });

    destroyRef.onDestroy(() => this.escena?.destruir());
  }

  /** Cambia de paso y, si ya se había bajado, sube al inicio de las opciones. */
  protected irAPaso(paso: Paso): void {
    this.paso.set(paso);
    const rejilla = this.rejilla().nativeElement;
    const tope = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    if (rejilla.getBoundingClientRect().top < tope) rejilla.scrollIntoView({ block: 'start' });
  }

  protected cambiar<K extends keyof Diseno>(campo: K, valor: Diseno[K]): void {
    this.inspiracion.set(null);
    this.diseno.update((d) => {
      if (d[campo] === valor) return d;
      const nuevo = { ...d, [campo]: valor };
      // Al elegir pedrería "en las de acento" sin acento, se marca el anular.
      if (campo === 'dondePedreria' && valor === 'acento' && d.acento === 'ninguno') {
        nuevo.acento = 'anular';
      }
      return nuevo;
    });
  }

  /** Parte de un diseño del catálogo. */
  protected inspirarse(id: string): boolean {
    const t = this.catalogo.buscar(id);
    if (!t) return false;
    this.diseno.set(disenoDeTrabajo(t));
    this.inspiracion.set(t.id);
    return true;
  }

  /**
   * /disena?desde=ni-25 (el botón "Personalizar" del catálogo): empieza con ese diseño.
   * Si es nuevo y no viene en la copia de compilación, espera el catálogo fresco.
   */
  private async desdeElCatalogo(): Promise<void> {
    const actualizar = this.catalogo.actualizar();
    const id = this.ruta.snapshot.queryParamMap.get('desde');
    if (!id) return;
    if (!this.inspirarse(id)) {
      await actualizar;
      if (!this.inspirarse(id)) return;
    }
    // Centra el diseño en el carrusel sin mover la página (con "en vivo" se baja a la cámara).
    afterNextRender(
      () => {
        const boton = document.querySelector<HTMLElement>('.inspiracion [aria-pressed="true"]');
        const carrusel = boton?.parentElement;
        if (!boton || !carrusel) return;
        const b = boton.getBoundingClientRect();
        const c = carrusel.getBoundingClientRect();
        carrusel.scrollLeft += b.left - c.left - (c.width - b.width) / 2;
      },
      { injector: this.injector },
    );
  }

  /** La agenda recibe el diseño (y una foto de la vista 3D) y lo manda con la cita. */
  protected agendar(): void {
    let imagen: string | null = null;
    try {
      imagen = this.escena?.foto(480) ?? null;
    } catch {
      /* sin imagen: la agenda la dibuja en 2D */
    }
    const paraAgenda: ParaAgenda = {
      diseno: this.diseno(),
      descripcion: this.descripcion(),
      imagen,
    };
    try {
      sessionStorage.setItem(CLAVE_PARA_AGENDA, JSON.stringify(paraAgenda));
    } catch {
      /* sin almacenamiento: se agenda sin el diseño */
    }
    this.irAAgenda();
  }

  protected irAAgenda(): void {
    void this.router.navigate(['/'], { fragment: 'agenda' });
  }

  /** Desde "Pruébalo en tu mano": se agenda con lo que se está probando. */
  protected agendarLoProbado(): void {
    if (!this.unasFoto() || !this.usarFoto()) {
      this.agendar();
      return;
    }
    this.referencia().adjuntar();
    this.irAAgenda();
  }

  /** "Verlas en mi mano": baja a la cámara y la enciende con las uñas de la foto. */
  protected probarFoto(): void {
    this.usarFoto.set(true);
    document.getElementById('mano')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.mano().abrir();
  }

  /** El enlace a la sección de la foto (la página no usa el ancla del router). */
  protected irAMano(event: Event): void {
    event.preventDefault();
    document.getElementById('mano')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected reiniciar(): void {
    this.diseno.set(DISENO_INICIAL);
    this.inspiracion.set(null);
  }

  private restaurar(): void {
    this.restaurado = true;
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE_DISENO) ?? 'null');
      if (guardado && typeof guardado === 'object') this.diseno.set(leerDiseno(guardado));
    } catch {
      /* dato inválido o sin almacenamiento */
    }
  }
}
