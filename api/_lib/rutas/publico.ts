import type { Db } from '../db';
import { esDuplicado } from '../db';
import { Agenda, formatoDia, formatoHora } from '../agenda';
import { catalogoPublico, imagenCompartir, ruta, trabajoPublico, trabajoPublico1, trabajosPublicos } from '../catalogo';
import { citaPublica, validarCita, validarProbador } from '../citas';
import { ErrorHttp, json, noEncontrado, type Peticion } from '../http';
import { claveLimite, cuenta, sumar } from '../limites';
import { conMetas, leerShell } from '../pagina';
import { avisarATodos, notificacion } from '../push';

const NOMBRE_SITIO = 'Nails Ivonne';
/** Solicitudes de cita por IP cada hora. */
export const MAX_CITAS_POR_HORA = 5;
/** Diseños que se pueden adjuntar a una cita. */
export const MAX_DISENOS = 10;

/** GET / — comprueba que la API responde. */
export function estado(): Response {
  return json({ ok: true, servicio: 'Nails Ivonne API' });
}

/** GET /catalogo: categorías y diseños visibles, en orden. */
export async function catalogo(db: Db): Promise<Response> {
  return json(await catalogoPublico(db));
}

/** GET /catalogo/{codigo}: un diseño visible ('ni-25' o 'NI-25'). */
export async function diseno(db: Db, codigo: string): Promise<Response> {
  const t = await trabajoPublico1(db, codigo);
  if (!t) throw noEncontrado();
  return json({ trabajo: trabajoPublico(t) });
}

/**
 * GET /disenos/{codigo}: el sitio con las meta tags del diseño (para los que no tienen página
 * prerenderizada, como los que se agregan desde el panel). Angular hace el resto en el
 * navegador. Si el diseño no existe o está oculto, el sitio muestra su 404.
 */
export async function paginaDiseno(db: Db, p: Peticion, codigo: string): Promise<Response> {
  const t = await trabajoPublico1(db, codigo);
  const base = p.origen;
  const shell = await leerShell(base);
  const html = (cuerpo: string, status: number, cache: string) =>
    new Response(cuerpo, {
      status,
      headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': cache },
    });

  if (!t) {
    return html(
      conMetas(shell, {
        titulo: `Página no encontrada | ${NOMBRE_SITIO}`,
        descripcion: 'Este diseño ya no está en el catálogo.',
        url: `${base}/disenos/${codigo.toLowerCase()}`,
        sitio: NOMBRE_SITIO,
        noindex: true,
      }),
      404,
      'no-store',
    );
  }

  const img = imagenCompartir(t);
  return html(
    conMetas(shell, {
      titulo: `${t.titulo} (${t.codigo}) | ${NOMBRE_SITIO}`,
      descripcion: `${t.alt} Diseño ${t.codigo} de ${NOMBRE_SITIO}: elígelo y agenda tu cita por WhatsApp.`,
      url: base + ruta(t),
      sitio: NOMBRE_SITIO,
      imagen: /^https?:\/\//.test(img.src) ? img.src : base + img.src,
      imagenAncho: img.width,
      imagenAlto: img.height,
      imagenAlt: t.alt,
    }),
    200,
    // Unos minutos de caché: si Ivonne corrige el título, se ve pronto.
    'public, max-age=0, s-maxage=300',
  );
}

/** GET /sitemap.xml: inicio y todos los diseños visibles. */
export async function sitemap(db: Db, p: Peticion): Promise<Response> {
  const base = p.origen;
  const urls = [`${base}/`, `${base}/disena`, ...(await trabajosPublicos(db)).map((t) => base + ruta(t))];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${u.replace(/&/g, '&amp;')}</loc></url>\n`).join('') +
    '</urlset>\n';
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=UTF-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600',
    },
  });
}

/**
 * GET /agenda/disponibilidad: ajustes de la agenda y los horarios que ya no se ofrecen.
 * Solo dice qué fecha y hora están ocupadas, nunca de quién.
 */
export async function disponibilidad(db: Db): Promise<Response> {
  const agenda = await Agenda.desdeDb(db);
  const [citas, bloqueos] = await Promise.all([
    db.query<{ fecha: string; hora: string }>(
      `select to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora from citas
       where estado <> 'cancelada' and fecha between $1 and $2`,
      [agenda.hoy(), agenda.ultimoDia()],
    ),
    db.query<{ fecha: string; hora: string | null }>(
      `select to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora from bloqueos
       where fecha between $1 and $2`,
      [agenda.hoy(), agenda.ultimoDia()],
    ),
  ]);
  const ocupados = new Set(citas.map((c) => `${c.fecha} ${c.hora}`));
  const diasBloqueados = new Set<string>();
  for (const b of bloqueos) {
    if (b.hora === null) diasBloqueados.add(b.fecha);
    else ocupados.add(`${b.fecha} ${b.hora}`);
  }

  return json(
    {
      agenda: agenda.publica(),
      hoy: agenda.hoy(),
      ocupados: [...ocupados].sort(),
      diasBloqueados: [...diasBloqueados].sort(),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

/**
 * POST /agenda/citas con {nombre, telefono, fecha, hora, nota?, disenos?: ['NI-25', ...],
 * probador?: {forma, largo, color, ...}} (el diseño armado en /disena).
 * La cita queda pendiente hasta que Ivonne la confirme.
 *
 * Responde 201 con {cita}, o 422 con {message, errores, ocupado}: `ocupado` indica que
 * alguien más apartó ese horario y conviene volver a pedir la disponibilidad.
 *
 * No pide token CSRF: no hay sesión que proteger y cualquiera puede pedir una cita. Para
 * frenar abusos hay un límite por IP y un campo trampa que las personas no ven.
 */
export async function crearCita(db: Db, p: Peticion): Promise<Response> {
  const d = await p.cuerpo();
  // Campo trampa: está oculto en el formulario, solo un bot lo llena.
  if (String(d['sitio'] ?? '') !== '') throw new ErrorHttp(400, 'No se pudo enviar la solicitud.');

  const clave = claveLimite('cita', p.ip);
  if ((await cuenta(db, clave)) >= MAX_CITAS_POR_HORA) {
    throw new ErrorHttp(429, 'Ya enviaste varias solicitudes. Si necesitas otra, escríbele a Ivonne por WhatsApp.');
  }

  const { datos, errores } = validarCita(d);
  const agenda = await Agenda.desdeDb(db);
  let motivo = agenda.motivoNoDisponible(String(d['fecha'] ?? ''), datos.hora || String(d['hora'] ?? ''));
  if (motivo === null) {
    const [bloqueado] = await db.query(
      'select 1 from bloqueos where fecha = $1 and (hora is null or hora = $2::time) limit 1',
      [datos.fecha, datos.hora],
    );
    if (bloqueado) motivo = 'Ese horario no está disponible. Elige otro.';
  }
  if (motivo !== null) errores['hora'] = motivo;
  if (Object.keys(errores).length > 0) return fallo(errores);

  const ids = await idsDeDisenos(db, d['disenos']);
  const probador = validarProbador(d['probador']);
  let cita: { id: number; fecha: string; hora: string; estado: 'pendiente' };
  try {
    cita = await db.transaction(async (tx) => {
      const [nueva] = await tx.query<{ id: number }>(
        `insert into citas (nombre, telefono, fecha, hora, nota, probador, estado)
         values ($1, $2, $3, $4, $5, $6, 'pendiente') returning id`,
        [datos.nombre, datos.telefono, datos.fecha, datos.hora, datos.nota, probador ? JSON.stringify(probador) : null],
      );
      for (const id of ids) {
        await tx.query('insert into citas_trabajos (cita_id, trabajo_id) values ($1, $2)', [nueva!.id, id]);
      }
      return { id: nueva!.id, fecha: datos.fecha, hora: datos.hora, estado: 'pendiente' as const };
    });
  } catch (e) {
    // Dos personas apartaron el mismo horario al mismo tiempo: lo impidió el índice único.
    if (esDuplicado(e)) return fallo({ hora: 'Ese horario ya está apartado.' });
    throw e;
  }

  await sumar(db, clave, 60 * 60);
  await avisarAIvonne(db, cita.id, datos.nombre, cita.fecha, cita.hora, ids.length, !!probador);
  return json({ cita: citaPublica(cita) }, 201);
}

/** Notificación a los dispositivos del panel. Si falla, la cita ya quedó guardada igual. */
async function avisarAIvonne(
  db: Db,
  id: number,
  nombre: string,
  fecha: string,
  hora: string,
  disenos: number,
  probador: boolean,
) {
  let cuerpo = `${nombre} · ${formatoDia(fecha)}, ${formatoHora(hora)}`;
  if (disenos > 0) cuerpo += disenos === 1 ? ' · 1 diseño' : ` · ${disenos} diseños`;
  if (probador) cuerpo += ' · diseño del probador';
  await avisarATodos(db, notificacion('Nueva cita por confirmar', cuerpo, `/admin?semana=${fecha}`, `cita-${id}`));
}

/** Ids de los diseños visibles que eligió la clienta (los demás se ignoran). */
async function idsDeDisenos(db: Db, codigos: unknown): Promise<number[]> {
  if (!Array.isArray(codigos)) return [];
  const lista = [
    ...new Set(codigos.filter((c): c is string => typeof c === 'string').map((c) => c.toUpperCase())),
  ].slice(0, MAX_DISENOS);
  if (lista.length === 0) return [];
  const filas = await db.query<{ id: number }>('select id from trabajos where visible and codigo = any($1::text[])', [
    lista,
  ]);
  return filas.map((f) => f.id);
}

function fallo(errores: Record<string, string>): Response {
  const ocupado = !!errores['hora'] && /apartado|disponible/.test(errores['hora']);
  return json(
    {
      message: ocupado ? 'Ese horario se acaba de ocupar. Elige otro.' : 'Revisa los datos marcados.',
      errores,
      ocupado,
    },
    422,
  );
}
