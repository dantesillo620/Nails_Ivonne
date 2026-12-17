import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';

type Seccion = 'tu-foto' | 'disenar' | 'mano';

/**
 * Barra fija del probador: la flecha para regresar a donde se estaba (el catálogo, la
 * página de un diseño o el inicio) y las pestañas "Mi foto" / "Diseñar" / "En mi
 * mano", que en el teléfono quedan lejos una de otra. La pestaña se marca sola al desplazarse.
 */
@Component({
  selector: 'app-ruta-probador',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ruta-probador' },
  template: `
    <a
      class="volver"
      [href]="volver.href"
      [attr.aria-label]="volver.aria"
      (click)="regresar($event)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      <span>{{ volver.etiqueta }}</span>
    </a>
    <nav class="pestanas" aria-label="Secciones del probador">
      @for (p of pestanas; track p.id) {
        <a
          [href]="'#' + p.id"
          [attr.aria-current]="seccion() === p.id || null"
          (click)="ir($event, p.id)"
          >{{ p.nombre }}</a
        >
      }
    </nav>
  `,
  styleUrl: './ruta.scss',
})
export class RutaProbador {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly ruta = inject(ActivatedRoute);

  /** La navegación anterior dentro del sitio (null si se abrió el enlace directo). */
  private readonly previa =
    (this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation())
      ?.previousNavigation ?? null;

  protected readonly volver = this.aDondeVolver();
  protected readonly pestanas: readonly { id: Seccion; nombre: string }[] = [
    { id: 'tu-foto', nombre: 'Mi foto' },
    { id: 'disenar', nombre: 'Diseñar' },
    { id: 'mano', nombre: 'En mi mano' },
  ];
  protected readonly seccion = signal<Seccion>('tu-foto');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let pendiente = 0;
      const medir = () => {
        pendiente = 0;
        const llego = (id: Seccion) => {
          const seccion = document.getElementById(id);
          return !!seccion && seccion.getBoundingClientRect().top < innerHeight * 0.45;
        };
        this.seccion.set(llego('mano') ? 'mano' : llego('disenar') ? 'disenar' : 'tu-foto');
      };
      const alMover = () => (pendiente ||= requestAnimationFrame(medir));
      addEventListener('scroll', alMover, { passive: true });
      medir();
      destroyRef.onDestroy(() => {
        removeEventListener('scroll', alMover);
        cancelAnimationFrame(pendiente);
      });
    });
  }

  /** La página no usa el ancla del router: se desplaza a la sección. */
  protected ir(event: Event, seccion: Seccion): void {
    event.preventDefault();
    document.getElementById(seccion)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /**
   * Si se llegó navegando dentro del sitio, se regresa con el historial: el navegador
   * vuelve al mismo lugar (y el catálogo, al mismo diseño). Si se abrió el enlace
   * directo (o desde la app instalada, que no tiene botón "atrás"), se va a su página.
   */
  protected regresar(event: MouseEvent): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (this.previa) this.location.back();
    else void this.router.navigateByUrl(this.volver.href);
  }

  private aDondeVolver(): { etiqueta: string; aria: string; href: string } {
    const a = (etiqueta: string, aria: string, href: string) => ({ etiqueta, aria, href });
    const desde = this.ruta.snapshot.queryParamMap.get('desde');
    const antes = this.previa?.finalUrl?.toString() ?? null;
    const diseno = antes?.match(/^\/disenos\/(ni-\d+)/i)?.[1];
    if (antes && diseno) {
      return a(diseno.toUpperCase(), `Regresar al diseño ${diseno.toUpperCase()}`, antes);
    }
    if (desde) return a('Catálogo', 'Regresar al catálogo', '/#catalogo');
    if (antes && antes !== '/' && !antes.startsWith('/#')) return a('Volver', 'Regresar', antes);
    return a('Inicio', 'Ir al inicio', '/');
  }
}
