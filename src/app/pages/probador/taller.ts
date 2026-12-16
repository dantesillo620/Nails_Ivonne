import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshPhysicalMaterial,
  PMREMGenerator,
  SRGBColorSpace,
  Texture,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { contorno, malla, type Contorno } from './contorno';
import type { Acabado, Dedo, Diseno } from './opciones';
import { pintar, type Pintura } from './pintura';

/**
 * Taller de uñas 3D: arma la malla, la pintura y el material de cada tip.
 * Lo usan la vista que se gira (escena.ts) y las calcas para la foto de la mano (retrato.ts).
 */

export interface Liberable {
  dispose(): void;
}

export interface Taller {
  /** Reflejos del ambiente (va en `scene.environment`). */
  ambiente: Texture;
  /** Llena el grupo con la uña de ese dedo; devuelve lo que hay que liberar después. */
  construir(grupo: Group, diseno: Diseno, dedo: Dedo, indice: number): Liberable[];
  liberar(): void;
}

const PLATA = '#d9d9df';
const ORO = '#c9a55a';

/** Luz principal y contraluz rosado; las dos vistas usan las mismas. */
export function luces(): DirectionalLight[] {
  const clave = new DirectionalLight('#ffffff', 1.4);
  clave.position.set(40, 70, 90);
  const contra = new DirectionalLight('#ffd6df', 0.8);
  contra.position.set(-70, 30, -50);
  return [clave, contra];
}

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

export function crearTaller(renderer: WebGLRenderer): Taller {
  const anisotropia = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pmrem = new PMREMGenerator(renderer);
  const ambiente = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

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
    lugares.forEach(([x, y, r], i) => {
      const cristal = new Mesh(cristalGeo, cristalMat);
      cristal.position.set(x, y, c.altura(x, y) + r * 0.2);
      cristal.scale.set(r, r, r * 0.45);
      cristal.rotation.z = i * 0.7;
      grupo.add(cristal);
    });
  }

  return {
    ambiente,
    construir(grupo, diseno, dedo, indice) {
      grupo.clear();
      const c = contorno(diseno.forma, diseno.largo, dedo);
      const m = malla(c);
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(m.posiciones, 3));
      geo.setAttribute('uv', new BufferAttribute(m.uvs, 2));
      geo.setIndex(new BufferAttribute(m.indices, 1));
      geo.addGroup(m.frente.inicio, m.frente.cuenta, 0);
      geo.addGroup(m.reverso.inicio, m.reverso.cuenta, 1);
      geo.computeVertexNormals();

      const { pintura, acabado } = pinturaDe(diseno, dedo, 1234 + indice * 977);
      const lienzos = pintar(c, pintura);
      const mapa = new CanvasTexture(lienzos.color);
      mapa.colorSpace = SRGBColorSpace;
      mapa.anisotropy = anisotropia;
      const relieve = lienzos.relieve ? new CanvasTexture(lienzos.relieve) : null;
      if (relieve) relieve.anisotropy = anisotropia;
      const mat = materialDe(acabado, mapa, relieve);

      grupo.add(new Mesh(geo, [mat, reversoMat]));
      if (dedo === 'anular' && diseno.acento === 'brillantes') ponerCristales(grupo, c);

      return relieve ? [geo, mapa, mat, relieve] : [geo, mapa, mat];
    },
    liberar() {
      for (const r of [ambiente, cristalGeo, cristalMat, reversoMat]) r.dispose();
    },
  };
}
