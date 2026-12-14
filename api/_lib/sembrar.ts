import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from './db';
import { AGENDA_INICIAL } from './agenda';
import { cifrar } from './clave';

interface CatalogoArchivo {
  categorias: { id: string; nombre: string }[];
  trabajos: {
    id: string;
    titulo: string;
    alt: string;
    categoria?: string;
    destacado?: boolean;
    imagen: { base: string; width: number; height: number; widths: number[] };
  }[];
}

export async function migrar(db: Db): Promise<void> {
  const sql = await readFile(join(__dirname, 'esquema.sql'), 'utf8');
  // Sin comentarios y una sentencia a la vez (el driver de Postgres no acepta varias con parámetros).
  const sentencias = sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of sentencias) await db.query(s);
}

/**
 * Catálogo inicial desde src/app/data/catalogo.json (la copia del sitio) y el horario del
 * estudio. No toca lo que ya existe, así que se puede repetir sin perder cambios del panel.
 */
export async function sembrar(db: Db, raiz = process.cwd()): Promise<{ categorias: number; trabajos: number }> {
  const datos = JSON.parse(await readFile(join(raiz, 'src/app/data/catalogo.json'), 'utf8')) as CatalogoArchivo;
  let categorias = 0;
  let trabajos = 0;

  for (const [i, c] of datos.categorias.entries()) {
    const r = await db.query(
      'insert into categorias (slug, nombre, orden) values ($1, $2, $3) on conflict (slug) do nothing returning id',
      [c.id, c.nombre, i + 1],
    );
    categorias += r.length;
  }
  for (const [i, t] of datos.trabajos.entries()) {
    const r = await db.query(
      `insert into trabajos (codigo, titulo, alt, categoria_id, destacado, visible, orden,
                             imagen_base, imagen_ancho, imagen_alto, imagen_anchos)
       values ($1, $2, $3, (select id from categorias where slug = $4), $5, true, $6, $7, $8, $9, $10)
       on conflict (codigo) do nothing returning id`,
      [
        t.id,
        t.titulo,
        t.alt,
        t.categoria ?? null,
        t.destacado === true,
        i + 1,
        t.imagen.base,
        t.imagen.width,
        t.imagen.height,
        t.imagen.widths.join(','),
      ],
    );
    trabajos += r.length;
  }
  await db.query(`insert into ajustes (clave, valor) values ('agenda', $1::jsonb) on conflict (clave) do nothing`, [
    JSON.stringify(AGENDA_INICIAL),
  ]);
  return { categorias, trabajos };
}

/** Crea la cuenta del panel o le cambia la contraseña si ya existe. */
export async function guardarUsuario(db: Db, email: string, nombre: string, password: string): Promise<'creada' | 'actualizada'> {
  const correo = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 190) throw new Error('Ese correo no es válido.');
  if (nombre.trim() === '' || nombre.length > 80) throw new Error('Escribe un nombre (máximo 80 caracteres).');
  if (password.length < 10) throw new Error('La contraseña necesita al menos 10 caracteres.');
  const [fila] = await db.query<{ nueva: boolean }>(
    `insert into usuarios (email, nombre, password) values ($1, $2, $3)
     on conflict (email) do update set nombre = excluded.nombre, password = excluded.password, modified = now()
     returning (xmax = 0) as nueva`,
    [correo, nombre.trim(), await cifrar(password)],
  );
  return fila?.nueva ? 'creada' : 'actualizada';
}
