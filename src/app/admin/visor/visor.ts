import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { fechaDeClave, formatoDia, formatoHora } from '../../core/agenda';
import {
  DEDOS,
  describir,
  leerDiseno,
  resumen,
  type Dedo,
  type Vista,
} from '../../pages/probador/opciones';
import type { Probador as Escena } from '../../pages/probador/escena';
import type { CitaPanel } from '../panel-agenda.service';

/** Qué se abre: el diseño del probador, una foto del catálogo o una que mandó la clienta. */
export type QueVer = { tipo: 'probador' } | { tipo: 'foto' | 'referencia'; indice: number };

/**
 * Visor de los diseños de una cita en el panel: las fotos (las que mandó la clienta y las
 * del catálogo) en grande y el
 * diseño del probador en 3D (se puede girar y ver uña por uña). El 3D se descarga solo
 * al abrirlo.
 */
@Component({
  selector: 'app-visor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visor.html',
  styleUrl: './visor.scss',
})
export class Visor {
  readonly cita = input.required<CitaPanel>();
  readonly inicio = input<QueVer>({ tipo: 'probador' });
  readonly cerrar = output<void>();

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');

  protected readonly viendo = signal<QueVer>({ tipo: 'probador' });
  protected readonly vista = signal<Vista>('set');
  protected readonly dedo = signal<Dedo>('anular');
  protected readonly estado3d = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly dedos = DEDOS;

  protected readonly diseno = computed(() => {
    const p = this.cita().probador;
    return p ? leerDiseno(p) : null;
  });
  protected readonly descripcion = computed(() => {
    const d = this.diseno();
    return d ? describir(d).replace('Diseño del probador: ', '') : '';
  });
  protected readonly partes = computed(() => {
    const d = this.diseno();
    return d ? resumen(d) : [];
  });
  protected readonly cuando = computed(() => {
    const c = this.cita();
    return `${formatoDia(fechaDeClave(c.fecha))}, ${formatoHora(c.hora)}`;
  });
  protected readonly foto = computed(() => {
    const v = this.viendo();
    return v.tipo === 'foto' ? (this.cita().disenos[v.indice] ?? null) : null;
  });

  protected readonly referencia = computed(() => {
    const v = this.viendo();
    return v.tipo === 'referencia' ? (this.cita().referencias[v.indice] ?? null) : null;
  });
  protected readonly opciones = computed<QueVer[]>(() => [
    ...this.cita().referencias.map((_, indice) => ({ tipo: 'referencia', indice }) as const),
    ...(this.diseno() ? [{ tipo: 'probador' } as const] : []),
    ...this.cita().disenos.map((_, indice) => ({ tipo: 'foto', indice }) as const),
  ]);

  private escena: Escena | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    effect(() => {
      const inicio = this.inicio();
      untracked(() => {
        this.viendo.set(inicio);
        const d = this.dialogo().nativeElement;
        if (!d.open) d.showModal();
      });
    });

    // El 3D se monta cuando aparece su lienzo y se desmonta al cambiar a una foto.
    effect(() => {
      const lienzo = this.lienzo()?.nativeElement;
      const diseno = this.diseno();
      untracked(() => {
        this.escena?.destruir();
        this.escena = null;
        if (!lienzo || !diseno) return;
        this.estado3d.set('cargando');
        import('../../pages/probador/escena')
          .then(({ montar }) => {
            if (this.lienzo()?.nativeElement !== lienzo) return;
            const movimiento = !matchMedia('(prefers-reduced-motion: reduce)').matches;
            this.escena = montar(lienzo, diseno, this.vista(), this.dedo(), { movimiento });
            this.estado3d.set('listo');
          })
          .catch((e) => {
            console.error('[visor]', e);
            this.estado3d.set('error');
          });
      });
    });

    effect(() => {
      const v = this.vista();
      const d = this.dedo();
      untracked(() => this.escena?.ver(v, d));
    });

    destroyRef.onDestroy(() => this.escena?.destruir());
  }

  protected ver(que: QueVer): void {
    this.viendo.set(que);
  }

  /** Flechas del teclado o botones: recorre probador y fotos. */
  protected mover(paso: number): void {
    const opciones = this.opciones();
    if (opciones.length < 2) return;
    const v = this.viendo();
    const actual = opciones.findIndex(
      (o) =>
        o.tipo === v.tipo &&
        (o.tipo === 'probador' || v.tipo === 'probador' || o.indice === v.indice),
    );
    this.viendo.set(opciones[(actual + paso + opciones.length) % opciones.length]);
  }

  protected teclas(e: KeyboardEvent): void {
    if (e.key === 'ArrowRight') this.mover(1);
    else if (e.key === 'ArrowLeft') this.mover(-1);
  }

  protected srcset(d: CitaPanel['disenos'][number]): string {
    return d.imagen.widths.map((w) => `${d.imagen.base}-${w}.webp ${w}w`).join(', ');
  }

  protected miniatura(d: CitaPanel['disenos'][number]): string {
    return `${d.imagen.base}-${d.imagen.widths[0]}.webp`;
  }

  protected cerrarDialogo(): void {
    this.dialogo().nativeElement.close();
  }
}
