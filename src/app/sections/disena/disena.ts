import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { INSPIRACIONES } from '../../pages/probador/opciones';
import { Reveal } from '../../shared/reveal';
import { Fondo } from '../../shared/fondo';

/** Diseños del catálogo que se van turnando en el abanico. */
const MUESTRAS = ['NI-10', 'NI-02', 'NI-18', 'NI-21', 'NI-34', 'NI-36', 'NI-22']
  .map((id) => INSPIRACIONES.find((i) => i.id === id))
  .filter((i) => !!i);

/**
 * Invitación al probador (/disena) en la página de inicio: un abanico de uñas que cambia
 * de diseño cada pocos segundos (solo mientras está a la vista y si no se pidió reducir
 * el movimiento). El abanico se dibuja en el navegador; el HTML prerenderizado muestra
 * el fondo y el texto.
 */
@Component({
  selector: 'app-disena',
  imports: [RouterLink, Reveal, Fondo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './disena.html',
  styleUrl: './disena.scss',
})
export class Disena {
  protected readonly imagenes = signal<{ id: string; src: string }[]>([]);
  protected readonly actual = signal(0);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      let reloj: ReturnType<typeof setInterval> | undefined;
      const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

      const observer = new IntersectionObserver(
        async ([e]) => {
          if (e.isIntersecting && !this.imagenes().length) {
            // Se dibujan la primera vez que la sección se acerca a la pantalla.
            const { abanico } = await import('../../pages/probador/vista-previa');
            this.imagenes.set(
              MUESTRAS.map((m) => ({ id: m.id, src: abanico(m.diseno, 720, 440).toDataURL() })),
            );
          }
          clearInterval(reloj);
          if (e.isIntersecting && !quieto) {
            reloj = setInterval(() => this.actual.update((i) => (i + 1) % MUESTRAS.length), 3200);
          }
        },
        { rootMargin: '200px 0px' },
      );
      observer.observe(host);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        clearInterval(reloj);
      });
    });
  }
}
