import { Group, NeutralToneMapping, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { MEDIDAS, contorno, contornoDe } from './contorno';
import { DEDOS, type Dedo, type Diseno } from './opciones';
import { AMBIENTE, crearTaller, esFoto, luces, type UnasFoto } from './taller';

/**
 * Calcas para la foto de la mano: cada uña 3D vista de frente, con su brillo y
 * sus reflejos, en una imagen con fondo transparente que se pega sobre el dedo.
 */

export interface Calca {
  lienzo: HTMLCanvasElement;
  /** Píxeles del lienzo por milímetro de uña. */
  pxPorMm: number;
  /** Cutícula (centro de la base de la uña) en píxeles del lienzo. */
  origenX: number;
  origenY: number;
  /** Medidas del tip en milímetros. */
  ancho: number;
  largo: number;
}

export interface Estudio {
  calcas(diseno: Diseno | UnasFoto): Record<Dedo, Calca>;
  liberar(): void;
}

export function crearEstudio(pxPorMm = 16): Estudio {
  const lienzoGl = document.createElement('canvas');
  const renderer = new WebGLRenderer({
    canvas: lienzoGl,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const taller = crearTaller(renderer);
  const scene = new Scene();
  scene.environment = taller.ambiente;
  scene.environmentIntensity = AMBIENTE;
  scene.add(...luces());
  const grupo = new Group();
  scene.add(grupo);
  const camara = new OrthographicCamera(-1, 1, 1, -1, 1, 100);
  camara.position.set(0, 0, 50);

  return {
    calcas(diseno) {
      const calcas = {} as Record<Dedo, Calca>;
      DEDOS.forEach(({ valor: dedo }, i) => {
        const recursos = taller.construir(grupo, diseno, dedo, i);
        const c = esFoto(diseno)
          ? contornoDe(diseno.forma, MEDIDAS[dedo].ancho, diseno.proporcion)
          : contorno(diseno.forma, diseno.largo, dedo);
        const margen = c.ancho * 0.1;
        const izq = -c.ancho / 2 - margen;
        const arriba = c.largo + margen;
        const ancho = Math.round((c.ancho + margen * 2) * pxPorMm);
        const alto = Math.round((c.largo + margen * 2) * pxPorMm);

        renderer.setSize(ancho, alto, false);
        Object.assign(camara, { left: izq, right: -izq, top: arriba, bottom: -margen });
        camara.updateProjectionMatrix();
        renderer.render(scene, camara);

        const lienzo = document.createElement('canvas');
        lienzo.width = ancho;
        lienzo.height = alto;
        lienzo.getContext('2d')!.drawImage(lienzoGl, 0, 0);
        for (const r of recursos) r.dispose();

        calcas[dedo] = {
          lienzo,
          pxPorMm,
          origenX: -izq * pxPorMm,
          origenY: arriba * pxPorMm,
          ancho: c.ancho,
          largo: c.largo,
        };
      });
      grupo.clear();
      return calcas;
    },
    liberar() {
      taller.liberar();
      renderer.dispose();
    },
  };
}
