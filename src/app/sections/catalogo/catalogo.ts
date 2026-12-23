import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { CatalogoService } from '../../core/catalogo.service';
import { SeleccionService } from '../../core/seleccion.service';
import { SITE } from '../../core/site.config';
import { CategoriaId } from '../../data/trabajos';
import { Elegir } from '../../shared/elegir/elegir';
import { Foto } from '../../shared/foto';
import { CLAVE_VOLVER_A, LightboxService } from '../../shared/lightbox/lightbox.service';
import { Reveal } from '../../shared/reveal';
import { Fondo } from '../../shared/fondo';

type Filtro = CategoriaId | 'todos';

/** Cuántos diseños se muestran al inicio y en cada "Ver más". */
const PASO = 12;

@Component({
  selector: 'app-catalogo',
  imports: [Foto, Reveal, Elegir, Fondo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalogo.html',
  styleUrl: './catalogo.scss',
})
export class Catalogo {
  private readonly lightbox = inject(LightboxService);
  private readonly catalogo = inject(CatalogoService);
  protected readonly seleccion = inject(SeleccionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly textos = SITE.textos.catalogo;

  /** Solo se muestran filtros de categorías que tienen trabajos. */
  protected readonly filtros = computed(() => {
    const trabajos = this.catalogo.trabajos();
    return [
      { id: 'todos' as Filtro, nombre: 'Todos', cantidad: trabajos.length },
      ...this.catalogo
        .categorias()
        .map((c) => ({
          id: c.id as Filtro,
          nombre: c.nombre,
          cantidad: trabajos.filter((t) => t.categoria === c.id).length,
        }))
        .filter((f) => f.cantidad > 0),
    ];
  });

  private readonly elegido = signal<Filtro>('todos');
  /** Si la categoría elegida desaparece del catálogo fresco, se vuelve a "Todos". */
  protected readonly filtro = computed<Filtro>(() => {
    const f = this.elegido();
    return this.filtros().some((x) => x.id === f) ? f : 'todos';
  });
  private readonly limite = signal(PASO);

  protected readonly filtrados = computed(() => {
    const f = this.filtro();
    const trabajos = this.catalogo.trabajos();
    // Primero los que Ivonne marcó como destacados. La API solo manda `destacado` cuando es
    // verdadero: sin el `!!`, los demás darían NaN y no se ordenaría nada.
    return trabajos
      .filter((t) => f === 'todos' || t.categoria === f)
      .sort((a, b) => Number(!!b.destacado) - Number(!!a.destacado));
  });
  protected readonly mostrados = computed(() => this.filtrados().slice(0, this.limite()));
  protected readonly quedan = computed(() => this.filtrados().length - this.mostrados().length);

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) this.regresarAlDiseno(inject(Router));
  }

  /**
   * Al volver del probador con "atrás", el catálogo muestra otra vez el diseño del que
   * se salió (aunque estuviera después de "Ver más") y lo deja a la vista.
   */
  private regresarAlDiseno(router: Router): void {
    let id: string | null = null;
    try {
      id = sessionStorage.getItem(CLAVE_VOLVER_A);
      sessionStorage.removeItem(CLAVE_VOLVER_A);
    } catch {
      /* sin almacenamiento */
    }
    if (!id || router.currentNavigation()?.trigger !== 'popstate') return;
    const indice = this.filtrados().findIndex((t) => t.id === id);
    if (indice < 0) return;
    this.limite.set(Math.ceil((indice + 1) / PASO) * PASO);
    afterNextRender(
      () =>
        // Después de que el router restaure la posición; si no quedó a la vista, se centra.
        setTimeout(() => {
          const li = this.host.nativeElement.querySelector<HTMLElement>(`[data-id="${id}"]`);
          if (!li) return;
          const r = li.getBoundingClientRect();
          if (r.top < 0 || r.bottom > innerHeight) {
            li.scrollIntoView({ block: 'center', behavior: 'instant' });
          }
          li.querySelector<HTMLElement>('.ver-3d')?.focus({ preventScroll: true });
        }, 120),
      { injector: this.injector },
    );
  }

  protected elegir(filtro: Filtro): void {
    if (filtro === this.filtro()) return;
    this.elegido.set(filtro);
    this.limite.set(PASO);
  }

  protected verMas(): void {
    const primeroNuevo = this.mostrados().length;
    this.limite.update((n) => n + PASO);
    // Lleva el foco al primer diseño nuevo para no perder el lugar al navegar con teclado.
    afterNextRender(
      () => {
        const botones = this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.tarjeta');
        botones[primeroNuevo]?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected abrir(index: number, event: Event, modo: 'foto' | '3d' = 'foto'): void {
    this.lightbox.abrir(this.filtrados(), index, event.currentTarget as HTMLElement, modo);
  }
}
