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

/** Destellos flotantes: posición (%), tamaño (px) y retraso (s), fijos para que no salten. */
const DESTELLOS = [
  { x: 8, y: 22, t: 16, d: 0 },
  { x: 22, y: 78, t: 11, d: -3 },
  { x: 38, y: 12, t: 10, d: -7 },
  { x: 57, y: 64, t: 14, d: -1.5 },
  { x: 71, y: 28, t: 10, d: -5 },
  { x: 86, y: 82, t: 13, d: -9 },
  { x: 93, y: 40, t: 9, d: -4 },
];

/**
 * Fondo animado y decorativo para las secciones de color plano: manchas de color que se
 * mueven despacio, destellos dorados que flotan y, con mouse, un brillo que lo sigue.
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
    '[class.oscuro]': "tono() === 'oscuro'",
    '[class.pausado]': '!visible()',
  },
  template: `
    <span class="mancha uno"></span>
    <span class="mancha dos"></span>
    <span class="mancha tres"></span>
    <span class="luz"></span>
    @for (d of destellos; track $index) {
      <svg
        class="destello"
        viewBox="0 0 24 24"
        [style.left.%]="d.x"
        [style.top.%]="d.y"
        [style.width.px]="d.t"
        [style.height.px]="d.t"
        [style.animation-delay.s]="d.d"
      >
        <path
          d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"
        />
      </svg>
    }
  `,
  styles: `
    :host {
      --c1: rgb(233 201 195 / 0.55);
      --c2: rgb(217 185 138 / 0.32);
      --c3: rgb(220 187 166 / 0.38);
      --luz: rgb(233 201 195 / 0.45);
      --brillo: var(--dorado);

      position: absolute;
      inset: 0;
      z-index: -1;
      overflow: hidden;
      pointer-events: none;
    }

    :host(.oscuro) {
      --c1: rgb(107 31 58 / 0.75);
      --c2: rgb(180 138 78 / 0.18);
      --c3: rgb(233 201 195 / 0.1);
      --luz: rgb(233 201 195 / 0.12);
      --brillo: var(--dorado-claro);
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

    /* Brillo que sigue al mouse (solo computadora). */
    .luz {
      position: absolute;
      left: 0;
      top: 0;
      width: 520px;
      height: 520px;
      margin: -260px 0 0 -260px;
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--luz), transparent);
      opacity: 0;
      transform: translate(var(--x, 50vw), var(--y, 50%));
      transition:
        transform 900ms var(--ease-out),
        opacity 600ms ease;
    }

    :host(.con-mouse) .luz {
      opacity: 1;
    }

    .destello {
      position: absolute;
      fill: var(--brillo);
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

      .luz {
        display: none;
      }
    }
  `,
})
export class Fondo {
  /** 'claro' para fondos marfil o rosa; 'oscuro' para la sección ciruela. */
  readonly tono = input<'claro' | 'oscuro'>('claro');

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

      // El brillo sigue al mouse, una vez por cuadro.
      if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      let pendiente = 0;
      let x = 0;
      let y = 0;
      const mover = (e: PointerEvent) => {
        const caja = seccion.getBoundingClientRect();
        x = e.clientX - caja.left;
        y = e.clientY - caja.top;
        if (pendiente) return;
        pendiente = requestAnimationFrame(() => {
          pendiente = 0;
          host.style.setProperty('--x', `${x}px`);
          host.style.setProperty('--y', `${y}px`);
        });
      };
      const entrar = () => host.classList.add('con-mouse');
      const salir = () => host.classList.remove('con-mouse');
      seccion.addEventListener('pointermove', mover, { passive: true });
      seccion.addEventListener('pointerenter', entrar);
      seccion.addEventListener('pointerleave', salir);
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(pendiente);
        seccion.removeEventListener('pointermove', mover);
        seccion.removeEventListener('pointerenter', entrar);
        seccion.removeEventListener('pointerleave', salir);
      });
    });
  }
}
