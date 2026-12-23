import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Palabras de la cinta: lo que se ve en los trabajos de Ivonne. */
const PALABRAS = [
  'Nude',
  'Francés',
  'Dorado',
  'Pedrería',
  'Arte a mano',
  'Brillo',
  'Hecho a tu medida',
];

/**
 * Cinta decorativa entre la portada y el catálogo: palabras que avanzan despacio,
 * separadas por destellos dorados. Es solo adorno (los lectores de pantalla la saltan);
 * con "reducir movimiento" se queda quieta.
 */
@Component({
  selector: 'app-cinta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cinta" aria-hidden="true">
      @for (copia of [0, 1]; track copia) {
        <ul class="tira">
          @for (p of palabras; track p) {
            <li>
              <span>{{ p }}</span>
              <svg viewBox="0 0 24 24">
                <path
                  d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"
                />
              </svg>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      background: var(--rosa-logo);
      overflow: hidden;
    }

    .cinta {
      display: flex;
      width: max-content;
      animation: avanzar 48s linear infinite;
    }

    .tira {
      display: flex;
      flex: none;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: clamp(1.25rem, 3vw, 2.25rem);
      min-height: clamp(3.9rem, 7vw, 5.25rem);
      padding-left: clamp(1.25rem, 3vw, 2.25rem);
      font-family: var(--font-display);
      font-size: clamp(1.1rem, 2vw, 1.55rem);
      color: var(--tinta);
      white-space: nowrap;
    }

    /* Una sí y una no van escritas a mano, como el logo: letra clásica y firma. */
    li:nth-child(even) span {
      font-family: var(--font-firma);
      font-size: 1.55em;
      line-height: 1;
    }

    svg {
      width: 0.7em;
      height: 0.7em;
      fill: var(--dorado);
      animation: titilar 3.2s ease-in-out infinite;
    }

    li:nth-child(3n + 2) svg {
      animation-delay: -1.1s;
    }

    li:nth-child(3n) svg {
      animation-delay: -2.2s;
    }

    @keyframes titilar {
      0%,
      100% {
        transform: scale(0.75) rotate(0deg);
        opacity: 0.7;
      }
      50% {
        transform: scale(1.1) rotate(45deg);
        opacity: 1;
      }
    }

    @keyframes avanzar {
      to {
        transform: translateX(-50%);
      }
    }

    @media (hover: hover) and (pointer: fine) {
      .cinta:hover {
        animation-play-state: paused;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .cinta,
      svg {
        animation: none;
      }
    }
  `,
})
export class Cinta {
  protected readonly palabras = PALABRAS;
}
