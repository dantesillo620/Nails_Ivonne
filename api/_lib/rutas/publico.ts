import type { Db } from '../db';
import { esDuplicado } from '../db';
import { Agenda, formatoDia, formatoHora } from '../agenda';
import { eventoIcs } from '../calendario';
import { catalogoPublico, imagenCompartir, ruta, trabajoPublico, trabajoPublico1, trabajosPublicos } from '../catalogo';
import { citaEncimada, citaPublica, citasPorVenir, esperarTurno, validarCita, validarProbador } from '../citas';
import { guardarReferencia, MAX_REFERENCIAS, type Referencia } from '../fotos';
import { ErrorHttp, esFecha, hora, json, noEncontrado, type Peticion } from '../http';
import { claveLimite, cuenta, sumar } from '../limites';
import { conMetas, leerShell } from '../pagina';
import { avisarATodos, clavesPush, leerSuscripcion, notificacion } from '../push';
import { firmaCita, firmaCitaValida } from '../sesion';

const NOMBRE_SITIO = 'Nails by Ivonne';
/** Solicitudes de cita por IP cada hora. */
export const MAX_CITAS_POR_HORA = 5;
/** Citas por venir que puede tener un mismo WhatsApp (la suya y la de alguien más, por ejemplo). */
export const MAX_CITAS_POR_WHATSAPP = 2;
/** Teléfonos que pueden recibir avisos de una misma cita. */
const MAX_TELEFONOS_POR_CITA = 5;
/** Diseños que se pueden adjuntar a una cita. */
export const MAX_DISENOS = 10;

/** GET / — comprueba que la API responde. */
export function estado(): Response {
  return json({ ok: true, servicio: 'Nails by Ivonne API' });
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
 * Solo dice qué fecha y hora están ocupadas, nunca de quién. Una cita a otra hora (3:00) también
 * ocupa las del horario con las que se encima (2:00 y 4:00).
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
  const ocupados = new Set(citas.flatMap((c) => agenda.horasQueOcupa(c.fecha, c.hora).map((h) => `${c.fecha} ${h}`)));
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
 * GET /agenda/cita.ics?fecha=AAAA-MM-DD&hora=HH:MM: el evento para el calendario del iPhone o la
 * Mac. No consulta ninguna cita: solo convierte ese día y hora, así que no revela nada.
 */
export async function calendario(db: Db, p: Peticion): Promise<Response> {
  const fecha = p.query('fecha');
  const h = hora(p.query('hora'));
  if (!esFecha(fecha) || h === null) throw new ErrorHttp(400, 'Falta el día o la hora de la cita.');
  const agenda = await Agenda.desdeDb(db);
  const ics = eventoIcs({
    fecha,
    hora: h,
    duracion: agenda.duracion(),
    zona: agenda.config.zonaHoraria,
    sitio: p.origen,
  });
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=UTF-8',
      'Content-Disposition': 'inline; filename="cita-nails-ivonne.ics"',
    },
  });
}

/**
 * POST /agenda/citas con {nombre, telefono, fecha, hora, nota?, disenos?: ['NI-25', ...],
 * probador?: {forma, largo, color, ...}, fotos?: ['data:image/jpeg;base64,...']}
 * (el diseño armado en /disena y las fotos del diseño que ya trae pensado).
 * La cita queda pendiente hasta que Ivonne la confirme.
 *
 * Responde 201 con {cita, fotosFallidas, avisos} (`avisos`: lo que necesita pedirAvisos), o 422 con {message, errores, ocupado}: `ocupado` indica que
 * alguien más apartó ese horario y conviene volver a pedir la disponibilidad.
 *
 * No pide token CSRF: no hay sesión que proteger y cualquiera puede pedir una cita. Para
 * frenar abusos hay un límite por IP, otro de citas por venir con el mismo WhatsApp y un campo
 * trampa que las personas no ven.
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
  let cita: { id: number; fecha: string; hora: string; estado: 'pendiente' } | null;
  try {
    cita = await db.transaction(async (tx) => {
      await esperarTurno(tx);
      if (await citaEncimada(tx, datos.fecha, datos.hora, agenda.duracion())) return null;
      const porVenir = await citasPorVenir(tx, datos.telefono, agenda.hoy(), agenda.horaActual());
      if (porVenir >= MAX_CITAS_POR_WHATSAPP) {
        throw new ErrorHttp(
          429,
          `Ya tienes ${porVenir} citas apartadas con este WhatsApp. Si necesitas otra, escríbele a Ivonne.`,
        );
      }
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
    // La base tampoco deja dos citas activas a la misma hora (índice único).
    if (esDuplicado(e)) cita = null;
    else throw e;
  }
  if (!cita) return fallo({ hora: 'Ese horario ya está apartado.' });

  await sumar(db, clave, 60 * 60);
  const { guardadas, fallidas } = await guardarFotos(db, cita.id, d['fotos']);
  await avisarAIvonne(db, cita.id, datos.nombre, cita.fecha, cita.hora, ids.length, !!probador, guardadas);
  const clavePublica = clavesPush()?.publica;
  return json(
    {
      cita: citaPublica(cita),
      fotosFallidas: fallidas,
      avisos: clavePublica ? { clavePublica, firma: firmaCita(cita.id) } : null,
    },
    201,
  );
}

/**
 * POST /agenda/citas/{id}/avisos con {firma, endpoint, keys}: la clienta quiere avisos de su cita en
 * este teléfono (cuando Ivonne la confirme, la cambie o la cancele, un día antes y dos horas antes).
 * La firma la recibió al apartar.
 */
export async function pedirAvisos(db: Db, p: Peticion, id: number): Promise<Response> {
  const d = await p.cuerpo();
  if (!firmaCitaValida(id, String(d['firma'] ?? ''))) throw noEncontrado();
  const s = leerSuscripcion(d);
  if (!s) throw new ErrorHttp(422, 'Este navegador no puede recibir avisos.');
  const [cita] = await db.query<{ telefonos: number }>(
    `select (select count(*)::int from avisos_clientas a where a.cita_id = c.id and a.endpoint <> $2) as telefonos
     from citas c where c.id = $1 and c.estado <> 'cancelada'`,
    [id, s.endpoint],
  );
  if (!cita) throw noEncontrado();
  if (cita.telefonos >= MAX_TELEFONOS_POR_CITA) throw new ErrorHttp(422, 'Esa cita ya tiene avisos en otros teléfonos.');
  await db.query(
    `insert into avisos_clientas (cita_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)
     on conflict (cita_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, created = now()`,
    [id, s.endpoint, s.p256dh, s.auth],
  );
  return json({ ok: true }, 201);
}

/**
 * Las fotos se guardan después de apartar el horario: si una falla, la clienta no pierde su
 * cita y la página le sugiere mandarla por WhatsApp.
 */
async function guardarFotos(db: Db, citaId: number, fotos: unknown): Promise<{ guardadas: number; fallidas: number }> {
  if (!Array.isArray(fotos) || fotos.length === 0) return { guardadas: 0, fallidas: 0 };
  const lista = fotos.slice(0, MAX_REFERENCIAS);
  const resultados = await Promise.allSettled(lista.map(async (f) => guardarReferencia(String(f))));
  const referencias: Referencia[] = [];
  for (const r of resultados) {
    if (r.status === 'fulfilled') referencias.push(r.value);
    else console.error(`Foto de la cita ${citaId}:`, r.reason);
  }
  if (referencias.length === 0) return { guardadas: 0, fallidas: lista.length };
  try {
    await db.query('update citas set referencias = $1 where id = $2', [JSON.stringify(referencias), citaId]);
  } catch (e) {
    console.error(`Fotos de la cita ${citaId}:`, e);
    return { guardadas: 0, fallidas: lista.length };
  }
  return { guardadas: referencias.length, fallidas: lista.length - referencias.length };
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
  fotos: number,
) {
  let cuerpo = `${nombre} · ${formatoDia(fecha)}, ${formatoHora(hora)}`;
  if (disenos > 0) cuerpo += disenos === 1 ? ' · 1 diseño' : ` · ${disenos} diseños`;
  if (probador) cuerpo += ' · diseño del probador';
  if (fotos > 0) cuerpo += fotos === 1 ? ' · trae foto de su diseño' : ` · trae ${fotos} fotos de su diseño`;
  await avisarATodos(db, notificacion('Nueva cita por confirmar', cuerpo, `/admin/citas/${id}`, `cita-${id}`));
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
