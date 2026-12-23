import {
  Box3,
  Group,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MEDIDAS } from './contorno';
import { DEDOS, type Dedo, type Diseno, type Vista } from './opciones';
import { AMBIENTE, crearTaller, esFoto, luces, type Liberable, type UnasFoto } from './taller';

/**
 * Escena 3D del probador (Three.js). Se carga aparte, solo en el navegador y solo en
 * esta página: el resto del sitio no descarga Three.js.
 *
 * Todo lo que usa Three.js se importa desde aquí (también las calcas de la foto de la
 * mano), para que quede en un solo archivo que el service worker no precarga.
 */
export { crearEstudio, type Calca, type Estudio } from './retrato';
export type { UnasFoto } from './taller';

export interface Probador {
  actualizar(diseno: Diseno | UnasFoto): void;
  ver(vista: Vista, dedo: Dedo): void;
  /** Imagen (data URL) de lo que se ve ahora, de `ancho` píxeles, con fondo transparente. */
  foto(ancho: number): string;
  destruir(): void;
}

export interface OpcionesProbador {
  /** `false` con "reducir movimiento": sin vaivén ni animaciones al cambiar. */
  movimiento: boolean;
  /** Aire alrededor de la uña cuando se ve una sola (1 = llena el lienzo). */
  aire?: number;
}

interface Tip {
  dedo: Dedo;
  grupo: Group;
  /** Recursos de la uña actual; se liberan al redibujar. */
  recursos: Liberable[];
}

const RAD = Math.PI / 180;

export function montar(
  canvas: HTMLCanvasElement,
  inicial: Diseno | UnasFoto,
  vistaInicial: Vista,
  dedoInicial: Dedo,
  opciones: OpcionesProbador,
): Probador {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  // Al doble también en pantallas normales: la orilla de las uñas sale limpia.
  renderer.setPixelRatio(2);
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const taller = crearTaller(renderer);
  const scene = new Scene();
  scene.environment = taller.ambiente;
  scene.environmentIntensity = AMBIENTE;
  scene.add(...luces());

  const camera = new PerspectiveCamera(28, 1, 1, 3000);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {
    enableZoom: false,
    enablePan: false,
    enableDamping: true,
    dampingFactor: 0.08,
    rotateSpeed: 0.75,
    minAzimuthAngle: -1.35,
    maxAzimuthAngle: 1.35,
    minPolarAngle: 0.85,
    maxPolarAngle: 2.05,
  });
  // En el celular: deslizar de lado gira las uñas, deslizar hacia arriba o abajo mueve la página.
  canvas.style.touchAction = 'pan-y';

  const raiz = new Group();
  scene.add(raiz);

  const tips: Tip[] = DEDOS.map(({ valor }) => {
    const grupo = new Group();
    raiz.add(grupo);
    return { dedo: valor, grupo, recursos: [] };
  });

  let diseno = inicial;
  let vista = vistaInicial;
  let dedo = dedoInicial;
  let interactuo = false;
  let reloj = 0;
  let ultimo = performance.now();

  /** Transición de cámara (al cambiar de vista o de largo) y "latido" al cambiar el diseño. */
  let viaje: {
    desde: Vector3;
    hacia: Vector3;
    mirarDesde: Vector3;
    mirarHacia: Vector3;
    t: number;
  } | null = null;
  let latido = 1;

  function construir(tip: Tip, indice: number): void {
    for (const r of tip.recursos) r.dispose();
    tip.recursos = taller.construir(tip.grupo, diseno, tip.dedo, indice);
  }

  /** Coloca los tips: en abanico (el set) o uno solo al centro. */
  function acomodar(): void {
    for (const tip of tips) {
      const visible = vista === 'set' || tip.dedo === dedo;
      tip.grupo.visible = visible;
      if (vista === 'set') {
        const { angulo, radio } = MEDIDAS[tip.dedo];
        tip.grupo.position.set(
          radio * Math.sin(angulo * RAD),
          radio * Math.cos(angulo * RAD) - 60,
          0,
        );
        tip.grupo.rotation.set(-0.22, 0, -angulo * RAD, 'YXZ');
      } else {
        tip.grupo.position.set(0, 0, 0);
        tip.grupo.rotation.set(-0.2, 0, 0);
      }
    }
  }

  /** Encuadre de lo visible. Con `mantener`, se conserva el ángulo desde el que se mira. */
  function encuadre(mantener: boolean): { posicion: Vector3; objetivo: Vector3 } {
    raiz.updateMatrixWorld(true);
    const caja = new Box3();
    for (const tip of tips) if (tip.grupo.visible) caja.expandByObject(tip.grupo);
    const centro = caja.getCenter(new Vector3());
    const tam = caja.getSize(new Vector3());
    const tan = Math.tan((camera.fov * RAD) / 2);
    const distancia =
      Math.max(tam.y / 2 / tan, tam.x / 2 / (tan * camera.aspect)) *
        (vista === 'set' ? 1.12 : (opciones.aire ?? 1.85)) +
      tam.z / 2;
    const direccion = mantener
      ? camera.position.clone().sub(controls.target).normalize()
      : new Vector3(0, 0.12, 1).normalize();
    return { posicion: centro.clone().add(direccion.multiplyScalar(distancia)), objetivo: centro };
  }

  function encuadrar(animar: boolean, mantener: boolean): void {
    const { posicion, objetivo } = encuadre(mantener);
    if (!animar || !opciones.movimiento) {
      camera.position.copy(posicion);
      controls.target.copy(objetivo);
      viaje = null;
      controls.update();
      return;
    }
    viaje = {
      desde: camera.position.clone(),
      hacia: posicion,
      mirarDesde: controls.target.clone(),
      mirarHacia: objetivo,
      t: 0,
    };
  }

  function medir(): void {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const suavizar = (t: number) => 1 - Math.pow(1 - t, 3);

  function cuadro(ahora: number): void {
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    reloj += dt;

    if (viaje) {
      viaje.t = Math.min(1, viaje.t + dt / 0.55);
      const k = suavizar(viaje.t);
      camera.position.lerpVectors(viaje.desde, viaje.hacia, k);
      controls.target.lerpVectors(viaje.mirarDesde, viaje.mirarHacia, k);
      if (viaje.t >= 1) viaje = null;
    }
    // Vaivén suave hasta que la clienta toca la vista.
    if (opciones.movimiento && !interactuo) raiz.rotation.y = Math.sin(reloj * 0.55) * 0.24;
    if (latido < 1) {
      latido = Math.min(1, latido + dt / 0.3);
      const s = 0.965 + 0.035 * suavizar(latido);
      for (const tip of tips) tip.grupo.scale.setScalar(s);
    }
    controls.update();
    renderer.render(scene, camera);
  }

  // Solo se dibuja mientras la vista está en pantalla.
  let corriendo = false;
  const arrancar = (si: boolean) => {
    if (si === corriendo) return;
    corriendo = si;
    ultimo = performance.now();
    renderer.setAnimationLoop(si ? cuadro : null);
  };
  const visible = new IntersectionObserver(([e]) => arrancar(e.isIntersecting));
  visible.observe(canvas);
  const tamano = new ResizeObserver(() => {
    medir();
    encuadrar(false, true);
  });
  tamano.observe(canvas);
  const alTocar = () => {
    interactuo = true;
    viaje = null;
  };
  controls.addEventListener('start', alTocar);

  medir();
  tips.forEach(construir);
  acomodar();
  encuadrar(false, false);

  return {
    actualizar(nuevo: Diseno | UnasFoto): void {
      const cambiaTamano =
        esFoto(nuevo) ||
        esFoto(diseno) ||
        nuevo.forma !== diseno.forma ||
        nuevo.largo !== diseno.largo;
      diseno = nuevo;
      tips.forEach(construir);
      if (cambiaTamano) encuadrar(true, true);
      if (opciones.movimiento) latido = 0;
    },
    ver(nuevaVista: Vista, nuevoDedo: Dedo): void {
      vista = nuevaVista;
      dedo = nuevoDedo;
      raiz.rotation.y = 0;
      acomodar();
      encuadrar(true, false);
    },
    foto(ancho: number): string {
      // Se dibuja y se copia en el mismo momento: sin eso el lienzo WebGL ya estaría vacío.
      renderer.render(scene, camera);
      const alto = Math.round((canvas.height / canvas.width) * ancho);
      const copia = document.createElement('canvas');
      copia.width = ancho;
      copia.height = alto;
      const ctx = copia.getContext('2d')!;
      // La misma sombra que tienen en pantalla (--sombra-unas), para que se vean sobre claro.
      ctx.shadowColor = 'rgb(94 44 62 / 0.42)';
      ctx.shadowBlur = ancho * 0.028;
      ctx.shadowOffsetY = ancho * 0.012;
      ctx.drawImage(canvas, 0, 0, ancho, alto);
      const webp = copia.toDataURL('image/webp', 0.86);
      // Safari antiguo no sabe hacer WebP y devuelve PNG; así está bien.
      return webp;
    },
    destruir(): void {
      renderer.setAnimationLoop(null);
      visible.disconnect();
      tamano.disconnect();
      controls.removeEventListener('start', alTocar);
      controls.dispose();
      for (const tip of tips) for (const r of tip.recursos) r.dispose();
      taller.liberar();
      renderer.dispose();
      // Los teléfonos permiten pocos lienzos 3D a la vez: se devuelve de inmediato.
      renderer.forceContextLoss();
    },
  };
}
