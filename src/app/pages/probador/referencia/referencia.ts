import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  afterNextRender,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FotosCitaService } from '../../../core/fotos-cita.service';
import { leerFoto, type Foto } from '../foto';
import type { Probador as Escena } from '../escena';
import { DEDOS, type Dedo } from '../opciones';
import type { Calca } from '../retrato';
import { VerDedos, type Cerca } from '../ver-dedos/ver-dedos';
import { prepararModelo, unasDeFoto, type UnasDeFoto } from './recorte';

/**
 * "¿Ya traes tu diseño?": la clienta sube la foto de unas uñas (de internet, de una amiga…) y
 * salen solas, armadas en 3D y listas para verlas sobre su mano. No hay nada que marcar.
 *
 * Todo ocurre en el teléfono; la foto solo se manda a Ivonne si la clienta la adjunta a su cita.
 */
@Component({
  selector: 'app-referencia',
  imports: [VerDedos],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './referencia.html',
  styleUrl: './referencia.scss',
})
export class Referencia {
  /** Abre la primera foto adjunta a la cita (enlace "Probarla en mi mano" de la agenda). */
  readonly desdeCita = input(false);
  /** PRUEBA: arma las uñas con código en vez de pegar la foto. */
  readonly conCodigo = input(false);
  /** Las uñas de la foto, o null si no hay. */
  readonly unas = output<UnasDeFoto | null>();
  readonly probar = output<void>();
  readonly agendar = output<void>();

  private readonly fotosCita = inject(FotosCitaService);
  private readonly seccion = viewChild.required<ElementRef<HTMLElement>>('seccion');
  private readonly vista3d = viewChild<ElementRef<HTMLCanvasElement>>('vista3d');
  private readonly tira = viewChild<ElementRef<HTMLCanvasElement>>('tira');
  private readonly miniatura = viewChild<ElementRef<HTMLCanvasElement>>('miniatura');

  /** `sin-unas`: la foto se leyó bien, pero no se distingue ninguna uña. */
  protected readonly estado = signal<'inicio' | 'trabajando' | 'listo' | 'sin-unas'>('inicio');
  protected readonly error = signal('');

  private readonly foto = signal<Foto | null>(null);
  private readonly recortadas = signal<UnasDeFoto | null>(null);
  /** PRUEBA: con ?prueba=codigo se puede cambiar entre la foto y el código para comparar. */
  protected readonly modo = linkedSignal<'foto' | 'codigo'>(() =>
    this.conCodigo() ? 'codigo' : 'foto',
  );
  private readonly listas = computed(() => {
    const unas = this.recortadas();
    return unas && { ...unas, modo: this.modo() };
  });
  private lectura = 0;

  /** La uña que se ve de cerca, o las cinco. */
  protected readonly cerca = signal<Cerca>('todas');
  /** Si el teléfono no puede con el 3D, se muestran las uñas recortadas. */
  protected readonly sin3d = signal(false);
  private escena: Escena | null = null;

  constructor() {
    afterNextRender(() => {
      if (!this.desdeCita()) return;
      this.fotosCita.recuperar();
      const [primera] = this.fotosCita.fotos();
      if (primera) {
        void fetch(primera)
          .then((r) => r.blob())
          .then((b) => this.abrir(b));
      }
    });

    effect(() => this.unas.emit(this.listas()));
    effect((alLimpiar) => {
      const lienzo = this.vista3d()?.nativeElement;
      // Se monta una vez por foto; si solo cambia el modo (prueba), se actualiza.
      const unas = this.recortadas();
      if (!lienzo || !unas) return;
      let vigente = true;
      alLimpiar(() => {
        vigente = false;
        this.escena?.destruir();
        this.escena = null;
      });
      untracked(() => void this.armar(lienzo, () => vigente));
    });
    effect(() => {
      const unas = this.listas();
      if (unas) untracked(() => this.escena?.actualizar(unas));
    });
    effect(() => {
      const cerca = this.cerca();
      this.escena?.ver(cerca === 'todas' ? 'set' : 'una', cerca === 'todas' ? 'medio' : cerca);
    });
    inject(DestroyRef).onDestroy(() => this.lectura++);
    effect(() => {
      const tira = this.tira()?.nativeElement;
      const unas = this.recortadas();
      if (tira && unas) dibujarTira(tira, unas.calcas);
    });
    effect(() => {
      const lienzo = this.miniatura()?.nativeElement;
      const foto = this.foto();
      if (lienzo && foto) dibujarMiniatura(lienzo, foto);
    });
  }

  /** El muestrario que se gira, con las uñas de la foto. */
  private async armar(lienzo: HTMLCanvasElement, vigente: () => boolean): Promise<void> {
    const movimiento = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      const { montar } = await import('../escena');
      const unas = this.listas();
      if (vigente() && unas)
        this.escena = montar(lienzo, unas, 'set', 'medio', { movimiento, aire: 1.2 });
    } catch (e) {
      console.warn('[referencia] sin 3D', e);
      if (vigente()) this.sin3d.set(true);
    }
  }

  /** Mientras busca la foto en su galería, se va bajando lo necesario. */
  protected adelantar(): void {
    prepararModelo().catch(() => {
      // Si falla (sin internet), se vuelve a intentar al abrir la foto.
    });
  }

  protected elegirFoto(event: Event): void {
    const entrada = event.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (archivo) void this.abrir(archivo);
  }

  private async abrir(archivo: Blob): Promise<void> {
    const turno = ++this.lectura;
    this.error.set('');
    this.recortadas.set(null);
    this.cerca.set('todas');
    this.foto.set(null);
    this.estado.set('trabajando');
    let foto: Foto;
    try {
      foto = await leerFoto(archivo);
    } catch (e) {
      console.error('[referencia]', e);
      if (turno !== this.lectura) return;
      this.estado.set('inicio');
      this.error.set('No pudimos leer esa foto. Prueba con otra, o con una captura de pantalla.');
      return;
    }
    if (turno !== this.lectura) return;
    this.foto.set(foto);
    // Arriba de la pantalla, para que el resultado y sus botones quepan sin buscar.
    this.seccion().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Que alcance a acomodarse y a pintarse el aviso: buscar las uñas ocupa al teléfono un momento.
    await new Promise((r) => setTimeout(r, 400));
    try {
      const unas = await unasDeFoto(foto.lienzo);
      if (turno !== this.lectura) return;
      this.recortadas.set(unas);
      this.estado.set(unas ? 'listo' : 'sin-unas');
    } catch (e) {
      console.error('[referencia]', e);
      if (turno !== this.lectura) return;
      this.foto.set(null);
      this.estado.set('inicio');
      this.error.set('No pudimos buscar las uñas. Revisa tu internet e inténtalo otra vez.');
    }
  }

  /** Adjunta la foto original a la cita y avisa para ir a la agenda. */
  adjuntar(): void {
    const foto = this.foto();
    if (foto) this.fotosCita.agregarLienzo(foto.lienzo);
  }

  protected irAAgendar(): void {
    this.adjuntar();
    this.agendar.emit();
  }
}

function dibujarMiniatura(lienzo: HTMLCanvasElement, foto: Foto): void {
  const k = Math.min(1, 480 / Math.max(foto.ancho, foto.alto));
  lienzo.width = Math.round(foto.ancho * k);
  lienzo.height = Math.round(foto.alto * k);
  const ctx = lienzo.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(foto.lienzo, 0, 0, lienzo.width, lienzo.height);
}

/** Las cinco uñas ya recortadas, en fila y a la misma escala. */
function dibujarTira(lienzo: HTMLCanvasElement, calcas: Record<Dedo, Calca>): void {
  const w = (lienzo.width = 640);
  const h = (lienzo.height = 220);
  const ctx = lienzo.getContext('2d')!;
  const lista = DEDOS.map((d) => calcas[d.valor]);
  const total = lista.reduce((s, c) => s + c.ancho, 0);
  const masLarga = Math.max(...lista.map((c) => c.largo));
  const hueco = 4;
  const escala = Math.min((w - 40) / (total + hueco * 4), (h - 36) / masLarga);
  let x = (w - (total + hueco * 4) * escala) / 2;
  ctx.imageSmoothingQuality = 'high';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  for (const c of lista) {
    const s = escala / c.pxPorMm;
    const cx = x + (c.ancho * escala) / 2;
    ctx.drawImage(
      c.lienzo,
      cx - c.origenX * s,
      h - 18 - c.origenY * s,
      c.lienzo.width * s,
      c.lienzo.height * s,
    );
    x += (c.ancho + hueco) * escala;
  }
}
