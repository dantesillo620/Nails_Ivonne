import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="contenedor seccion no-encontrada">
      <img src="/brand/logo-nails-by-ivonne.svg" alt="" width="790" height="500" />
      <h1 class="titulo-seccion">Esta página <em>no existe</em></h1>
      <p class="texto-seccion">Puede que el enlace haya cambiado. Te invitamos a ver los diseños.</p>
      <a class="btn btn-primario" routerLink="/" fragment="catalogo">Explorar diseños</a>
    </section>
  `,
  styles: `
    .no-encontrada {
      display: grid;
      justify-items: center;
      gap: 0.5rem;
      text-align: center;
      min-height: 60vh;
      align-content: center;
    }
    img {
      width: clamp(10rem, 40vw, 14rem);
      height: auto;
      margin-bottom: 1.5rem;
    }
    .btn {
      margin-top: 2rem;
    }
  `,
})
export default class NotFound {}
