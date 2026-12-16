import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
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
  COLORES,
  DEDOS,
  DISENO_INICIAL,
  ESTILOS,
  FORMAS,
  LARGOS,
  describir,
  leerDiseno,
  nombreColor,
  resumen,
  type Dedo,
  type Diseno,
  type Vista,
} from './opciones';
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

@Component({
  selector: 'app-probador',
  imports: [Mano],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './probador.html',
  styleUrl: './probador.scss',
})
export default class Probador {
  private readonly router = inject(Router);
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');

  protected readonly formas = FORMAS.map((f) => ({ ...f, silueta: silueta(f.valor) }));
  protected readonly largos = LARGOS;
  protected readonly colores = COLORES;
  protected readonly acabados = ACABADOS;
  protected readonly estilos = ESTILOS;
  protected readonly acentos = ACENTOS;
  protected readonly dedos = DEDOS;

  protected readonly diseno = signal<Diseno>(DISENO_INICIAL);
  protected readonly vista = signal<Vista>('set');
  protected readonly dedo = signal<Dedo>('medio');
  protected readonly estado = signal<'cargando' | 'listo' | 'sin-3d'>('cargando');

  protected readonly resumen = computed(() => resumen(this.diseno()));
  protected readonly nombreColor = computed(() => nombreColor(this.diseno().color));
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

    effect(() => {
      const v = this.vista();
      const d = this.dedo();
      untracked(() => this.escena?.ver(v, d));
    });

    destroyRef.onDestroy(() => this.escena?.destruir());
  }

  protected cambiar<K extends keyof Diseno>(campo: K, valor: Diseno[K]): void {
    this.diseno.update((d) => (d[campo] === valor ? d : { ...d, [campo]: valor }));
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
