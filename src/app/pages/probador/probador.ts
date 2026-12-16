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
import { Router } from '@angular/router';
import { contorno } from './contorno';
import {
  ACABADOS,
  ACENTOS,
  ARREGLOS,
  COLORES,
  DEDOS,
  DISENO_INICIAL,
  DONDE_PEDRERIA,
  ESTILOS,
  ESTILOS_ACENTO,
  FORMAS,
  INSPIRACIONES,
  LARGOS,
  PEDRERIAS,
  describir,
  esMetalico,
  leerDiseno,
  nombreColor,
  resumen,
  type Dedo,
  type Diseno,
  type EstiloAcento,
  type Vista,
} from './opciones';
import { pintar } from './pintura';
import type { Probador as Escena } from './escena';
import { Mano } from './mano/mano';

/** Diseño en curso, para no perderlo al recargar. */
const CLAVE_DISENO = 'nails-ivonne:probador-diseno';
/** Descripción que la agenda pone en los comentarios de la cita (ver Agenda). */
export const CLAVE_PARA_AGENDA = 'nails-ivonne:probador';

/** Silueta de cada forma (para los botones), calculada con la misma geometría del 3D. */
function silueta(forma: (typeof FORMAS)[number]['valor']): string {
  const c = contorno(forma, 'medio', 'medio');
  const escala = 40 / c.largo;
  const pasos = 48;
  const lado: string[] = [];
  for (let i = 0; i <= pasos; i++) {
    const y = (i / pasos) * c.largo;
    lado.push(`${(12 + c.medioAncho(y) * escala).toFixed(2)},${(42 - y * escala).toFixed(2)}`);
  }
  const otro = lado.map((p) => {
    const [x, y] = p.split(',').map(Number);
    return `${(24 - x).toFixed(2)},${y.toFixed(2)}`;
  });
  return `M${lado.join('L')}L${otro.reverse().join('L')}Z`;
}

/** Muestra pequeña de un estilo con los colores elegidos (misma pintura que el 3D). */
function muestra(estilo: EstiloAcento, color: string, color2: string, silueta: Path2D): string {
  const c = contorno('redonda', 'medio', 'medio');
  const especial: Partial<Record<EstiloAcento, [string, boolean]>> = {
    secundario: [color2, false],
    glitter: ['#c9a55a', true],
    cromo: ['#d9d9df', false],
  };
  const [base, glitter] = especial[estilo] ?? [color, false];
  const lienzos = pintar(c, {
    estilo:
      estilo in especial
        ? 'liso'
        : (estilo as Exclude<EstiloAcento, 'secundario' | 'glitter' | 'cromo'>),
    color: base,
    color2,
    metalico: esMetalico(color2),
    glitter,
    semilla: 7,
  });
  const lienzo = document.createElement('canvas');
  lienzo.width = 48;
  lienzo.height = 88;
  const ctx = lienzo.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.clip(silueta);
  // Mismo encuadre que `silueta()`: 40 de alto, cutícula en y = 42.
  const escala = 40 / c.largo;
  ctx.drawImage(lienzos.color, 12 - (c.ancho / 2) * escala, 2, c.ancho * escala, 40);
  if (estilo === 'cromo') {
    const brillo = ctx.createLinearGradient(0, 0, 24, 44);
    brillo.addColorStop(0.3, 'rgb(255 255 255 / 0)');
    brillo.addColorStop(0.45, 'rgb(255 255 255 / 0.7)');
    brillo.addColorStop(0.6, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = brillo;
    ctx.fillRect(0, 0, 24, 44);
  }
  return lienzo.toDataURL();
}

@Component({
  selector: 'app-probador',
  imports: [Mano],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './probador.html',
  styleUrl: './probador.scss',
})
export default class Probador {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');

  protected readonly formas = FORMAS.map((f) => ({ ...f, silueta: silueta(f.valor) }));
  protected readonly largos = LARGOS;
  protected readonly colores = COLORES;
  protected readonly acabados = ACABADOS;
  protected readonly estilos = ESTILOS;
  protected readonly acentos = ACENTOS;
  protected readonly estilosAcento = ESTILOS_ACENTO;
  protected readonly pedrerias = PEDRERIAS;
  protected readonly dondePedreria = DONDE_PEDRERIA;
  protected readonly arreglos = ARREGLOS;
  protected readonly inspiraciones = INSPIRACIONES;
  protected readonly dedos = DEDOS;
  /** Muestras de cada estilo pintadas con los colores elegidos (solo en el navegador). */
  protected readonly muestras = signal<Partial<Record<EstiloAcento, string>>>({});
  protected readonly inspiracion = signal<string | null>(null);

  protected readonly diseno = signal<Diseno>(DISENO_INICIAL);
  protected readonly vista = signal<Vista>('set');
  protected readonly dedo = signal<Dedo>('medio');
  protected readonly estado = signal<'cargando' | 'listo' | 'sin-3d'>('cargando');

  protected readonly resumen = computed(() => resumen(this.diseno()));
  protected readonly nombreColor = computed(() => nombreColor(this.diseno().color));
  protected readonly nombreColor2 = computed(() => nombreColor(this.diseno().color2));
  protected readonly descripcion = computed(() => describir(this.diseno()));

  private escena: Escena | null = null;
  /** No se guarda nada hasta leer lo guardado (si no, el diseño inicial lo borraría). */
  private restaurado = false;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(async () => {
      this.restaurar();
      const movimiento = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        const { montar } = await import('./escena');
        if (destroyRef.destroyed) return;
        this.escena = montar(
          this.lienzo().nativeElement,
          this.diseno(),
          this.vista(),
          this.dedo(),
          { movimiento },
        );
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
      const v = this.vista();
      const d = this.dedo();
      untracked(() => this.escena?.ver(v, d));
    });

    destroyRef.onDestroy(() => this.escena?.destruir());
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
  protected inspirarse(id: string): void {
    const i = INSPIRACIONES.find((x) => x.id === id);
    if (!i) return;
    this.diseno.set(i.diseno);
    this.inspiracion.set(id);
  }

  /** La agenda recibe la descripción y la pone en los comentarios de la cita. */
  protected agendar(): void {
    try {
      sessionStorage.setItem(CLAVE_PARA_AGENDA, this.descripcion());
    } catch {
      /* sin almacenamiento: se agenda sin la descripción */
    }
    void this.router.navigate(['/'], { fragment: 'agenda' });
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
