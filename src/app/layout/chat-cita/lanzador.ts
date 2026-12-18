import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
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
      <button type="button" class="lanzador" (click)="chat.abrir()" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"
          />
          <path d="M8.5 9.5h.01M12 9.5h.01M15.5 9.5h.01" class="puntos" />
        </svg>
        <span>Agendar por chat</span>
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
      min-height: 52px;
      padding: 0 1.15rem 0 0.95rem;
      border: 0;
      border-radius: 999px;
      background: var(--vino);
      color: var(--marfil);
      font: inherit;
      font-size: 0.95rem;
      font-weight: 500;
      box-shadow:
        0 10px 28px rgb(44 12 25 / 0.3),
        0 0 0 1px rgb(255 255 255 / 0.06) inset;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition:
        transform 200ms var(--ease-out),
        background-color 160ms ease;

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

      .puntos {
        stroke-width: 2.6;
        stroke-linecap: round;
      }
    }

    @media (hover: hover) and (pointer: fine) {
      .lanzador:hover {
        background: var(--vino-hover);
        transform: translateY(-2px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .lanzador {
        transition: none;
      }
    }
  `,
})
export class ChatLanzador {
  protected readonly chat = inject(ChatService);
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
}
