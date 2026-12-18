import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ChatService } from '../../core/chat.service';
import { SeleccionService } from '../../core/seleccion.service';
import { ChatCita } from './chat-cita';

/**
 * Botón flotante que abre el chat para agendar. El chat se descarga hasta que se usa
 * (o cuando el navegador está desocupado), para no hacer más pesada la primera carga.
 */
@Component({
  selector: 'app-chat-lanzador',
  imports: [ChatCita],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <button
        type="button"
        class="lanzador"
        [class.compacto]="compacto()"
        (click)="chat.abrir()"
        aria-haspopup="dialog"
        aria-label="Agendar por chat"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"
          />
          <path d="M8.5 9.5h.01M12 9.5h.01M15.5 9.5h.01" class="puntos" />
        </svg>
        <svg class="destello" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"
          />
        </svg>
        <span class="texto" aria-hidden="true"><span>Agendar por chat</span></span>
      </button>
    }
    @defer (when chat.usado(); prefetch on idle) {
      <app-chat-cita />
    }
  `,
  styles: `
    .lanzador {
      position: fixed;
      right: max(1rem, env(safe-area-inset-right));
      bottom: max(1rem, env(safe-area-inset-bottom));
      z-index: 40;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 54px;
      padding: 0 1.2rem 0 0.95rem;
      border: 0;
      border-radius: 999px;
      background: var(--vino);
      color: var(--marfil);
      font: inherit;
      font-size: 0.95rem;
      font-weight: 500;
      /* El anillo claro lo separa de las secciones oscuras. */
      box-shadow:
        0 10px 28px rgb(44 12 25 / 0.3),
        0 0 0 1px rgb(233 201 195 / 0.45);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition:
        transform 200ms var(--ease-out),
        background-color 160ms ease,
        padding 300ms var(--ease-out),
        gap 300ms var(--ease-out);

      @starting-style {
        opacity: 0;
        transform: translateY(16px) scale(0.96);
      }

      &:active {
        transform: scale(0.96);
      }

      &:focus-visible {
        outline: 2px solid var(--vino);
        outline-offset: 3px;
      }

      svg {
        width: 24px;
        height: 24px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.7;
        stroke-linejoin: round;
      }

      /* Al bajar se encoge a un círculo para no tapar las fotos; al subir vuelve el texto. */
      .texto {
        display: grid;
        grid-template-columns: 1fr;
        transition:
          grid-template-columns 300ms var(--ease-out),
          opacity 200ms ease;

        > span {
          overflow: hidden;
          white-space: nowrap;
        }
      }

      &.compacto {
        gap: 0;
        padding: 0 15px;

        .texto {
          grid-template-columns: 0fr;
          opacity: 0;
        }
      }

      /* Destello dorado de la marca que brilla de vez en cuando. */
      .destello {
        position: absolute;
        top: 7px;
        left: 30px;
        width: 11px;
        height: 11px;
        fill: var(--dorado-claro);
        stroke: none;
        animation: brillar 4.5s ease-in-out infinite;
      }

      .puntos {
        stroke-width: 2.6;
        stroke-linecap: round;
      }
    }

    @keyframes brillar {
      0%,
      70%,
      100% {
        opacity: 0.35;
        transform: scale(0.6) rotate(0deg);
      }
      80% {
        opacity: 1;
        transform: scale(1.15) rotate(45deg);
      }
    }

    @media (hover: hover) and (pointer: fine) {
      .lanzador:hover {
        background: var(--vino-hover);
        transform: translateY(-2px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .lanzador,
      .lanzador .texto {
        transition: none;
      }

      .lanzador .destello {
        animation: none;
        opacity: 0.8;
      }
    }
  `,
})
export class ChatLanzador {
  protected readonly chat = inject(ChatService);
  protected readonly compacto = signal(false);
  private readonly seleccion = inject(SeleccionService);
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /**
   * Se esconde donde estorbaría: con el chat abierto, con la agenda a la vista (ya está
   * el formulario), cuando la barra de diseños elegidos ocupa su lugar (su botón abre el
   * chat) y en /disena, que tiene su propio botón para agendar.
   */
  protected readonly visible = computed(
    () =>
      !this.chat.abierto() &&
      !this.seleccion.agendaVisible() &&
      this.seleccion.cantidad() === 0 &&
      !this.url().startsWith('/disena'),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let antes = window.scrollY;
      const alDesplazar = () => {
        const y = window.scrollY;
        if (Math.abs(y - antes) < 8) return;
        this.compacto.set(y > antes && y > 240);
        antes = y;
      };
      window.addEventListener('scroll', alDesplazar, { passive: true });
      destroyRef.onDestroy(() => window.removeEventListener('scroll', alDesplazar));
    });
  }
}
