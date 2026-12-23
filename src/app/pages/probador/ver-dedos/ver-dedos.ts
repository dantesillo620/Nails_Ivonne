import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import { DEDOS, type Dedo } from '../opciones';

/** Lo que muestra un muestrario: las cinco uñas o una sola, de cerca. */
export type Cerca = Dedo | 'todas';

/** Fila bajo el muestrario 3D para ver las cinco uñas o acercarse a una. */
@Component({
  selector: 'app-ver-dedos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', 'aria-label': 'Uña que se muestra' },
  template: `
    <button type="button" [attr.aria-pressed]="cerca() === 'todas'" (click)="cerca.set('todas')">
      Las 5
    </button>
    @for (d of dedos; track d.valor) {
      <button type="button" [attr.aria-pressed]="cerca() === d.valor" (click)="cerca.set(d.valor)">
        {{ d.nombre }}
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      padding: 0 0.35rem 0.35rem;
    }

    button {
      min-height: 44px;
      padding: 0;
      border: 0;
      border-bottom: 2px solid transparent;
      background: none;
      color: var(--tinta-suave);
      font-family: inherit;
      font-size: clamp(0.74rem, 3.2vw, 0.86rem);
      cursor: pointer;

      &[aria-pressed='true'] {
        border-color: currentColor;
        color: var(--tinta);
        font-weight: 500;
      }

      &:focus-visible {
        outline: 2px solid var(--tinta);
        outline-offset: -3px;
      }
    }
  `,
})
export class VerDedos {
  readonly cerca = model<Cerca>('todas');
  protected readonly dedos = DEDOS;
}
