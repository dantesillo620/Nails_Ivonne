import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Imagen } from '../data/trabajos';

/**
 * Imagen responsiva del catálogo: srcset WebP, dimensiones reales para evitar
 * saltos de contenido y carga diferida salvo que se marque como prioritaria.
 *
 * Si al cargar la app la foto todavía no llega, aparece con un fundido sobre un fondo suave
 * en vez de "pintarse" de golpe. El HTML prerenderizado nunca la oculta.
 */
@Component({
  selector: 'app-foto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.esperando]': 'esperando()' },
  template: `
    <img
      [src]="src()"
      [attr.srcset]="srcset()"
      [attr.sizes]="sizes()"
      [width]="imagen().width"
      [height]="imagen().height"
      [alt]="alt()"
      [attr.loading]="prioridad() ? 'eager' : 'lazy'"
      [attr.fetchpriority]="prioridad() ? 'high' : null"
      decoding="async"
      (load)="esperando.set(false)"
      (error)="esperando.set(false)"
    />
  `,
  styles: `
    :host {
      display: block;
      background: var(--rosa-tenue);
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: var(--foto-fit, cover);
      object-position: var(--foto-pos, center);
      transition: opacity 600ms var(--ease-out);
    }
    :host(.esperando) img {
      opacity: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      img {
        transition: none;
      }
    }
  `,
})
export class Foto {
  readonly imagen = input.required<Imagen>();
  readonly alt = input.required<string>();
  /** Valor del atributo sizes (cuánto ocupa la imagen en pantalla). */
  readonly sizes = input('100vw');
  /** true para la imagen principal de la portada. */
  readonly prioridad = input(false);

  protected readonly esperando = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      const img = host.querySelector('img');
      if (img && !img.complete) this.esperando.set(true);
    });
  }

  protected readonly srcset = computed(() => {
    const { base, widths } = this.imagen();
    return widths.map((w) => `${base}-${w}.webp ${w}w`).join(', ');
  });

  protected readonly src = computed(() => {
    const { base, widths } = this.imagen();
    const w = widths.find((x) => x >= 960) ?? widths[widths.length - 1];
    return `${base}-${w}.webp`;
  });
}
