import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';

/**
 * Destellos flotantes: posición (%), tamaño (px), retraso (s) y duración (s). Fijos para que
 * no salten entre el HTML prerenderizado y la app.
 */
const DESTELLOS = [
  { x: 4, y: 48, t: 9, d: -6, v: 11 },
  { x: 8, y: 22, t: 16, d: 0, v: 9 },
  { x: 14, y: 90, t: 10, d: -2, v: 12 },
  { x: 22, y: 78, t: 11, d: -3, v: 9 },
  { x: 28, y: 36, t: 8, d: -8, v: 10 },
  { x: 38, y: 12, t: 10, d: -7, v: 9 },
  { x: 46, y: 88, t: 13, d: -4.5, v: 11 },
  { x: 50, y: 44, t: 7, d: -10, v: 13 },
  { x: 57, y: 64, t: 14, d: -1.5, v: 9 },
  { x: 64, y: 8, t: 9, d: -5.5, v: 12 },
  { x: 71, y: 28, t: 10, d: -5, v: 9 },
  { x: 78, y: 54, t: 12, d: -9.5, v: 10 },
  { x: 86, y: 82, t: 13, d: -9, v: 9 },
  { x: 90, y: 14, t: 11, d: -2.5, v: 11 },
  { x: 93, y: 40, t: 9, d: -4, v: 9 },
  { x: 97, y: 66, t: 8, d: -7.5, v: 12 },
];

/**
 * Fondo animado y decorativo para las secciones de color plano: manchas de color que se
 * mueven despacio y destellos dorados que flotan.
 *
 * Va como primer hijo de un <section>; los estilos globales (styles.scss) lo ponen detrás
 * del contenido. Se pausa cuando la sección no está en pantalla y se queda quieto con
 * "reducir movimiento". Los lectores de pantalla lo ignoran.
 */
@Component({
  selector: 'app-fondo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class.rosa]': "tono() === 'rosa'",
    '[class.pausado]': '!visible()',
  },
  template: `
    <span class="mancha uno"></span>
    <span class="mancha dos"></span>
    <span class="mancha tres"></span>
    @for (d of destellos; track $index) {
      <svg
        class="destello"
        viewBox="0 0 24 24"
        [style.left.%]="d.x"
        [style.top.%]="d.y"
        [style.width.px]="d.t"
        [style.height.px]="d.t"
        [style.animation-delay.s]="d.d"
        [style.animation-duration.s]="d.v"
      >
        <path
          d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"
        />
      </svg>
    }
  `,
  styles: `
    :host {
      --c1: rgb(250 201 214 / 0.42);
      --c2: rgb(251 221 230 / 0.7);
      --c3: rgb(250 201 214 / 0.3);
      --orilla: var(--blanco);

      position: absolute;
      inset: 0;
      z-index: -1;
      overflow: hidden;
      pointer-events: none;
    }

    :host(.rosa) {
      --c1: rgb(255 255 255 / 0.8);
      --c2: rgb(250 201 214 / 0.7);
      --c3: rgb(255 255 255 / 0.6);
      --orilla: var(--rosa-claro);
    }

    /* Las manchas se desvanecen arriba y abajo: entre dos secciones blancas no se ve el corte. */
    :host::before,
    :host::after {
      content: '';
      position: absolute;
      z-index: 1;
      inset-inline: 0;
      height: min(11rem, 30%);
    }

    :host::before {
      top: 0;
      background: linear-gradient(var(--orilla), transparent);
    }

    :host::after {
      bottom: 0;
      background: linear-gradient(transparent, var(--orilla));
    }

    /* Manchas: degradados radiales (sin filtro de desenfoque, que cuesta en el teléfono). */
    .mancha {
      position: absolute;
      border-radius: 50%;
      will-change: transform;
      animation: deriva 26s ease-in-out infinite alternate;
    }

    .uno {
      top: -18%;
      left: -12%;
      width: min(70vw, 760px);
      aspect-ratio: 1;
      background: radial-gradient(closest-side, var(--c1), transparent);
    }

    .dos {
      right: -15%;
      top: 25%;
      width: min(60vw, 640px);
      aspect-ratio: 1;
      background: radial-gradient(closest-side, var(--c2), transparent);
      animation-duration: 32s;
      animation-direction: alternate-reverse;
    }

    .tres {
      left: 30%;
      bottom: -25%;
      width: min(55vw, 560px);
      aspect-ratio: 1;
      background: radial-gradient(closest-side, var(--c3), transparent);
      animation-duration: 38s;
      animation-delay: -12s;
    }

    @keyframes deriva {
      0% {
        transform: translate(0, 0) scale(1);
      }
      50% {
        transform: translate(6vw, 4vh) scale(1.12);
      }
      100% {
        transform: translate(-4vw, 8vh) scale(0.94);
      }
    }

    .destello {
      position: absolute;
      z-index: 2;
      fill: var(--dorado);
      opacity: 0;
      animation: flotar 9s ease-in-out infinite;
    }

    @keyframes flotar {
      0% {
        opacity: 0;
        transform: translateY(14px) scale(0.5) rotate(0deg);
      }
      25%,
      65% {
        opacity: 0.85;
      }
      50% {
        transform: translateY(-10px) scale(1) rotate(45deg);
      }
      100% {
        opacity: 0;
        transform: translateY(-34px) scale(0.6) rotate(90deg);
      }
    }

    :host(.pausado) .mancha,
    :host(.pausado) .destello {
      animation-play-state: paused;
    }

    @media (prefers-reduced-motion: reduce) {
      .mancha,
      .destello {
        animation: none;
      }

      .destello {
        opacity: 0.5;
      }
    }
  `,
})
export class Fondo {
  /** 'claro' para secciones blancas; 'rosa' para las de fondo rosa. */
  readonly tono = input<'claro' | 'rosa'>('claro');

  protected readonly destellos = DESTELLOS;
  protected readonly visible = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const seccion = host.parentElement;
      if (!seccion) return;

      // Fuera de pantalla no se anima: ahorra batería en el teléfono.
      const observador = new IntersectionObserver(([e]) => this.visible.set(e.isIntersecting));
      observador.observe(seccion);
      destroyRef.onDestroy(() => observador.disconnect());
    });
  }
}
