import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Calca, Estudio } from '../escena';
import {
  SIN_AJUSTE,
  aplicar,
  colocarEnFila,
  colocarEnMano,
  tocaUna,
  type Ajuste,
  type Colocacion,
  type Punto,
} from '../colocar';
import { DEDOS, describir, type Dedo, type Diseno } from '../opciones';

type Seleccion = Dedo | 'todas';

/** Lado mayor de la foto con la que se trabaja (suficiente para verse bien y compartir). */
const LADO_MAXIMO = 1600;

interface Foto {
  lienzo: HTMLCanvasElement;
  ancho: number;
  alto: number;
}

const sinAjustes = (): Record<Dedo, Ajuste> =>
  Object.fromEntries(DEDOS.map((d) => [d.valor, SIN_AJUSTE])) as Record<Dedo, Ajuste>;

/**
 * "Pruébalo en tu mano": la clienta toma o elige una foto del dorso de su mano, se
 * detectan sus dedos y se pegan encima las uñas del diseño. Puede mover, girar y
 * cambiar el tamaño de cada una, y guardar o compartir la imagen.
 *
 * Todo pasa en el teléfono: la foto no se sube a ningún lado.
 */
@Component({
  selector: 'app-mano',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mano.html',
  styleUrl: './mano.scss',
})
export class Mano {
  readonly diseno = input.required<Diseno>();

  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');

  protected readonly dedos = DEDOS;
  protected readonly estado = signal<'inicio' | 'trabajando' | 'listo' | 'error'>('inicio');
  protected readonly mensaje = signal('');
  protected readonly aviso = signal('');

  private readonly foto = signal<Foto | null>(null);
  private readonly base = signal<Record<Dedo, Colocacion> | null>(null);
  protected readonly ajustes = signal<Record<Dedo, Ajuste>>(sinAjustes());
  protected readonly ajusteTodas = signal<Ajuste>(SIN_AJUSTE);
  protected readonly seleccion = signal<Seleccion>('todas');
  private readonly calcas = signal<Record<Dedo, Calca> | null>(null);

  /** Ajuste que muestran los controles: el de la uña elegida o el de todas. */
  protected readonly ajusteActual = computed(() => {
    const s = this.seleccion();
    return s === 'todas' ? this.ajusteTodas() : this.ajustes()[s];
  });
  protected readonly nombreSeleccion = computed(() => {
    const s = this.seleccion();
    return s === 'todas'
      ? 'todas las uñas'
      : `la uña del ${DEDOS.find((d) => d.valor === s)!.nombre.toLowerCase()}`;
  });
  protected readonly puedeCompartir = signal(false);
  protected readonly describirDiseno = computed(() => describir(this.diseno()));

  private estudio: Estudio | null = null;
  private arrastre: { dedo: Dedo; desde: Punto; inicio: Ajuste } | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const prueba = new File([new Blob(['x'], { type: 'image/jpeg' })], 'x.jpg', {
        type: 'image/jpeg',
      });
      this.puedeCompartir.set(!!navigator.canShare?.({ files: [prueba] }));
    });

    // Las calcas se rehacen cuando cambia el diseño (solo si ya hay foto).
    effect(() => {
      const d = this.diseno();
      if (!this.foto()) return;
      untracked(() => {
        if (this.estudio) this.calcas.set(this.estudio.calcas(d));
      });
    });

    // Se redibuja con cualquier cambio.
    effect(() => {
      const foto = this.foto();
      const base = this.base();
      const calcas = this.calcas();
      const lienzo = this.lienzo()?.nativeElement;
      const ajustes = this.ajustes();
      const todas = this.ajusteTodas();
      const seleccion = this.seleccion();
      if (!foto || !base || !calcas || !lienzo) return;
      if (lienzo.width !== foto.ancho || lienzo.height !== foto.alto) {
        lienzo.width = foto.ancho;
        lienzo.height = foto.alto;
      }
      this.dibujar(lienzo.getContext('2d')!, foto, base, calcas, ajustes, todas, seleccion);
    });

    destroyRef.onDestroy(() => this.estudio?.liberar());
  }

  protected async elegirFoto(event: Event): Promise<void> {
    const entrada = event.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo) return;

    this.estado.set('trabajando');
    this.mensaje.set('Leyendo tu foto…');
    this.aviso.set('');
    try {
      const foto = await leerFoto(archivo);
      this.mensaje.set('Buscando tu mano…');
      const [{ crearEstudio }, puntos] = await Promise.all([
        import('../escena'),
        this.detectar(foto.lienzo),
      ]);
      this.estudio ??= crearEstudio();
      this.calcas.set(this.estudio.calcas(this.diseno()));
      if (puntos) {
        this.base.set(colocarEnMano(puntos));
      } else {
        this.base.set(colocarEnFila(foto.ancho, foto.alto));
        this.aviso.set(
          'No encontramos tu mano en la foto. Arrastra cada uña a su dedo, o prueba con otra foto del dorso de tu mano con buena luz.',
        );
      }
      this.ajustes.set(sinAjustes());
      this.ajusteTodas.set(SIN_AJUSTE);
      this.seleccion.set('todas');
      this.foto.set(foto);
      this.estado.set('listo');
    } catch (e) {
      console.error('[mano]', e);
      this.estado.set('error');
      this.mensaje.set(
        'No pudimos preparar la vista en este teléfono. Intenta con otra foto o desde otro navegador.',
      );
    }
  }

  /** Si el detector no carga (sin internet, navegador viejo), se sigue sin él. */
  private async detectar(lienzo: HTMLCanvasElement): Promise<Punto[] | null> {
    try {
      const { detectarMano } = await import('../deteccion');
      return await detectarMano(lienzo);
    } catch (e) {
      console.warn('[mano] sin detección', e);
      return null;
    }
  }

  protected elegir(s: Seleccion): void {
    this.seleccion.set(s);
  }

  protected cambiarAjuste(campo: 'tam' | 'giro', event: Event): void {
    const v = Number((event.target as HTMLInputElement).value);
    const valor = campo === 'tam' ? v / 100 : v;
    this.modificar((a) => ({ ...a, [campo]: valor }));
  }

  protected restablecer(): void {
    this.ajustes.set(sinAjustes());
    this.ajusteTodas.set(SIN_AJUSTE);
    this.seleccion.set('todas');
  }

  protected otraFoto(): void {
    this.foto.set(null);
    this.base.set(null);
    this.estado.set('inicio');
    this.aviso.set('');
  }

  private modificar(cambio: (a: Ajuste) => Ajuste): void {
    const s = this.seleccion();
    if (s === 'todas') this.ajusteTodas.update(cambio);
    else this.ajustes.update((todos) => ({ ...todos, [s]: cambio(todos[s]) }));
  }

  // ---------- Arrastrar uñas ----------

  /** Punto del evento en píxeles de la foto. */
  private enFoto(e: { clientX: number; clientY: number }): Punto {
    const lienzo = this.lienzo()!.nativeElement;
    const r = lienzo.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * lienzo.width,
      y: ((e.clientY - r.top) / r.height) * lienzo.height,
    };
  }

  /** La uña bajo el punto (la de encima primero). */
  private unaEn(p: Punto): Dedo | null {
    const base = this.base();
    const calcas = this.calcas();
    if (!base || !calcas) return null;
    for (const { valor } of [...DEDOS].reverse()) {
      const c = aplicar(base[valor], this.ajustes()[valor], this.ajusteTodas());
      if (tocaUna(p, c, calcas[valor].ancho, calcas[valor].largo)) return valor;
    }
    return null;
  }

  /** En el celular, solo se bloquea el desplazamiento de la página si se toca una uña. */
  protected alTocar(e: TouchEvent): void {
    const t = e.touches[0];
    if (t && this.unaEn(this.enFoto(t))) e.preventDefault();
  }

  protected alPresionar(e: PointerEvent): void {
    const p = this.enFoto(e);
    const dedo = this.unaEn(p);
    if (!dedo) {
      this.seleccion.set('todas');
      return;
    }
    this.seleccion.set(dedo);
    this.arrastre = { dedo, desde: p, inicio: this.ajustes()[dedo] };
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  protected alMover(e: PointerEvent): void {
    const a = this.arrastre;
    if (!a) return;
    const p = this.enFoto(e);
    this.ajustes.update((todos) => ({
      ...todos,
      [a.dedo]: {
        ...a.inicio,
        dx: a.inicio.dx + p.x - a.desde.x,
        dy: a.inicio.dy + p.y - a.desde.y,
      },
    }));
  }

  protected alSoltar(): void {
    this.arrastre = null;
  }

  /** Con teclado: las flechas mueven la uña elegida (o todas). */
  protected conTeclas(e: KeyboardEvent): void {
    const foto = this.foto();
    if (!foto) return;
    const paso = Math.max(foto.ancho, foto.alto) * (e.shiftKey ? 0.02 : 0.005);
    const mov: Record<string, [number, number]> = {
      ArrowLeft: [-paso, 0],
      ArrowRight: [paso, 0],
      ArrowUp: [0, -paso],
      ArrowDown: [0, paso],
    };
    const m = mov[e.key];
    if (!m) return;
    e.preventDefault();
    this.modificar((a) => ({ ...a, dx: a.dx + m[0], dy: a.dy + m[1] }));
  }

  // ---------- Dibujo y exportación ----------

  private dibujar(
    ctx: CanvasRenderingContext2D,
    foto: Foto,
    base: Record<Dedo, Colocacion>,
    calcas: Record<Dedo, Calca>,
    ajustes: Record<Dedo, Ajuste>,
    todas: Ajuste,
    seleccion: Seleccion | null,
  ): void {
    ctx.drawImage(foto.lienzo, 0, 0);
    for (const { valor } of DEDOS) {
      const c = aplicar(base[valor], ajustes[valor], todas);
      const calca = calcas[valor];
      const s = c.pxPorMm / calca.pxPorMm;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angulo);
      // Sombra suave para que la uña se asiente sobre el dedo.
      ctx.shadowColor = 'rgba(40, 10, 20, 0.35)';
      ctx.shadowBlur = Math.max(2, c.pxPorMm * 0.8);
      ctx.shadowOffsetY = c.pxPorMm * 0.25;
      ctx.drawImage(
        calca.lienzo,
        -calca.origenX * s,
        -calca.origenY * s,
        calca.lienzo.width * s,
        calca.lienzo.height * s,
      );
      if (seleccion === valor) {
        ctx.shadowColor = 'transparent';
        ctx.setLineDash([c.pxPorMm * 1.2, c.pxPorMm * 0.8]);
        ctx.lineWidth = Math.max(2, c.pxPorMm * 0.3);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        const margen = c.pxPorMm * 1.5;
        const w = calca.ancho * c.pxPorMm + margen * 2;
        const h = calca.largo * c.pxPorMm + margen * 2;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h + margen, w, h, margen);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Imagen final (sin el marco de selección) con la firma del salón. */
  private async imagen(): Promise<File | null> {
    const foto = this.foto();
    const base = this.base();
    const calcas = this.calcas();
    if (!foto || !base || !calcas) return null;
    const lienzo = document.createElement('canvas');
    lienzo.width = foto.ancho;
    lienzo.height = foto.alto;
    const ctx = lienzo.getContext('2d')!;
    this.dibujar(ctx, foto, base, calcas, this.ajustes(), this.ajusteTodas(), null);

    const tam = Math.round(Math.max(14, foto.ancho * 0.028));
    ctx.font = `500 ${tam}px Jost, system-ui, sans-serif`;
    const texto = 'Nails Ivonne · probador';
    const w = ctx.measureText(texto).width + tam * 1.4;
    ctx.fillStyle = 'rgba(62, 18, 36, 0.72)';
    ctx.beginPath();
    ctx.roundRect(foto.ancho - w - tam, foto.alto - tam * 2.6, w, tam * 1.8, tam * 0.9);
    ctx.fill();
    ctx.fillStyle = '#faf6f0';
    ctx.fillText(texto, foto.ancho - w - tam + tam * 0.7, foto.alto - tam * 1.32);

    const blob = await new Promise<Blob | null>((r) => lienzo.toBlob(r, 'image/jpeg', 0.9));
    return blob ? new File([blob], 'nails-ivonne-mi-diseno.jpg', { type: 'image/jpeg' }) : null;
  }

  protected async compartir(): Promise<void> {
    const archivo = await this.imagen();
    if (!archivo) return;
    try {
      await navigator.share({ files: [archivo], text: describir(this.diseno()) });
    } catch {
      /* la clienta cerró el menú de compartir */
    }
  }

  protected async guardar(): Promise<void> {
    const archivo = await this.imagen();
    if (!archivo) return;
    const url = URL.createObjectURL(archivo);
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** Lee la foto (respetando la orientación del teléfono) y la reduce si es muy grande. */
async function leerFoto(archivo: File): Promise<Foto> {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.round(bitmap.width * escala);
  const alto = Math.round(bitmap.height * escala);
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext('2d')!.drawImage(bitmap, 0, 0, ancho, alto);
  bitmap.close();
  return { lienzo, ancho, alto };
}
