import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withRouterConfig,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { panelInterceptor } from './admin/sesion.service';
import { routes } from './app.routes';
import { SeoTitleStrategy } from './core/seo/seo-title.strategy';

/** Alto del encabezado fijo: las anclas (#catalogo, #contacto…) quedan debajo de él. */
const ALTO_ENCABEZADO = 72;
/** --ruta-h en styles.scss */
const ALTO_RUTA = 56;

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch(), withInterceptors([panelInterceptor])),
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      // Volver a pulsar el mismo enlace de sección vuelve a desplazarse hasta ella.
      withRouterConfig({ onSameUrlNavigation: 'reload' }),
      withComponentInputBinding(),
      // Cambio suave entre páginas. Dentro de la misma página (ir a #catalogo) no hace falta.
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: ({ transition, from, to }) => {
          const ruta = (r: typeof to) =>
            '/' + r.pathFromRoot.flatMap((x) => x.url.map((u) => u.path)).join('/');
          // (En desarrollo Angular anota en la consola cada transición saltada; en producción no.)
          if (ruta(from) === ruta(to)) transition.skipTransition();
        },
      }),
    ),
    // En el probador, la barra de regreso también tapa la parte de arriba.
    provideAppInitializer(() =>
      inject(ViewportScroller).setOffset(() => [
        0,
        ALTO_ENCABEZADO + (document.querySelector('.ruta-probador') ? ALTO_RUTA : 0),
      ]),
    ),
    { provide: TitleStrategy, useClass: SeoTitleStrategy },
    provideClientHydration(withEventReplay()),
    // App instalable y notificaciones del panel. Solo en el sitio compilado (no con `npm start`).
    // Se registra cuando la página ya cargó, para no competir con la primera visita.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
