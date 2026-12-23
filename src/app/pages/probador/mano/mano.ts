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
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Seguidor } from '../deteccion';
import type { Calca, Estudio } from '../escena';
import { leerFoto, type Foto } from '../foto';
import {
  SIN_AJUSTE,
  aplicar,
  colocarEnFila,
  colocarEnMano,
  enEspejo,
  suavizar,
  tocaUna,
  type Ajuste,
  type Colocacion,
  type Punto,
} from '../colocar';
import {
  TONO_NEUTRO,
  colorDeTono,
  luzGeneral,
  mezclarTonos,
  tonosDeLaFoto,
  type Muestra,
  type Tono,
} from '../luz';
import { DEDOS, describir, type Dedo, type Diseno } from '../opciones';
import type { UnasDeFoto } from '../referencia/recorte';

type Seleccion = Dedo | 'todas';

/** Tras este tiempo sin ver la mano en el video, las uñas se ocultan (ms). */
const MANO_PERDIDA = 350;

const porDedo = <T>(f: (d: Dedo) => T): Record<Dedo, T> =>
  Object.fromEntries(DEDOS.map((d) => [d.valor, f(d.valor)])) as Record<Dedo, T>;

const sinAjustes = (): Record<Dedo, Ajuste> => porDedo(() => SIN_AJUSTE);

/**
 * "Pruébalo en tu mano": la clienta toma o elige una foto del dorso de su mano, se
 * detectan sus dedos y se pegan encima las uñas del diseño. Puede mover, girar y
 * cambiar el tamaño de cada una, y guardar o compartir la imagen.
 *
 * También funciona en vivo con la cámara: las uñas siguen a la mano y "Capturar" pasa
 * la imagen al mismo editor.
 *
 * Todo pasa en el teléfono: ni la foto ni el video se suben a ningún lado.
 */
@Component({
  selector: 'app-mano',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mano.html',
  styleUrl: './mano.scss',
})
export class Mano {
  readonly diseno = input.required<Diseno>();
  /** Llega desde el botón "En vivo" del catálogo: abre la cámara en cuanto carga. */
  readonly vivoAlAbrir = input(false);
  /** Uñas recortadas de la foto que trae la clienta (ver Referencia). */
  readonly unasFoto = input<UnasDeFoto | null>(null);
  /** Con foto, si se prueban sus uñas o las del diseño armado. */
  readonly usarFoto = model(true);
  readonly agendar = output<void>();

  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly vivo = viewChild<ElementRef<HTMLCanvasElement>>('vivo');

  protected readonly dedos = DEDOS;
  protected readonly estado = signal<'inicio' | 'trabajando' | 'camara' | 'listo' | 'error'>(
    'inicio',
  );
  protected readonly mensaje = signal('');
  protected readonly aviso = signal('');

  private readonly foto = signal<Foto | null>(null);
  private readonly base = signal<Record<Dedo, Colocacion> | null>(null);
  protected readonly ajustes = signal<Record<Dedo, Ajuste>>(sinAjustes());
  protected readonly ajusteTodas = signal<Ajuste>(SIN_AJUSTE);
  protected readonly seleccion = signal<Seleccion>('todas');
  private readonly calcas = signal<Record<Dedo, Calca> | null>(null);
  /** Luz de la foto sobre cada uña (null = sin ajustar). */
  private readonly tonos = signal<Record<Dedo, Tono> | null>(null);
  /** Calcas ya entintadas, para no repintarlas en cada cuadro del video. */
  private readonly tenidas = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
  private muestreo: CanvasRenderingContext2D | null = null;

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
  protected readonly hayCamara = signal(false);
  /** Cámara trasera para apuntar a la otra mano; la frontal se ve en espejo. */
  protected readonly camara = signal<'environment' | 'user'>('environment');
  protected readonly manoVisible = signal(false);
  /** Las uñas de la foto, si es lo que se está probando. */
  protected readonly deFoto = computed(() => (this.usarFoto() ? this.unasFoto() : null));
  protected readonly describirDiseno = computed(() =>
    this.deFoto() ? 'Las uñas de la foto que subiste.' : describir(this.diseno()),
  );

  private estudio: Estudio | null = null;
  private arrastre: { dedo: Dedo; desde: Punto; inicio: Ajuste } | null = null;

  // Cámara en vivo
  private seguidor: Seguidor | null = null;
  private flujo: MediaStream | null = null;
  private cuadro = 0;
  private suave: Record<Dedo, Colocacion> | null = null;
  private ultimaMano = 0;
  private ultimoTiempo = -1;
  private cuadros = 0;
  private tonosVivo: Record<Dedo, Tono> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const prueba = new File([new Blob(['x'], { type: 'image/jpeg' })], 'x.jpg', {
        type: 'image/jpeg',
      });
      this.puedeCompartir.set(!!navigator.canShare?.({ files: [prueba] }));
      this.hayCamara.set(!!navigator.mediaDevices?.getUserMedia);
      // El enlace trae #mano, así que el router ya baja hasta aquí.
      if (this.vivoAlAbrir() && this.hayCamara()) void this.abrirCamara();

      // Si la página pasa a segundo plano, se apaga la cámara. (Solo en el navegador.)
      const alOcultar = () => {
        if (document.hidden && this.estado() === 'camara') this.cerrarCamara();
      };
      document.addEventListener('visibilitychange', alOcultar);
      destroyRef.onDestroy(() => {
        document.removeEventListener('visibilitychange', alOcultar);
        this.detenerCamara();
        this.seguidor?.cerrar();
      });
    });

    // Las calcas se rehacen cuando cambia el diseño (si ya hay foto o cámara).
    effect(() => {
      this.diseno();
      this.deFoto();
      if (!this.foto() && this.estado() !== 'camara') return;
      untracked(() => void this.prepararCalcas().catch((e) => console.error('[mano]', e)));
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
      const tonos = this.tonos();
      if (!foto || !base || !calcas || !lienzo) return;
      if (lienzo.width !== foto.ancho || lienzo.height !== foto.alto) {
        lienzo.width = foto.ancho;
        lienzo.height = foto.alto;
      }
      this.dibujar(lienzo.getContext('2d')!, foto, base, calcas, ajustes, todas, seleccion, tonos);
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
      const [puntos] = await Promise.all([this.detectar(foto.lienzo), this.prepararCalcas()]);
      if (puntos) {
        const base = colocarEnMano(puntos);
        this.base.set(base);
        this.tonos.set(this.medirLuz(foto.lienzo, foto.ancho, foto.alto, base));
      } else {
        this.base.set(colocarEnFila(foto.ancho, foto.alto));
        this.tonos.set(this.medirLuz(foto.lienzo, foto.ancho, foto.alto, null));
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

  /** Las uñas que se pegan, siempre en 3D: las de la foto o las del diseño armado. */
  private async prepararCalcas(): Promise<void> {
    try {
      if (!this.estudio) {
        const { crearEstudio } = await import('../escena');
        this.estudio ??= crearEstudio();
      }
      // Se lee hasta aquí: mientras se descargaba el 3D pudo cambiar de uñas.
      this.calcas.set(this.estudio.calcas(this.deFoto() ?? this.diseno()));
    } catch (e) {
      // Sin 3D, las de la foto se pegan tal como se recortaron.
      const deFoto = this.deFoto();
      if (!deFoto) throw e;
      console.warn('[mano] sin 3D', e);
      this.calcas.set(deFoto.calcas);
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

  // ---------- Cámara en vivo ----------

  /** Desde fuera ("Verlas en mi mano"): enciende la cámara si no hay ya una foto o video. */
  abrir(): void {
    const e = this.estado();
    if (this.hayCamara() && (e === 'inicio' || e === 'error')) void this.abrirCamara();
  }

  protected async abrirCamara(): Promise<void> {
    this.estado.set('trabajando');
    this.mensaje.set('Encendiendo la cámara…');
    this.aviso.set('');
    try {
      const [{ crearSeguidor }] = await Promise.all([
        import('../deteccion'),
        this.prepararCalcas(),
      ]);
      await this.encender();
      this.mensaje.set('Preparando el detector de manos…');
      this.seguidor ??= await crearSeguidor();
      this.estado.set('camara');
      this.cuadro = requestAnimationFrame(this.bucle);
    } catch (e) {
      console.error('[mano] cámara', e);
      this.detenerCamara();
      const nombre = e instanceof DOMException ? e.name : '';
      this.estado.set('error');
      this.mensaje.set(
        nombre === 'NotAllowedError' || nombre === 'SecurityError'
          ? 'No tenemos permiso para usar la cámara. Actívalo en los ajustes del navegador, o usa una foto.'
          : nombre === 'NotFoundError' || nombre === 'OverconstrainedError'
            ? 'No encontramos una cámara en este dispositivo. Puedes usar una foto.'
            : 'No pudimos encender la cámara. Puedes usar una foto.',
      );
    }
  }

  private async encender(): Promise<void> {
    this.flujo = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: this.camara(), width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const video = this.video().nativeElement;
    video.srcObject = this.flujo;
    await video.play();
    this.suave = null;
    this.ultimoTiempo = -1;
    this.tonosVivo = null;
  }

  protected async cambiarCamara(): Promise<void> {
    this.camara.update((c) => (c === 'environment' ? 'user' : 'environment'));
    this.apagarFlujo();
    try {
      await this.encender();
    } catch {
      // Si no hay otra cámara, se regresa a la anterior.
      this.camara.update((c) => (c === 'environment' ? 'user' : 'environment'));
      await this.encender().catch(() => this.cerrarCamara());
    }
  }

  protected cerrarCamara(): void {
    this.detenerCamara();
    this.estado.set('inicio');
  }

  /** Congela el cuadro actual y lo pasa al editor de la foto. */
  protected capturar(): void {
    const video = this.video().nativeElement;
    const ancho = video.videoWidth;
    const alto = video.videoHeight;
    if (!ancho || !alto) return;
    const espejo = this.camara() === 'user';
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext('2d')!;
    if (espejo) {
      ctx.translate(ancho, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, ancho, alto);

    const vista = this.manoVisible() ? this.suave : null;
    this.detenerCamara();
    this.base.set(
      vista
        ? porDedo((d) => (espejo ? enEspejo(vista[d], ancho) : vista[d]))
        : colocarEnFila(ancho, alto),
    );
    this.aviso.set(
      vista
        ? ''
        : 'No se veía tu mano al capturar. Arrastra cada uña a su dedo o vuelve a intentarlo.',
    );
    this.ajustes.set(sinAjustes());
    this.ajusteTodas.set(SIN_AJUSTE);
    this.seleccion.set('todas');
    this.tonos.set(vista ? this.tonosVivo : null);
    this.foto.set({ lienzo, ancho, alto });
    this.estado.set('listo');
  }

  /** Cada cuadro: se busca la mano, se suaviza el movimiento y se dibuja. */
  private readonly bucle = (): void => {
    if (this.estado() !== 'camara' || !this.flujo) return;
    this.cuadro = requestAnimationFrame(this.bucle);
    const video = this.video().nativeElement;
    const lienzo = this.vivo()?.nativeElement;
    const calcas = this.calcas();
    if (!lienzo || !calcas || video.readyState < 2 || !this.seguidor) return;
    const ancho = video.videoWidth;
    const alto = video.videoHeight;
    if (lienzo.width !== ancho || lienzo.height !== alto) {
      lienzo.width = ancho;
      lienzo.height = alto;
    }

    const ahora = performance.now();
    if (video.currentTime !== this.ultimoTiempo) {
      this.ultimoTiempo = video.currentTime;
      const puntos = this.seguidor.detectar(video, ahora);
      if (puntos) {
        const nuevo = colocarEnMano(puntos);
        const antes = this.suave;
        // Si la mano acaba de aparecer, las uñas van directo a su lugar.
        this.suave =
          antes && ahora - this.ultimaMano < MANO_PERDIDA
            ? porDedo((d) => suavizar(antes[d], nuevo[d], 0.5))
            : nuevo;
        this.ultimaMano = ahora;
        // La luz se mide cada 10 cuadros y cambia poco a poco.
        if (this.cuadros++ % 10 === 0) {
          const medidos = this.medirLuz(video, ancho, alto, this.suave);
          const antes = this.tonosVivo;
          this.tonosVivo = antes
            ? porDedo((d) => mezclarTonos(antes[d], medidos[d], 0.35))
            : medidos;
        }
      }
      const visible = ahora - this.ultimaMano < MANO_PERDIDA;
      if (visible !== this.manoVisible()) this.manoVisible.set(visible);
    }

    const ctx = lienzo.getContext('2d')!;
    ctx.save();
    if (this.camara() === 'user') {
      ctx.translate(ancho, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, ancho, alto);
    if (this.manoVisible() && this.suave) {
      this.pintarUnas(ctx, this.suave, calcas, null, this.tonosVivo);
    }
    ctx.restore();
  };

  private apagarFlujo(): void {
    for (const pista of this.flujo?.getTracks() ?? []) pista.stop();
    this.flujo = null;
    const video = this.video()?.nativeElement;
    if (video) video.srcObject = null;
  }

  private detenerCamara(): void {
    cancelAnimationFrame(this.cuadro);
    this.apagarFlujo();
    this.suave = null;
    this.manoVisible.set(false);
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
    tonos: Record<Dedo, Tono> | null,
  ): void {
    ctx.drawImage(foto.lienzo, 0, 0);
    this.pintarUnas(
      ctx,
      porDedo((d) => aplicar(base[d], ajustes[d], todas)),
      calcas,
      seleccion,
      tonos,
    );
  }

  /** Mide la luz de la imagen en una copia de 64 px de ancho. */
  private medirLuz(
    fuente: CanvasImageSource,
    ancho: number,
    alto: number,
    colocaciones: Record<Dedo, Colocacion> | null,
  ): Record<Dedo, Tono> {
    const escala = 64 / ancho;
    const w = 64;
    const h = Math.max(1, Math.round(alto * escala));
    if (!this.muestreo) {
      const lienzo = document.createElement('canvas');
      this.muestreo = lienzo.getContext('2d', { willReadFrequently: true })!;
    }
    const ctx = this.muestreo;
    if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
      ctx.canvas.width = w;
      ctx.canvas.height = h;
    }
    ctx.drawImage(fuente, 0, 0, w, h);
    const muestra: Muestra = ctx.getImageData(0, 0, w, h);
    if (colocaciones) return tonosDeLaFoto(muestra, colocaciones, escala);
    // Sin mano no se sabe dónde están los dedos: solo la luz general.
    const { exposicion, color } = luzGeneral(muestra);
    const tono: Tono = [color[0] * exposicion, color[1] * exposicion, color[2] * exposicion];
    return porDedo(() => tono);
  }

  /** La calca multiplicada por el color de la luz, conservando su transparencia. */
  private calcaTenida(calca: Calca, tono: Tono): HTMLCanvasElement {
    const color = colorDeTono(tono);
    if (color === colorDeTono(TONO_NEUTRO)) return calca.lienzo;
    let cache = this.tenidas.get(calca.lienzo);
    if (!cache) this.tenidas.set(calca.lienzo, (cache = new Map()));
    const lista = cache.get(color);
    if (lista) return lista;
    if (cache.size > 12) cache.clear();
    const lienzo = document.createElement('canvas');
    lienzo.width = calca.lienzo.width;
    lienzo.height = calca.lienzo.height;
    const ctx = lienzo.getContext('2d')!;
    ctx.drawImage(calca.lienzo, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(calca.lienzo, 0, 0);
    cache.set(color, lienzo);
    return lienzo;
  }

  private pintarUnas(
    ctx: CanvasRenderingContext2D,
    colocaciones: Record<Dedo, Colocacion>,
    calcas: Record<Dedo, Calca>,
    seleccion: Seleccion | null,
    tonos: Record<Dedo, Tono> | null,
  ): void {
    const deFoto = !!this.deFoto();
    for (const { valor } of DEDOS) {
      // Las uñas de una foto ya traen su propia luz: la de aquí se aplica a medias.
      const tono = tonos && (deFoto ? mezclarTonos(TONO_NEUTRO, tonos[valor], 0.55) : tonos[valor]);
      const c = colocaciones[valor];
      const calca = calcas[valor];
      const s = c.pxPorMm / calca.pxPorMm;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angulo);
      // Dedo inclinado hacia la cámara: la uña se ve más corta.
      ctx.scale(1, c.escorzo);
      // Sombra suave para que la uña se asiente sobre el dedo.
      ctx.shadowColor = 'rgba(30, 14, 20, 0.35)';
      ctx.shadowBlur = Math.max(2, c.pxPorMm * 0.8);
      ctx.shadowOffsetY = c.pxPorMm * 0.25;
      ctx.drawImage(
        tono ? this.calcaTenida(calca, tono) : calca.lienzo,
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
    this.dibujar(ctx, foto, base, calcas, this.ajustes(), this.ajusteTodas(), null, this.tonos());

    const tam = Math.round(Math.max(14, foto.ancho * 0.028));
    ctx.font = `500 ${tam}px Poppins, system-ui, sans-serif`;
    const texto = 'Nails by Ivonne · probador';
    const w = ctx.measureText(texto).width + tam * 1.4;
    ctx.fillStyle = 'rgba(20, 17, 19, 0.7)';
    ctx.beginPath();
    ctx.roundRect(foto.ancho - w - tam, foto.alto - tam * 2.6, w, tam * 1.8, tam * 0.9);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(texto, foto.ancho - w - tam + tam * 0.7, foto.alto - tam * 1.32);

    const blob = await new Promise<Blob | null>((r) => lienzo.toBlob(r, 'image/jpeg', 0.9));
    return blob ? new File([blob], 'nails-by-ivonne-mi-diseno.jpg', { type: 'image/jpeg' }) : null;
  }

  protected async compartir(): Promise<void> {
    const archivo = await this.imagen();
    if (!archivo) return;
    try {
      await navigator.share({
        files: [archivo],
        text: this.deFoto() ? 'Las uñas que quiero' : describir(this.diseno()),
      });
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
