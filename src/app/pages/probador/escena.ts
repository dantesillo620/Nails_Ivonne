import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MEDIDAS, contorno, malla, type Contorno } from './contorno';
import { DEDOS, type Acabado, type Dedo, type Diseno, type Vista } from './opciones';
import { pintar, type Pintura } from './pintura';

/**
 * Escena 3D del probador (Three.js). Se carga aparte, solo en el navegador y solo en
 * esta página: el resto del sitio no descarga Three.js.
 */

export interface Probador {
  actualizar(diseno: Diseno): void;
  ver(vista: Vista, dedo: Dedo): void;
  destruir(): void;
}

export interface OpcionesProbador {
  /** `false` con "reducir movimiento": sin vaivén ni animaciones al cambiar. */
  movimiento: boolean;
}

interface Tip {
  dedo: Dedo;
  grupo: Group;
  /** Recursos de la uña actual; se liberan al redibujar. */
  recursos: { dispose(): void }[];
}

const RAD = Math.PI / 180;
const PLATA = '#d9d9df';
const ORO = '#c9a55a';

/** Lo que lleva cada dedo: el diseño elegido, salvo el anular si hay acento. */
function pinturaDe(d: Diseno, dedo: Dedo, semilla: number): { pintura: Pintura; acabado: Acabado } {
  if (dedo === 'anular' && d.acento === 'glitter') {
    return { pintura: { estilo: 'liso', color: ORO, glitter: true, semilla }, acabado: 'glitter' };
  }
  if (dedo === 'anular' && d.acento === 'cromo') {
    return {
      pintura: { estilo: 'liso', color: PLATA, glitter: false, semilla },
      acabado: 'cromado',
    };
  }
  return {
    pintura: { estilo: d.estilo, color: d.color, glitter: d.acabado === 'glitter', semilla },
    acabado: d.acabado,
  };
}

function materialDe(
  acabado: Acabado,
  mapa: Texture,
  relieve: Texture | null,
): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ map: mapa, side: DoubleSide });
  switch (acabado) {
    case 'brillante':
      Object.assign(m, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 });
      break;
    case 'mate':
      Object.assign(m, { roughness: 0.8, sheen: 0.3, sheenRoughness: 0.8 });
      m.sheenColor = new Color('#ffffff');
      break;
    case 'cromado':
      Object.assign(m, {
        metalness: 1,
        roughness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.35,
      });
      break;
    case 'glitter':
      Object.assign(m, {
        metalness: 0.55,
        roughness: 0.28,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
      });
      if (relieve) {
        m.normalMap = relieve;
        m.normalScale = new Vector2(1.3, 1.3);
      }
      break;
    case 'aurora':
      Object.assign(m, {
        roughness: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        iridescence: 1,
        iridescenceIOR: 1.35,
      });
      m.iridescenceThicknessRange = [180, 680];
      break;
  }
  return m;
}

export function montar(
  canvas: HTMLCanvasElement,
  inicial: Diseno,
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const anisotropia = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const ambiente = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = ambiente;

  const clave = new DirectionalLight('#ffffff', 1.4);
  clave.position.set(40, 70, 90);
  const contra = new DirectionalLight('#ffd6df', 0.8);
  contra.position.set(-70, 30, -50);
  scene.add(clave, contra);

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

  // Cristal: facetas planas que reflejan el ambiente, con un toque tornasol.
  const cristalGeo = new IcosahedronGeometry(1, 1);
  const cristalMat = new MeshPhysicalMaterial({
    color: '#ffffff',
    metalness: 0.9,
    roughness: 0,
    flatShading: true,
    envMapIntensity: 3,
    emissive: '#ffffff',
    emissiveIntensity: 0.12,
    iridescence: 1,
    iridescenceIOR: 1.8,
  });
  const reversoMat = new MeshPhysicalMaterial({
    color: '#f2e8e1',
    roughness: 0.45,
    side: DoubleSide,
  });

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
    tip.recursos = [];
    tip.grupo.clear();

    const c = contorno(diseno.forma, diseno.largo, tip.dedo);
    const m = malla(c);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(m.posiciones, 3));
    geo.setAttribute('uv', new BufferAttribute(m.uvs, 2));
    geo.setIndex(new BufferAttribute(m.indices, 1));
    geo.addGroup(m.frente.inicio, m.frente.cuenta, 0);
    geo.addGroup(m.reverso.inicio, m.reverso.cuenta, 1);
    geo.computeVertexNormals();

    const { pintura, acabado } = pinturaDe(diseno, tip.dedo, 1234 + indice * 977);
    const lienzos = pintar(c, pintura);
    const mapa = new CanvasTexture(lienzos.color);
    mapa.colorSpace = SRGBColorSpace;
    mapa.anisotropy = anisotropia;
    const relieve = lienzos.relieve ? new CanvasTexture(lienzos.relieve) : null;
    if (relieve) relieve.anisotropy = anisotropia;
    const mat = materialDe(acabado, mapa, relieve);

    const una = new Mesh(geo, [mat, reversoMat]);
    tip.grupo.add(una);
    tip.recursos.push(geo, mapa, mat);
    if (relieve) tip.recursos.push(relieve);

    if (tip.dedo === 'anular' && diseno.acento === 'brillantes') ponerCristales(tip.grupo, c);
  }

  /** Tres cristales en V cerca de la cutícula, más dos pequeños a los lados. */
  function ponerCristales(grupo: Group, c: Contorno): void {
    const a = c.ancho;
    const lugares: [number, number, number][] = [
      [0, 0.3 * a, 0.085 * a],
      [-0.15 * a, 0.36 * a, 0.065 * a],
      [0.15 * a, 0.36 * a, 0.065 * a],
      [-0.26 * a, 0.45 * a, 0.045 * a],
      [0.26 * a, 0.45 * a, 0.045 * a],
    ];
    for (const [x, y, r] of lugares) {
      const cristal = new Mesh(cristalGeo, cristalMat);
      cristal.position.set(x, y, c.altura(x, y) + r * 0.2);
      cristal.scale.set(r, r, r * 0.45);
      cristal.rotation.z = Math.random() * Math.PI;
      grupo.add(cristal);
    }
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
        (vista === 'set' ? 1.12 : 1.85) +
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
    actualizar(nuevo: Diseno): void {
      const cambiaTamano = nuevo.forma !== diseno.forma || nuevo.largo !== diseno.largo;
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
    destruir(): void {
      renderer.setAnimationLoop(null);
      visible.disconnect();
      tamano.disconnect();
      controls.removeEventListener('start', alTocar);
      controls.dispose();
      for (const tip of tips) for (const r of tip.recursos) r.dispose();
      for (const r of [cristalGeo, cristalMat, reversoMat, ambiente] as (
        Material | Texture | BufferGeometry
      )[])
        r.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
