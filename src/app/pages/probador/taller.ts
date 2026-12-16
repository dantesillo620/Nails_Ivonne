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
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { contorno, malla, type Contorno } from './contorno';
import {
  planDe,
  type Acabado,
  type Arreglo,
  type Dedo,
  type Diseno,
  type Pedreria,
} from './opciones';
import { pintar } from './pintura';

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

/**
 * Fuerza de los reflejos del ambiente. Más alto aclara de más los tonos medios
 * (un gris se veía casi blanco).
 */
export const AMBIENTE = 0.7;

/** Luz principal y contraluz rosado; las dos vistas usan las mismas. */
export function luces(): DirectionalLight[] {
  const clave = new DirectionalLight('#ffffff', 1.1);
  clave.position.set(40, 70, 90);
  const contra = new DirectionalLight('#ffd6df', 0.8);
  contra.position.set(-70, 30, -50);
  return [clave, contra];
}

/** Aspereza y metal de la base según el acabado (para el mapa de los detalles de metal). */
const SUPERFICIE: Record<Acabado, { aspereza: number; metal: number }> = {
  brillante: { aspereza: 0.3, metal: 0 },
  mate: { aspereza: 0.8, metal: 0 },
  cromado: { aspereza: 0.1, metal: 1 },
  glitter: { aspereza: 0.28, metal: 0.55 },
  aurora: { aspereza: 0.2, metal: 0 },
};

/**
 * Mapa de metal y aspereza: la base conserva su acabado y los detalles dorados o
 * plateados se vuelven metal pulido. Three.js lee la aspereza en verde y el metal en azul.
 */
function mapaDeMetal(acabado: Acabado, mascara: HTMLCanvasElement): HTMLCanvasElement {
  const { aspereza, metal } = SUPERFICIE[acabado];
  const mapa = document.createElement('canvas');
  mapa.width = mascara.width;
  mapa.height = mascara.height;
  const ctx = mapa.getContext('2d')!;
  ctx.fillStyle = `rgb(0, ${Math.round(aspereza * 255)}, ${Math.round(metal * 255)})`;
  ctx.fillRect(0, 0, mapa.width, mapa.height);
  const detalles = document.createElement('canvas');
  detalles.width = mascara.width;
  detalles.height = mascara.height;
  const dtx = detalles.getContext('2d')!;
  dtx.drawImage(mascara, 0, 0);
  dtx.globalCompositeOperation = 'source-in';
  dtx.fillStyle = 'rgb(0, 40, 255)';
  dtx.fillRect(0, 0, mapa.width, mapa.height);
  ctx.drawImage(detalles, 0, 0);
  return mapa;
}

function materialDe(
  acabado: Acabado,
  mapa: Texture,
  relieve: Texture | null,
  metal: Texture | null,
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
  if (metal) {
    // El mapa ya trae la aspereza y el metal de la base y de los detalles.
    Object.assign(m, { metalness: 1, roughness: 1, metalnessMap: metal, roughnessMap: metal });
  }
  return m;
}

export function crearTaller(renderer: WebGLRenderer): Taller {
  const anisotropia = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pmrem = new PMREMGenerator(renderer);
  const ambiente = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  // Pedrería. Cristal: facetas planas que reflejan el ambiente, con un toque tornasol.
  const facetas = new IcosahedronGeometry(1, 1);
  const esfera = new SphereGeometry(1, 24, 16);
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
  const perlaMat = new MeshPhysicalMaterial({
    color: '#f6f0e6',
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    sheen: 1,
    sheenRoughness: 0.4,
    sheenColor: new Color('#ffe9f0'),
    iridescence: 0.6,
    iridescenceIOR: 1.4,
  });
  const oroMat = new MeshPhysicalMaterial({
    color: '#d8b46a',
    metalness: 1,
    roughness: 0.18,
    envMapIntensity: 1.6,
  });
  const gemasMat = ['#1f9d63', '#7b4bc4', '#e2559a', '#2f7bd8', '#f0b429'].map(
    (tono) =>
      new MeshPhysicalMaterial({
        color: tono,
        metalness: 0.5,
        roughness: 0,
        flatShading: true,
        envMapIntensity: 2.5,
        emissive: tono,
        emissiveIntensity: 0.25,
      }),
  );
  const reversoMat = new MeshPhysicalMaterial({
    color: '#f2e8e1',
    roughness: 0.45,
    side: DoubleSide,
  });

  function piedra(tipo: Exclude<Pedreria, 'ninguna' | 'mono'>, n: number): Mesh {
    switch (tipo) {
      case 'cristales':
        return new Mesh(facetas, cristalMat);
      case 'gemas':
        return new Mesh(facetas, gemasMat[n % gemasMat.length]);
      case 'perlas':
        return new Mesh(esfera, perlaMat);
      case 'oro':
        return new Mesh(esfera, oroMat);
    }
  }

  /** Moño de metal: dos lazos, dos colitas y el nudo. */
  function mono(tam: number): Group {
    const g = new Group();
    for (const lado of [-1, 1]) {
      const lazo = new Mesh(esfera, oroMat);
      lazo.scale.set(0.5 * tam, 0.3 * tam, 0.16 * tam);
      lazo.position.set(lado * 0.42 * tam, 0.06 * tam, 0);
      lazo.rotation.z = lado * 0.35;
      const cola = new Mesh(esfera, oroMat);
      cola.scale.set(0.13 * tam, 0.42 * tam, 0.1 * tam);
      cola.position.set(lado * 0.2 * tam, -0.42 * tam, 0);
      cola.rotation.z = lado * -0.45;
      g.add(lazo, cola);
    }
    const nudo = new Mesh(esfera, oroMat);
    nudo.scale.set(0.17 * tam, 0.17 * tam, 0.15 * tam);
    g.add(nudo);
    return g;
  }

  /** Dónde va cada piedra en la uña: [x, y, radio] en mm. */
  function lugares(c: Contorno, arreglo: Arreglo, semilla: number): [number, number, number][] {
    const a = c.ancho;
    const L = c.largo;
    switch (arreglo) {
      case 'cuticula':
        return [
          [0, 0.3 * a, 0.085 * a],
          [-0.15 * a, 0.36 * a, 0.065 * a],
          [0.15 * a, 0.36 * a, 0.065 * a],
          [-0.26 * a, 0.45 * a, 0.045 * a],
          [0.26 * a, 0.45 * a, 0.045 * a],
        ];
      case 'linea': {
        const fin = Math.min(L - 0.3 * a, 0.75 * L);
        return Array.from({ length: 5 }, (_, i) => {
          const t = i / 4;
          return [0, 0.25 * a + (fin - 0.25 * a) * t, (0.085 - 0.035 * t) * a];
        });
      }
      case 'punta': {
        // Sobre la línea del francés, siguiendo su curva.
        const centro = L - (0.26 * a + 0.5 * Math.max(0, L - a));
        return [-2, -1, 0, 1, 2].map((k) => {
          const y0 = centro - 0.24 * a * (k / 2.6) ** 2;
          const x = (k / 2.6) * Math.min(c.medioAncho(y0) * 0.95, a * 0.45);
          const r = (k === 0 ? 0.075 : Math.abs(k) === 1 ? 0.06 : 0.045) * a;
          return [x, centro - 0.24 * a * ((2 * x) / a) ** 2, r];
        });
      }
      case 'esparcida': {
        let s = semilla;
        const azar = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
        const puestos: [number, number, number][] = [];
        for (let intento = 0; intento < 80 && puestos.length < 7; intento++) {
          const y = (0.18 + azar() * 0.68) * L;
          const r = (0.04 + azar() * 0.035) * a;
          const x = (azar() * 2 - 1) * Math.max(0, c.medioAncho(y) - r * 1.6);
          if (puestos.every(([px, py, pr]) => Math.hypot(px - x, py - y) > pr + r + 0.4)) {
            puestos.push([x, y, r]);
          }
        }
        return puestos;
      }
    }
  }

  function ponerPedreria(
    grupo: Group,
    c: Contorno,
    tipo: Pedreria,
    arreglo: Arreglo,
    semilla: number,
  ): void {
    if (tipo === 'ninguna') return;
    const sitios = lugares(c, arreglo, semilla);
    if (tipo === 'mono') {
      // Un moño por uña, en el lugar principal del arreglo.
      const [x, y] = arreglo === 'esparcida' ? [0, 0.45 * c.largo] : sitios[0];
      const m = mono(0.42 * c.ancho);
      m.position.set(x, y, c.altura(x, y) + 0.04 * c.ancho);
      m.rotation.z = arreglo === 'esparcida' ? 0.25 : 0;
      grupo.add(m);
      return;
    }
    const redonda = tipo === 'perlas' || tipo === 'oro';
    sitios.forEach(([x, y, r], i) => {
      const p = piedra(tipo, i);
      const tam = redonda ? r * 0.85 : r;
      p.position.set(x, y, c.altura(x, y) + tam * (redonda ? 0.35 : 0.2));
      p.scale.set(tam, tam, tam * (redonda ? 0.75 : 0.45));
      p.rotation.z = i * 0.7;
      grupo.add(p);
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

      const plan = planDe(diseno, dedo);
      const semilla = 1234 + indice * 977;
      const lienzos = pintar(c, {
        estilo: plan.estilo,
        color: plan.color,
        color2: plan.color2,
        metalico: plan.metalico,
        glitter: plan.acabado === 'glitter',
        semilla,
      });
      const mapa = new CanvasTexture(lienzos.color);
      mapa.colorSpace = SRGBColorSpace;
      mapa.anisotropy = anisotropia;
      const relieve = lienzos.relieve ? new CanvasTexture(lienzos.relieve) : null;
      if (relieve) relieve.anisotropy = anisotropia;
      const metal = lienzos.metal
        ? new CanvasTexture(mapaDeMetal(plan.acabado, lienzos.metal))
        : null;
      const mat = materialDe(plan.acabado, mapa, relieve, metal);

      grupo.add(new Mesh(geo, [mat, reversoMat]));
      ponerPedreria(grupo, c, plan.pedreria, plan.arreglo, semilla);

      return [geo, mapa, mat, relieve, metal].filter((r): r is NonNullable<typeof r> => !!r);
    },
    liberar() {
      for (const r of [ambiente, facetas, esfera, cristalMat, perlaMat, oroMat, reversoMat]) {
        r.dispose();
      }
      for (const g of gemasMat) g.dispose();
    },
  };
}
