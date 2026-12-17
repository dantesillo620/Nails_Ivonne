import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FotosCitaService } from '../../../core/fotos-cita.service';
import { leerFoto, type Foto } from '../foto';
import { tocaUna, type Punto } from '../colocar';
import { DEDOS, FORMAS, type Dedo, type Forma } from '../opciones';
import type { Calca } from '../retrato';
import {
  ajustarTrazo,
  calcasDeFoto,
  fuenteDe,
  puntaDe,
  recorteAlCentro,
  recorteDeTrazo,
  trazoUna,
  unasDeMano,
  type Hallazgo,
  type Recorte,
  type Recortes,
} from './recorte';

/** Parte de la foto que se ve (en píxeles de la foto). */
interface Encuadre {
  x: number;
  y: number;
  ancho: number;
}

type Gesto =
  { tipo: 'trazo'; desde: Punto; hasta: Punto } | { tipo: 'punta' | 'cuticula'; inicio: Recorte };

/** Ancho del lienzo en píxeles; en pantalla se ajusta al espacio disponible. */
const ANCHO_LIENZO = 1000;
/** Con menos que esto, las uñas encontradas no convencen y es mejor marcarlas a mano. */
const NOTA_MINIMA = 0.95;
const NOTA_BUENA = 1.3;
/** Orden en que se van marcando los dedos a mano. */
const ORDEN: readonly Dedo[] = ['medio', 'anular', 'indice', 'menique', 'pulgar'];

/**
 * "¿Ya traes tu diseño?": la clienta sube la foto de unas uñas (de internet, de una amiga…),
 * se recortan y se convierten en calcas para verlas sobre su propia mano.
 *
 * Primero se buscan solas. Si alguna no queda, pasa el dedo sobre ella de la cutícula a la
 * punta y el contorno se acomoda al borde. Todo ocurre en el teléfono; la foto solo se
 * manda a Ivonne si la clienta la adjunta a su cita.
 */
@Component({
  selector: 'app-referencia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './referencia.html',
  styleUrl: './referencia.scss',
})
export class Referencia {
  /** Abre la primera foto adjunta a la cita (enlace "Probarla en mi mano" de la agenda). */
  readonly desdeCita = input(false);
  /** Las uñas recortadas, o null si no hay foto. */
  readonly calcas = output<Record<Dedo, Calca> | null>();
  readonly probar = output<void>();
  readonly agendar = output<void>();

  private readonly fotosCita = inject(FotosCitaService);
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly tira = viewChild<ElementRef<HTMLCanvasElement>>('tira');

  protected readonly dedos = DEDOS;
  protected readonly formas = FORMAS;
  protected readonly estado = signal<'inicio' | 'trabajando' | 'listo'>('inicio');
  protected readonly mensaje = signal('');
  protected readonly error = signal('');

  private readonly foto = signal<Foto | null>(null);
  protected readonly recortes = signal<Recortes | null>(null);
  protected readonly forma = signal<Forma>('almendra');
  protected readonly seleccion = signal<Dedo>('medio');
  /** Si se encontró la mano, cada trazo va al dedo más cercano. */
  protected readonly hallada = signal(false);
  private readonly encuadre = signal<Encuadre | null>(null);
  /** Los puntos para ajustar salen al tocar una uña; si no, estorbarían para marcarla. */
  private readonly conPuntos = signal(false);
  private readonly trazo = signal<{ desde: Punto; hasta: Punto } | null>(null);

  protected readonly visibles = computed(() => {
    const r = this.recortes();
    return r ? DEDOS.filter((d) => r[d.valor].visible).length : 0;
  });
  protected readonly actual = computed(() => this.recortes()?.[this.seleccion()] ?? null);
  /** Ancho de la uña elegida como porcentaje de su largo (lo que mueve el control). */
  protected readonly anchoRelativo = computed(() =>
    Math.round(100 / (this.actual()?.proporcion ?? 1.6)),
  );
  protected readonly nombreDedo = computed(() => nombre(this.seleccion()));
  protected readonly nombreFuente = computed(() => {
    const r = this.recortes();
    return r ? nombre(fuenteDe(r, this.seleccion())) : '';
  });

  private gesto: Gesto | null = null;
  private readonly dedosEnPantalla = new Map<number, Punto>();
  private pellizco: { distancia: number; centro: Punto; encuadre: Encuadre } | null = null;
  private lectura = 0;

  private readonly recortadas = computed(() => {
    const foto = this.foto();
    const r = this.recortes();
    const forma = this.forma();
    return foto && r && this.visibles() ? calcasDeFoto(foto.lienzo, r, forma) : null;
  });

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

    effect(() => this.calcas.emit(this.recortadas()));
    effect(() => {
      const lienzo = this.lienzo()?.nativeElement;
      const foto = this.foto();
      const e = this.encuadre();
      const r = this.recortes();
      if (lienzo && foto && e && r) {
        this.dibujar(
          lienzo,
          foto,
          e,
          r,
          this.forma(),
          this.seleccion(),
          this.conPuntos(),
          this.trazo(),
        );
      }
    });
    effect(() => {
      const tira = this.tira()?.nativeElement;
      const calcas = this.recortadas();
      if (tira && calcas) dibujarTira(tira, calcas);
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
    this.estado.set('trabajando');
    this.mensaje.set('Leyendo la foto…');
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
    this.mensaje.set('Buscando las uñas… puede tardar unos segundos.');
    const hallazgo = await this.buscar(foto.lienzo);
    if (turno !== this.lectura) return;

    const recortes = hallazgo?.recortes ?? sinMarcar(foto);
    this.foto.set(foto);
    this.hallada.set(!!hallazgo);
    this.forma.set(hallazgo?.forma ?? 'almendra');
    this.recortes.set(recortes);
    this.conPuntos.set(false);
    this.seleccion.set(hallazgo ? (ORDEN.find((d) => recortes[d].visible) ?? 'medio') : ORDEN[0]);
    this.encuadre.set(hallazgo ? encuadrar(foto, recortes) : completo(foto));
    this.estado.set('listo');
  }

  /** Si el detector no carga (sin internet, navegador viejo), se marcan a mano. */
  private async buscar(foto: HTMLCanvasElement): Promise<Hallazgo | null> {
    let mejor: Hallazgo | null = null;
    try {
      const { buscarManos } = await import('../deteccion');
      await buscarManos(foto, (mano) => {
        const h = unasDeMano(foto, mano);
        if (h && h.nota > (mejor?.nota ?? NOTA_MINIMA)) mejor = h;
        return (mejor?.nota ?? 0) > NOTA_BUENA;
      });
    } catch (e) {
      console.warn('[referencia] sin detección', e);
    }
    return mejor;
  }

  protected elegirDedo(d: Dedo): void {
    this.seleccion.set(d);
    this.conPuntos.set(true);
  }

  protected cambiarAncho(event: Event): void {
    const v = Number((event.target as HTMLInputElement).value) / 100;
    this.cambiar((r) => ({ ...r, ancho: r.ancho * r.proporcion * v, proporcion: 1 / v }));
  }

  /** Si marcó de la punta a la cutícula, la uña queda de cabeza. */
  protected voltear(): void {
    this.cambiar((r) => {
      const p = puntaDe(r);
      return { ...r, x: p.x, y: p.y, angulo: r.angulo + Math.PI };
    });
  }

  protected noSeVe(): void {
    this.cambiar((r) => ({ ...r, visible: false }));
  }

  protected borrarTodas(): void {
    const foto = this.foto();
    if (!foto) return;
    this.recortes.set(sinMarcar(foto));
    this.hallada.set(false);
    this.seleccion.set(ORDEN[0]);
    this.encuadre.set(completo(foto));
  }

  protected quitarFoto(): void {
    this.lectura++;
    this.foto.set(null);
    this.recortes.set(null);
    this.encuadre.set(null);
    this.estado.set('inicio');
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

  private cambiar(f: (r: Recorte) => Recorte): void {
    const d = this.seleccion();
    this.recortes.update((r) => (r ? { ...r, [d]: f(r[d]) } : r));
  }

  // ---------- Gestos sobre la foto ----------

  private enFoto(e: { clientX: number; clientY: number }): Punto {
    const r = this.lienzo()!.nativeElement.getBoundingClientRect();
    const v = this.encuadre()!;
    const k = v.ancho / r.width;
    return { x: v.x + (e.clientX - r.left) * k, y: v.y + (e.clientY - r.top) * k };
  }

  /** Píxeles de la foto que ocupan `n` píxeles de la pantalla. */
  private dePantalla(n: number): number {
    const r = this.lienzo()!.nativeElement.getBoundingClientRect();
    return (n * this.encuadre()!.ancho) / r.width;
  }

  protected alPresionar(e: PointerEvent): void {
    const recortes = this.recortes();
    if (!recortes || (e.pointerType === 'mouse' && e.button !== 0)) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    this.dedosEnPantalla.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.dedosEnPantalla.size === 2) {
      // Segundo dedo: se acerca o se mueve la foto, no se marca nada.
      this.gesto = null;
      this.trazo.set(null);
      this.pellizco = { ...this.medirPellizco(), encuadre: this.encuadre()! };
      return;
    }
    if (this.dedosEnPantalla.size > 2) return;

    const p = this.enFoto(e);
    const elegida = recortes[this.seleccion()];
    if (elegida.visible && this.conPuntos()) {
      const aPunta = distancia(p, puntaDe(elegida));
      const aCuticula = distancia(p, elegida);
      const alcance = Math.min(this.dePantalla(22), elegida.ancho * elegida.proporcion * 0.45);
      if (Math.min(aPunta, aCuticula) < Math.max(alcance, this.dePantalla(9))) {
        this.gesto = { tipo: aPunta < aCuticula ? 'punta' : 'cuticula', inicio: elegida };
        return;
      }
    }
    this.gesto = { tipo: 'trazo', desde: p, hasta: p };
  }

  protected alMover(e: PointerEvent): void {
    if (!this.dedosEnPantalla.has(e.pointerId)) return;
    this.dedosEnPantalla.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pellizco) {
      this.pellizcar();
      return;
    }
    const g = this.gesto;
    if (!g) return;
    const p = this.enFoto(e);
    switch (g.tipo) {
      case 'trazo':
        g.hasta = p;
        this.trazo.set({ desde: g.desde, hasta: p });
        break;
      case 'punta':
        this.cambiar(() => recorteDeTrazo(g.inicio, p, g.inicio.ancho));
        break;
      case 'cuticula':
        this.cambiar(() => recorteDeTrazo(p, puntaDe(g.inicio), g.inicio.ancho));
        break;
    }
  }

  protected alSoltar(e: PointerEvent): void {
    this.dedosEnPantalla.delete(e.pointerId);
    if (this.pellizco) {
      if (this.dedosEnPantalla.size === 0) this.pellizco = null;
      return;
    }
    const g = this.gesto;
    this.gesto = null;
    this.trazo.set(null);
    if (e.type === 'pointerup' && g?.tipo === 'trazo') {
      if (distancia(g.desde, g.hasta) > this.dePantalla(14)) this.marcar(g.desde, g.hasta);
      else this.tocar(g.desde);
    }
  }

  /** Un toque elige la uña y muestra sus puntos; fuera de las uñas, los quita. */
  private tocar(p: Punto): void {
    const r = this.recortes();
    const dedo = r && ORDEN.find((d) => r[d].visible && dentro(p, r[d]));
    if (dedo) this.seleccion.set(dedo);
    this.conPuntos.set(!!dedo);
  }

  /** Una uña marcada con el dedo: se asigna a su dedo y se acomoda al borde. */
  private marcar(desde: Punto, hasta: Punto): void {
    const foto = this.foto();
    const r = this.recortes();
    if (!foto || !r) return;
    let trazo = recorteDeTrazo(desde, hasta);
    let dedo = this.seleccion();
    if (this.hallada()) {
      const medio = { x: (desde.x + hasta.x) / 2, y: (desde.y + hasta.y) / 2 };
      dedo = [...ORDEN].sort(
        (a, b) => distancia(medio, centro(r[a])) - distancia(medio, centro(r[b])),
      )[0];
      // La mano ya dice hacia dónde apunta el dedo: un trazo al revés se endereza solo.
      if (Math.cos(trazo.angulo - r[dedo].angulo) < -0.3) trazo = recorteDeTrazo(hasta, desde);
    } else if (r[dedo].visible) {
      dedo = ORDEN.find((d) => !r[d].visible) ?? dedo;
    }
    const formas = this.visibles() ? [this.forma()] : FORMAS.map((f) => f.valor);
    const listo = ajustarTrazo(foto.lienzo, trazo, formas);
    this.forma.set(listo.forma);
    this.recortes.set({ ...r, [dedo]: listo.recorte });
    this.conPuntos.set(false);
    this.seleccion.set(dedo);
  }

  /** Con teclado: las flechas mueven la uña elegida. */
  protected conTeclas(e: KeyboardEvent): void {
    const r = this.actual();
    if (!r?.visible) return;
    const paso = r.ancho * (e.shiftKey ? 0.2 : 0.05);
    const mov: Record<string, [number, number]> = {
      ArrowLeft: [-paso, 0],
      ArrowRight: [paso, 0],
      ArrowUp: [0, -paso],
      ArrowDown: [0, paso],
    };
    const m = mov[e.key];
    if (!m) return;
    e.preventDefault();
    this.cambiar((x) => ({ ...x, x: x.x + m[0], y: x.y + m[1] }));
  }

  // ---------- Acercar ----------

  private medirPellizco(): { distancia: number; centro: Punto } {
    const [a, b] = [...this.dedosEnPantalla.values()];
    return { distancia: distancia(a, b), centro: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }

  private pellizcar(): void {
    const foto = this.foto();
    const p = this.pellizco;
    if (!foto || !p || this.dedosEnPantalla.size < 2) return;
    const ahora = this.medirPellizco();
    const r = this.lienzo()!.nativeElement.getBoundingClientRect();
    const ancho = limitarAncho(
      foto,
      (p.encuadre.ancho * p.distancia) / Math.max(1, ahora.distancia),
    );
    // El punto de la foto que estaba entre los dedos se queda entre los dedos.
    const k0 = p.encuadre.ancho / r.width;
    const k = ancho / r.width;
    const fx = p.encuadre.x + (p.centro.x - r.left) * k0;
    const fy = p.encuadre.y + (p.centro.y - r.top) * k0;
    this.encuadre.set(
      dentroDe(foto, {
        x: fx - (ahora.centro.x - r.left) * k,
        y: fy - (ahora.centro.y - r.top) * k,
        ancho,
      }),
    );
  }

  /** Botones + y −: se acerca a la uña elegida o al centro de lo que se ve. */
  protected acercar(factor: number): void {
    const foto = this.foto();
    const e = this.encuadre();
    if (!foto || !e) return;
    const ancho = limitarAncho(foto, e.ancho / factor);
    const r = this.actual();
    const c = r?.visible
      ? centro(r)
      : { x: e.x + e.ancho / 2, y: e.y + e.ancho / aspecto(foto) / 2 };
    this.encuadre.set(
      dentroDe(foto, { x: c.x - ancho / 2, y: c.y - ancho / aspecto(foto) / 2, ancho }),
    );
  }

  // ---------- Dibujo ----------

  private dibujar(
    lienzo: HTMLCanvasElement,
    foto: Foto,
    e: Encuadre,
    recortes: Recortes,
    forma: Forma,
    seleccion: Dedo,
    conPuntos: boolean,
    trazo: { desde: Punto; hasta: Punto } | null,
  ): void {
    const alto = Math.round(ANCHO_LIENZO / aspecto(foto));
    if (lienzo.width !== ANCHO_LIENZO || lienzo.height !== alto) {
      lienzo.width = ANCHO_LIENZO;
      lienzo.height = alto;
    }
    const ctx = lienzo.getContext('2d')!;
    const k = ANCHO_LIENZO / e.ancho;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    ctx.setTransform(k, 0, 0, k, -e.x * k, -e.y * k);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(foto.lienzo, 0, 0);
    // Los grosores se piden en píxeles del lienzo.
    const px = 1 / k;

    for (const { valor } of DEDOS) {
      const r = recortes[valor];
      if (!r.visible) continue;
      const elegida = valor === seleccion;
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.angulo);
      const figura = trazoUna(forma, r.proporcion, r.ancho);
      ctx.lineWidth = 8 * px;
      ctx.strokeStyle = 'rgba(44, 12, 25, 0.55)';
      ctx.stroke(figura);
      ctx.lineWidth = (elegida ? 5 : 3) * px;
      ctx.strokeStyle = elegida ? '#ffd7e2' : 'rgba(255, 255, 255, 0.85)';
      ctx.stroke(figura);
      ctx.restore();
      if (!elegida || !conPuntos) continue;
      for (const p of [r, puntaDe(r)]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13 * px, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.lineWidth = 5 * px;
        ctx.strokeStyle = '#8a2346';
        ctx.stroke();
      }
    }

    if (trazo) {
      const angulo = Math.atan2(trazo.hasta.y - trazo.desde.y, trazo.hasta.x - trazo.desde.x);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const [grosor, color] of [
        [14, 'rgba(44, 12, 25, 0.5)'],
        [7, '#ffd7e2'],
      ] as const) {
        ctx.lineWidth = grosor * px;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(trazo.desde.x, trazo.desde.y);
        ctx.lineTo(trazo.hasta.x, trazo.hasta.y);
        for (const lado of [-1, 1]) {
          ctx.moveTo(
            trazo.hasta.x - Math.cos(angulo + lado * 0.6) * 30 * px,
            trazo.hasta.y - Math.sin(angulo + lado * 0.6) * 30 * px,
          );
          ctx.lineTo(trazo.hasta.x, trazo.hasta.y);
        }
        ctx.stroke();
      }
    }
  }
}

const nombre = (d: Dedo) => DEDOS.find((x) => x.valor === d)!.nombre.toLowerCase();
const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);

function centro(r: Recorte): Punto {
  const p = puntaDe(r);
  return { x: (r.x + p.x) / 2, y: (r.y + p.y) / 2 };
}

function dentro(p: Punto, r: Recorte): boolean {
  return tocaUna(
    p,
    { x: r.x, y: r.y, angulo: r.angulo, pxPorMm: 1, escorzo: 1 },
    r.ancho,
    r.ancho * r.proporcion,
  );
}

function sinMarcar(foto: Foto): Recortes {
  const r = recorteAlCentro(foto.ancho, foto.alto);
  return { ...r, medio: { ...r.medio, visible: false } };
}

/** Proporción del lienzo: la de la foto, sin llegar a ser una tira muy alta o muy ancha. */
const aspecto = (f: Foto) => Math.min(1.5, Math.max(0.72, f.ancho / f.alto));

const anchoCompleto = (f: Foto) => Math.max(f.ancho, f.alto * aspecto(f));
const limitarAncho = (f: Foto, ancho: number) =>
  Math.min(anchoCompleto(f), Math.max(anchoCompleto(f) / 12, ancho));

/** Evita que la foto se salga del lienzo; si es más chica que él, queda centrada. */
function dentroDe(foto: Foto, e: Encuadre): Encuadre {
  const alto = e.ancho / aspecto(foto);
  const eje = (v: number, visible: number, total: number) =>
    visible >= total ? (total - visible) / 2 : Math.min(total - visible, Math.max(0, v));
  return { ...e, x: eje(e.x, e.ancho, foto.ancho), y: eje(e.y, alto, foto.alto) };
}

const completo = (foto: Foto) => dentroDe(foto, { x: 0, y: 0, ancho: anchoCompleto(foto) });

/** Acerca la foto a las uñas encontradas. */
function encuadrar(foto: Foto, recortes: Recortes): Encuadre {
  const lista = DEDOS.map((d) => recortes[d.valor]).filter((r) => r.visible);
  const puntos = lista.flatMap((r) => [r, puntaDe(r)]);
  const margen = Math.max(...lista.map((r) => r.ancho)) * 1.4;
  const x0 = Math.min(...puntos.map((p) => p.x)) - margen;
  const x1 = Math.max(...puntos.map((p) => p.x)) + margen;
  const y0 = Math.min(...puntos.map((p) => p.y)) - margen;
  const y1 = Math.max(...puntos.map((p) => p.y)) + margen;
  const ancho = limitarAncho(foto, Math.max(x1 - x0, (y1 - y0) * aspecto(foto)));
  return dentroDe(foto, {
    x: (x0 + x1 - ancho) / 2,
    y: (y0 + y1 - ancho / aspecto(foto)) / 2,
    ancho,
  });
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
