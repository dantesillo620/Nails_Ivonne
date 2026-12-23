import { randomBytes } from 'node:crypto';
import type { Db } from '../db';
import { esDuplicado } from '../db';
import { leerAjuste, guardarAjuste } from '../ajustes';
import { categorias, ORDEN_TRABAJOS, SELECT_TRABAJOS, trabajoPanel, type FilaTrabajo } from '../catalogo';
import { borrarFoto, FotoInvalida, procesarFoto, revisarFoto, type ImagenProcesada } from '../fotos';
import { booleano, errorDeDatos, json, noEncontrado, texto, type Datos, type Peticion } from '../http';

/**
 * Catálogo desde el panel. Los cambios se ven en el sitio al recargar: el sitio pide el
 * catálogo fresco a /catalogo.
 *
 * Los errores de datos responden 422 con {message, errores: {campo: mensaje}}, con
 * mensajes escritos para mostrárselos a Ivonne tal cual.
 */

async function porId(db: Db, id: number): Promise<FilaTrabajo> {
  const [t] = await db.query<FilaTrabajo>(`${SELECT_TRABAJOS} where t.id = $1`, [id]);
  if (!t) throw noEncontrado();
  return t;
}

/** GET /admin/catalogo: categorías y todos los diseños, también los ocultos. */
export async function catalogoPanel(db: Db): Promise<Response> {
  const [cats, trabajos] = await Promise.all([
    categorias(db),
    db.query<FilaTrabajo>(`${SELECT_TRABAJOS} ${ORDEN_TRABAJOS}`),
  ]);
  return json({ categorias: cats, trabajos: trabajos.map(trabajoPanel) });
}

interface Cambios {
  titulo?: string;
  alt?: string;
  destacado?: boolean;
  visible?: boolean;
  categoria_id?: number | null;
}

/** Lee y revisa los campos que llegaron. 'categoria' llega como slug ('arte') o vacía. */
async function leerCambios(db: Db, d: Datos, nuevo: boolean): Promise<{ cambios: Cambios; errores: Record<string, string> }> {
  const cambios: Cambios = {};
  const errores: Record<string, string> = {};

  if (nuevo || d['titulo'] !== undefined) {
    const titulo = texto(d['titulo']);
    if (titulo === null) errores['titulo'] = 'Escribe un título.';
    else if (titulo.length > 120) errores['titulo'] = 'Usa como máximo 120 caracteres.';
    else cambios.titulo = titulo;
  }
  if (nuevo || d['alt'] !== undefined) {
    const alt = texto(d['alt']);
    if (alt === null) errores['alt'] = 'Describe la foto para quien no puede verla.';
    else if (alt.length > 255) errores['alt'] = 'Usa como máximo 255 caracteres.';
    else cambios.alt = alt;
  }
  for (const campo of ['destacado', 'visible'] as const) {
    if (d[campo] !== undefined && d[campo] !== null) cambios[campo] = booleano(d[campo]);
  }
  if (d['categoria'] !== undefined && d['categoria'] !== null) {
    const slug = String(d['categoria']);
    if (slug === '') {
      cambios.categoria_id = null;
    } else {
      const [c] = await db.query<{ id: number }>('select id from categorias where slug = $1', [slug]);
      if (c) cambios.categoria_id = c.id;
      else errores['categoria'] = 'Esa categoría no existe.';
    }
  }
  return { cambios, errores };
}

/**
 * Siguiente código libre ('NI-37'). Se recuerda el último número usado para no repetir el
 * código de un diseño borrado (su página pudo haberse compartido por WhatsApp).
 */
async function siguienteCodigo(db: Db): Promise<string> {
  const ajuste = await leerAjuste<{ ultimoNumero?: number }>(db, 'catalogo', {});
  let maximo = Number(ajuste.ultimoNumero ?? 0);
  for (const { codigo } of await db.query<{ codigo: string }>('select codigo from trabajos')) {
    const m = /^NI-(\d+)$/.exec(codigo);
    if (m) maximo = Math.max(maximo, Number(m[1]));
  }
  const siguiente = maximo + 1;
  await guardarAjuste(db, 'catalogo', { ...ajuste, ultimoNumero: siguiente });
  return `NI-${String(siguiente).padStart(2, '0')}`;
}

/**
 * POST /admin/trabajos (multipart): foto, titulo, alt, categoria, destacado, visible.
 * El diseño nuevo recibe el siguiente código y aparece primero en el catálogo.
 */
export async function crearTrabajo(db: Db, p: Peticion): Promise<Response> {
  const d = await p.cuerpo();
  // Se revisa el texto antes de procesar la foto, que es lo más tardado.
  const { cambios, errores } = await leerCambios(db, d, true);
  const foto = d['foto'];
  if (!(foto instanceof Blob) || foto.size === 0) errores['foto'] = 'Elige una foto del diseño.';
  if (Object.keys(errores).length > 0) throw errorDeDatos(errores);

  const datos = Buffer.from(await (foto as Blob).arrayBuffer());
  let imagen: ImagenProcesada & { codigo: string };
  try {
    // Una foto que no sirve no gasta código.
    await revisarFoto(datos);
    const codigo = await siguienteCodigo(db);
    imagen = { codigo, ...(await procesarFoto(datos, `${codigo.toLowerCase()}-${randomBytes(2).toString('hex')}`)) };
  } catch (e) {
    if (e instanceof FotoInvalida) throw errorDeDatos({ foto: e.message });
    throw e;
  }

  try {
    const [nuevo] = await db.query<{ id: number }>(
      `insert into trabajos (codigo, titulo, alt, categoria_id, destacado, visible, orden,
                             imagen_base, imagen_ancho, imagen_alto, imagen_anchos)
       values ($1, $2, $3, $4, $5, $6, (select coalesce(min(orden), 1) - 1 from trabajos), $7, $8, $9, $10)
       returning id`,
      [
        imagen.codigo,
        cambios.titulo,
        cambios.alt,
        cambios.categoria_id ?? null,
        cambios.destacado ?? false,
        cambios.visible ?? true,
        imagen.imagen_base,
        imagen.imagen_ancho,
        imagen.imagen_alto,
        imagen.imagen_anchos,
      ],
    );
    return json({ trabajo: trabajoPanel(await porId(db, nuevo!.id)) }, 201);
  } catch (e) {
    await borrarFoto(imagen).catch(() => undefined);
    if (esDuplicado(e)) throw errorDeDatos({ codigo: 'Ya existe un diseño con ese código. Intenta de nuevo.' });
    throw e;
  }
}

/** PATCH /admin/trabajos/{id}: titulo, alt, categoria, destacado o visible. */
export async function editarTrabajo(db: Db, p: Peticion, id: number): Promise<Response> {
  await porId(db, id);
  const { cambios, errores } = await leerCambios(db, await p.cuerpo(), false);
  if (Object.keys(errores).length > 0) throw errorDeDatos(errores);

  const campos = Object.entries(cambios);
  if (campos.length > 0) {
    await db.query(
      `update trabajos set ${campos.map(([c], i) => `${c} = $${i + 2}`).join(', ')}, modified = now() where id = $1`,
      [id, ...campos.map(([, v]) => v)],
    );
  }
  return json({ trabajo: trabajoPanel(await porId(db, id)) });
}

/**
 * PUT /admin/trabajos/orden con {ids: [...]}: el orden nuevo del catálogo.
 * Los diseños que no vengan en la lista quedan al final, en su orden de antes.
 */
export async function ordenar(db: Db, p: Peticion): Promise<Response> {
  const d = await p.cuerpo();
  const ids = d['ids'];
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((x) => !Number.isFinite(Number(x)))) {
    throw errorDeDatos({ ids: 'Falta el orden de los diseños.' });
  }
  const pedidos = [...new Set(ids.map((x) => Math.trunc(Number(x))))];
  const existentes = (await db.query<{ id: number }>(`select t.id from trabajos t ${ORDEN_TRABAJOS}`)).map((f) => f.id);
  if (pedidos.some((x) => !existentes.includes(x))) {
    throw errorDeDatos({ ids: 'Algún diseño ya no existe. Recarga el panel.' });
  }
  const orden = [...pedidos, ...existentes.filter((x) => !pedidos.includes(x))];

  await db.query(
    `update trabajos t set orden = n.orden from unnest($1::int[]) with ordinality as n(id, orden) where t.id = n.id`,
    [orden],
  );
  return catalogoPanel(db);
}

/**
 * DELETE /admin/trabajos/{id}: borra el diseño y, si la foto se subió desde el panel, sus archivos.
 *
 * Si alguna clienta lo eligió para su cita, solo se oculta del sitio: borrarlo lo quitaría también
 * de la cita. Responde {ok, citas, trabajo?}: `citas` son las que lo tienen y `trabajo`, el diseño
 * ya oculto.
 */
export async function borrarTrabajo(db: Db, id: number): Promise<Response> {
  const t = await porId(db, id);
  const citas = await db.transaction(async (tx) => {
    // Mientras se decide, nadie puede agregarlo a una cita nueva.
    await tx.query('select 1 from trabajos where id = $1 for update', [id]);
    const [f] = await tx.query<{ n: number }>('select count(*)::int as n from citas_trabajos where trabajo_id = $1', [id]);
    const n = f?.n ?? 0;
    if (n > 0) await tx.query('update trabajos set visible = false, modified = now() where id = $1', [id]);
    else await tx.query('delete from trabajos where id = $1', [id]);
    return n;
  });
  if (citas > 0) return json({ ok: true, citas, trabajo: trabajoPanel(await porId(db, id)) });
  await borrarFoto(t).catch((e) => console.error('No se pudieron borrar las fotos:', e));
  return json({ ok: true, citas });
}
