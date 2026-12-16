import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogoService } from '../../core/catalogo.service';
import { whatsappDisenoUrl } from '../../core/contacto';
import { SeleccionService } from '../../core/seleccion.service';
import type { Probador as Escena } from '../../pages/probador/escena';
import { describir, disenoDeTrabajo, type Vista } from '../../pages/probador/opciones';
import { Elegir } from '../elegir/elegir';
import { CLAVE_VOLVER_A, LightboxService } from './lightbox.service';

/**
 * Visor de fotos en un <dialog> modal nativo: el navegador mueve el foco al
 * abrir, deja inerte el resto de la página y cierra con Escape. Al cerrar, el
 * servicio devuelve el foco a la foto que lo abrió.
 *
 * Cada diseño también se puede ver en 3D (una versión aproximada hecha con el
 * probador); Three.js se descarga solo al cambiar a esa vista.
 */
@Component({
  selector: 'app-lightbox',
  imports: [RouterLink, Elegir],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lightbox.html',
  styleUrl: './lightbox.scss',
})
export class Lightbox {
  private readonly lb = inject(LightboxService);
  private readonly catalogo = inject(CatalogoService);
  protected readonly seleccion = inject(SeleccionService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');

  protected readonly trabajo = this.lb.actual;
  protected readonly modo = this.lb.modo;
  protected readonly vista = signal<Vista>('set');
  protected readonly estado3d = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly diseno = computed(() => {
    const t = this.trabajo();
    return t ? disenoDeTrabajo(t) : null;
  });
  protected readonly descripcion3d = computed(() => {
    const d = this.diseno();
    return d ? describir(d).replace('Diseño del probador: ', '') : '';
  });
  protected readonly posicion = computed(() => (this.lb.index() ?? 0) + 1);
  protected readonly total = computed(() => this.lb.items().length);
  protected readonly categoria = computed(() =>
    this.catalogo.nombreCategoria(this.trabajo()?.categoria),
  );
  protected readonly whatsapp = computed(() => {
    const t = this.trabajo();
    return t ? whatsappDisenoUrl(t.titulo, t.id) : null;
  });
  protected readonly srcset = computed(() => {
    const img = this.trabajo()?.imagen;
    return img ? img.widths.map((w) => `${img.base}-${w}.webp ${w}w`).join(', ') : '';
  });
  protected readonly src = computed(() => {
    const img = this.trabajo()?.imagen;
    return img ? `${img.base}-${img.widths[img.widths.length - 1]}.webp` : '';
  });
  protected readonly miniatura = computed(() => {
    const img = this.trabajo()?.imagen;
    return img ? `${img.base}-${img.widths[0]}.webp` : '';
  });

  private swipeX: number | null = null;
  private escena: Escena | null = null;

  constructor() {
    effect(() => {
      const abierto = this.lb.index() !== null;
      const dialog = this.dialog().nativeElement;
      if (abierto && !dialog.open) dialog.showModal();
      if (!abierto && dialog.open) dialog.close();
    });

    // El 3D se monta cuando aparece su lienzo y se desmonta al volver a la foto o cerrar.
    effect(() => {
      const lienzo = this.lienzo()?.nativeElement;
      untracked(() => {
        this.escena?.destruir();
        this.escena = null;
        if (!lienzo) return;
        this.estado3d.set('cargando');
        import('../../pages/probador/escena')
          .then(({ montar }) => {
            const diseno = this.diseno();
            if (this.lienzo()?.nativeElement !== lienzo || !diseno) return;
            const movimiento = !matchMedia('(prefers-reduced-motion: reduce)').matches;
            this.escena = montar(lienzo, diseno, this.vista(), 'anular', { movimiento });
            this.estado3d.set('listo');
          })
          .catch((e) => {
            console.error('[lightbox]', e);
            this.estado3d.set('error');
          });
      });
    });

    // Al pasar a otro diseño con las flechas, el 3D se redibuja sin montarse de nuevo.
    effect(() => {
      const d = this.diseno();
      untracked(() => d && this.escena?.actualizar(d));
    });

    effect(() => {
      const v = this.vista();
      untracked(() => this.escena?.ver(v, 'anular'));
    });

    inject(DestroyRef).onDestroy(() => this.escena?.destruir());
  }

  protected verEn(modo: 'foto' | '3d'): void {
    this.modo.set(modo);
  }

  /** Cierra el diálogo; el evento `close` sincroniza el estado y regresa el foco. */
  protected cerrar(): void {
    this.dialog().nativeElement.close();
  }

  protected alCerrar(): void {
    this.lb.cerrar();
  }

  protected anterior(): void {
    this.lb.anterior();
  }

  protected siguiente(): void {
    this.lb.siguiente();
  }

  protected teclado(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.lb.siguiente();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.lb.anterior();
    }
  }

  /** Clic en el fondo (fuera del contenido) cierra el visor. */
  protected clicFondo(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.cerrar();
  }

  /** El visor solo se abre en el navegador, así que aquí ya se puede preguntar. */
  protected readonly hayCamara =
    typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

  /** Al irse al probador se recuerda el diseño, para regresar a él en el catálogo. */
  protected salir(id: string): void {
    try {
      sessionStorage.setItem(CLAVE_VOLVER_A, id);
    } catch {
      /* sin almacenamiento */
    }
    this.cerrar();
  }

  /** Abre el diseño en el probador; con `vivo`, directo en la cámara. */
  protected desde(id: string, vivo = false): Record<string, string> {
    return vivo ? { desde: id.toLowerCase(), en: 'vivo' } : { desde: id.toLowerCase() };
  }

  protected inicioGesto(event: PointerEvent): void {
    this.swipeX = event.pointerType === 'mouse' ? null : event.clientX;
  }

  protected finGesto(event: PointerEvent): void {
    if (this.swipeX === null) return;
    const dx = event.clientX - this.swipeX;
    this.swipeX = null;
    if (Math.abs(dx) < 50) return;
    if (dx < 0) this.lb.siguiente();
    else this.lb.anterior();
  }
}
