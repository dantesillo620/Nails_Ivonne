import type { Db } from './db';
import { iso } from './http';

/** Fila de `trabajos` con el slug de su categoría. */
export interface FilaTrabajo {
  id: number;
  codigo: string;
  titulo: string;
  alt: string;
  categoria_id: number | null;
  categoria: string | null;
  destacado: boolean;
  visible: boolean;
  orden: number;
  imagen_base: string;
  imagen_ancho: number;
  imagen_alto: number;
  imagen_anchos: string;
  modified: unknown;
}

export const SELECT_TRABAJOS = `
  select t.id, t.codigo, t.titulo, t.alt, t.categoria_id, c.slug as categoria, t.destacado, t.visible,
         t.orden, t.imagen_base, t.imagen_ancho, t.imagen_alto, t.imagen_anchos, t.modified
  from trabajos t left join categorias c on c.id = t.categoria_id`;

export const ORDEN_TRABAJOS = 'order by t.orden asc, t.id asc';

export function anchos(t: Pick<FilaTrabajo, 'imagen_anchos'>): number[] {
  return t.imagen_anchos.split(',').map(Number);
}

export function imagen(t: FilaTrabajo) {
  return { base: t.imagen_base, width: t.imagen_ancho, height: t.imagen_alto, widths: anchos(t) };
}

/** Lo que ve el sitio (GET /catalogo). */
export function trabajoPublico(t: FilaTrabajo) {
  return {
    id: t.codigo,
    titulo: t.titulo,
    alt: t.alt,
    imagen: imagen(t),
    ...(t.categoria !== null ? { categoria: t.categoria } : {}),
    ...(t.destacado ? { destacado: true } : {}),
  };
}

/** Lo que ve el panel: también los ocultos y su id interno. */
export function trabajoPanel(t: FilaTrabajo) {
  return {
    id: t.id,
    codigo: t.codigo,
    titulo: t.titulo,
    alt: t.alt,
    categoria: t.categoria,
    destacado: t.destacado,
    visible: t.visible,
    orden: t.orden,
    imagen: imagen(t),
    modificado: iso(t.modified),
  };
}

export function ruta(t: Pick<FilaTrabajo, 'codigo'>): string {
  return `/disenos/${t.codigo.toLowerCase()}`;
}

/** Imagen JPEG para WhatsApp y redes, junto a las WebP (misma regla que imagenCompartir() del sitio). */
export function imagenCompartir(t: FilaTrabajo): { src: string; width: number; height: number } {
  const width = Math.min(800, t.imagen_ancho);
  return {
    src: t.imagen_base.replace(/\/web\/([^/]+)$/, '/og/$1') + '.jpg',
    width,
    height: Math.round((t.imagen_alto * width) / t.imagen_ancho),
  };
}

export async function categorias(db: Db) {
  return db.query<{ id: string; nombre: string }>(
    'select slug as id, nombre from categorias order by orden asc, id asc',
  );
}

export async function trabajosPublicos(db: Db): Promise<FilaTrabajo[]> {
  return db.query<FilaTrabajo>(`${SELECT_TRABAJOS} where t.visible ${ORDEN_TRABAJOS}`);
}

/** Un diseño visible por código ('ni-25' o 'NI-25'). */
export async function trabajoPublico1(db: Db, codigo: string): Promise<FilaTrabajo | null> {
  const [t] = await db.query<FilaTrabajo>(`${SELECT_TRABAJOS} where t.visible and t.codigo = $1`, [
    codigo.toUpperCase(),
  ]);
  return t ?? null;
}

export async function catalogoPublico(db: Db) {
  const [cats, trabajos] = await Promise.all([categorias(db), trabajosPublicos(db)]);
  return { categorias: cats, trabajos: trabajos.map(trabajoPublico) };
}
