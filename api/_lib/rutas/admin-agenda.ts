import { avisarCambio } from '../avisos';
import type { Db } from '../db';
import { esDuplicado } from '../db';
import { Agenda, diaIso, formatoHora, sumarDias } from '../agenda';
import {
  citaEncimada,
  citaPanel,
  citaPanelPorId,
  citasPorRecordar,
  disenosDe,
  esperarTurno,
  ESTADOS,
  SELECT_CITAS,
  validarCita,
  type Estado,
  type FilaCita,
} from '../citas';
import {
  booleano,
  errorDeDatos,
  ErrorHttp,
  esFecha,
  hora,
  iso,
  json,
  noEncontrado,
  texto,
  type Datos,
  type Peticion,
} from '../http';

/**
 * Agenda en el panel: ver la semana, confirmar, cancelar o cambiar de día las citas, agregar
 * las que llegaron por otro lado y bloquear días u horas.
 */

const YA_APARTADO = 'Ese horario ya está apartado.';

interface FilaBloqueo {
  id: number;
  fecha: string;
  hora: string | null;
  motivo: string | null;
}

const SELECT_BLOQUEOS = `select id, to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora, motivo from bloqueos`;

/**
 * GET /admin/agenda?semana=AAAA-MM-DD: la semana (de lunes a domingo) que contiene esa
 * fecha; sin ella, la actual. Incluye las canceladas para que Ivonne vea el historial.
 */
export async function semana(db: Db, p: Peticion): Promise<Response> {
  const agenda = await Agenda.desdeDb(db);
  const pedida = p.query('semana') ?? '';
  const base = esFecha(pedida) ? pedida : agenda.hoy();
  const desde = sumarDias(base, 1 - diaIso(base));
  const hasta = sumarDias(desde, 6);

  const [citas, bloqueos, [pendientes], recordar] = await Promise.all([
    db.query<FilaCita>(`${SELECT_CITAS} where c.fecha between $1 and $2 order by c.fecha, c.hora, c.id`, [desde, hasta]),
    db.query<FilaBloqueo>(`${SELECT_BLOQUEOS} where fecha between $1 and $2 order by fecha, hora nulls first`, [
      desde,
      hasta,
    ]),
    // Pendientes de hoy en adelante, en cualquier semana: para el aviso del panel.
    db.query<{ n: number }>(`select count(*)::int as n from citas where estado = 'pendiente' and fecha >= $1`, [
      agenda.hoy(),
    ]),
    citasPorRecordar(db, agenda),
  ]);
  const disenos = await disenosDe(
    db,
    citas.map((c) => c.id),
  );

  return json(
    {
      desde,
      hasta,
      hoy: agenda.hoy(),
      agenda: agenda.publica(),
      citas: citas.map((c) => citaPanel(c, disenos.get(c.id))),
      bloqueos,
      pendientes: pendientes?.n ?? 0,
      recordar,
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

/** GET /admin/citas/{id}: el detalle que abren las notificaciones. */
export async function verCita(db: Db, id: number): Promise<Response> {
  const cita = await citaPanelPorId(db, id);
  if (!cita) throw noEncontrado();
  return json({ cita }, 200, { 'Cache-Control': 'no-store' });
}

/**
 * Revisa que ese horario le quede libre a Ivonne. A la misma hora nunca caben dos citas. Si solo
 * se encima con otra, o ella lo había bloqueado, responde 422 con {encimada: true} y el panel le
 * pregunta: si dice que sí, se repite la petición con {encimar: true} (un retoque corto, por ejemplo).
 */
async function revisarHorario(
  tx: Db,
  agenda: Agenda,
  fecha: string,
  h: string,
  encimar: boolean,
  excepto: number | null = null,
): Promise<void> {
  const otra = await citaEncimada(tx, fecha, h, agenda.duracion(), excepto);
  if (otra?.hora === h) throw errorDeDatos({ hora: YA_APARTADO });
  if (encimar) return;
  let motivo = otra ? `Se encima con la cita de ${otra.nombre} (${formatoHora(otra.hora)})` : null;
  if (!motivo) {
    const [b] = await tx.query<{ hora: string | null }>(
      'select hora from bloqueos where fecha = $1 and (hora is null or hora = $2::time) order by hora nulls first limit 1',
      [fecha, h],
    );
    if (b) motivo = b.hora === null ? 'Ese día lo tienes bloqueado' : 'Esa hora la tienes bloqueada';
  }
  if (motivo) throw new ErrorHttp(422, motivo, { errores: { hora: motivo }, encimada: true });
}

/** Guarda un cambio de la agenda en su turno; dos citas a la misma hora se explican igual siempre. */
async function enTurno<R>(db: Db, fn: (tx: Db) => Promise<R>): Promise<R> {
  try {
    return await db.transaction(async (tx) => {
      await esperarTurno(tx);
      return fn(tx);
    });
  } catch (e) {
    if (esDuplicado(e)) throw errorDeDatos({ hora: YA_APARTADO });
    throw e;
  }
}

/**
 * PATCH /admin/citas/{id}:
 * - {estado}: confirmar, cancelar o regresar a pendiente.
 * - {fecha, hora}: cambiarla de día u hora. Conserva los diseños, las fotos y los comentarios;
 *   si estaba cancelada, queda confirmada. Los recordatorios empiezan de cero.
 *
 * Si la clienta pidió avisos en su teléfono, le llega uno con el cambio.
 */
export async function cambiarCita(db: Db, p: Peticion, id: number): Promise<Response> {
  const d = await p.cuerpo();
  const agenda = await Agenda.desdeDb(db);
  const encimar = booleano(d['encimar']);
  const cambio = await enTurno(db, async (tx) => {
    const [cita] = await tx.query<{ estado: Estado; fecha: string; hora: string }>(
      `select estado, to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora from citas where id = $1`,
      [id],
    );
    if (!cita) throw noEncontrado();

    if (d['fecha'] !== undefined || d['hora'] !== undefined) {
      const { fecha, h } = leerHorario(d, agenda);
      await revisarHorario(tx, agenda, fecha, h, encimar, id);
      await tx.query(
        `update citas set fecha = $2, hora = $3, recordada = null, clienta_avisada = null, modified = now(),
                estado = case when estado = 'cancelada' then 'confirmada' else estado end
         where id = $1`,
        [id, fecha, h],
      );
      await tx.query('update avisos_clientas set dia_antes = null, horas_antes = null where cita_id = $1', [id]);
      return fecha === cita.fecha && h === cita.hora && cita.estado !== 'cancelada' ? null : ('movida' as const);
    }

    const estado = String(d['estado'] ?? '');
    if (!(ESTADOS as readonly string[]).includes(estado)) throw errorDeDatos({ estado: 'Estado no válido.' });
    // Al reactivar una cancelada, su horario pudo haberse ocupado.
    if (cita.estado === 'cancelada' && estado !== 'cancelada') {
      await revisarHorario(tx, agenda, cita.fecha, cita.hora, encimar, id);
    }
    await tx.query('update citas set estado = $2, modified = now() where id = $1', [id, estado]);
    return estado !== cita.estado && estado !== 'pendiente' ? (estado as 'confirmada' | 'cancelada') : null;
  });
  const cita = await citaPanelPorId(db, id);
  if (cambio && cita) await avisarCambio(db, agenda, cita, cambio);
  return json({ cita });
}

/**
 * POST /admin/citas/{id}/recordatorio: Ivonne abrió el WhatsApp para recordarle su cita a la
 * clienta. Solo lo anota; el mensaje lo manda ella.
 */
export async function anotarRecordatorio(db: Db, id: number): Promise<Response> {
  const [c] = await db.query<{ avisada: unknown }>(
    `update citas set clienta_avisada = now() where id = $1 and estado = 'confirmada' returning clienta_avisada as avisada`,
    [id],
  );
  if (!c) throw noEncontrado();
  return json({ avisada: iso(c.avisada) });
}

/** El día y la hora nuevos de una cita: cualquiera que no haya pasado. */
function leerHorario(d: Datos, agenda: Agenda): { fecha: string; h: string } {
  const errores: Record<string, string> = {};
  const fecha = d['fecha'];
  const h = hora(d['hora']);
  if (!esFecha(fecha)) errores['fecha'] = 'Elige un día.';
  else if (fecha < agenda.hoy()) errores['fecha'] = 'Ese día ya pasó.';
  if (h === null) errores['hora'] = 'Elige una hora.';
  else if (fecha === agenda.hoy() && h < agenda.horaActual()) errores['hora'] = 'Esa hora ya pasó.';
  if (Object.keys(errores).length > 0) throw errorDeDatos(errores);
  return { fecha: fecha as string, h: h! };
}

/**
 * POST /admin/citas con {nombre, telefono, fecha, hora, nota?, encimar?}: una cita que llegó por
 * WhatsApp o en persona. Queda confirmada. Ivonne puede usar cualquier hora; si se encima con
 * otra cita, se le pregunta antes (ver revisarHorario).
 */
export async function crearCitaPanel(db: Db, p: Peticion): Promise<Response> {
  const d = await p.cuerpo();
  const { datos, errores } = validarCita(d);
  if (Object.keys(errores).length > 0) throw errorDeDatos(errores);
  const agenda = await Agenda.desdeDb(db);
  const id = await enTurno(db, async (tx) => {
    await revisarHorario(tx, agenda, datos.fecha, datos.hora, booleano(d['encimar']));
    const [nueva] = await tx.query<{ id: number }>(
      `insert into citas (nombre, telefono, fecha, hora, nota, estado) values ($1, $2, $3, $4, $5, 'confirmada') returning id`,
      [datos.nombre, datos.telefono, datos.fecha, datos.hora, datos.nota],
    );
    return nueva!.id;
  });
  return json({ cita: await citaPanelPorId(db, id) }, 201);
}

/**
 * POST /admin/bloqueos con {fecha, hora?, motivo?}: sin hora se bloquea el día completo.
 * Las citas que ya estaban en ese horario no se tocan.
 */
export async function bloquear(db: Db, p: Peticion): Promise<Response> {
  const d = await p.cuerpo();
  const errores: Record<string, string> = {};
  const fecha = String(d['fecha'] ?? '');
  const valorHora = d['hora'] === undefined || d['hora'] === null || d['hora'] === '' ? null : d['hora'];
  const h = valorHora === null ? null : hora(valorHora);
  const motivo = texto(d['motivo']);
  if (!esFecha(fecha)) errores['fecha'] = 'Elige un día.';
  if (valorHora !== null && h === null) errores['hora'] = 'Elige una hora.';
  if (motivo !== null && motivo.length > 120) errores['motivo'] = 'Usa como máximo 120 caracteres.';
  if (Object.keys(errores).length > 0) throw errorDeDatos(errores);

  try {
    const [b] = await db.query<{ id: number }>(
      'insert into bloqueos (fecha, hora, motivo) values ($1, $2, $3) returning id',
      [fecha, h, motivo],
    );
    return json({ bloqueo: { id: b!.id, fecha, hora: h, motivo } }, 201);
  } catch (e) {
    if (esDuplicado(e)) throw errorDeDatos({ hora: 'Ese horario ya está bloqueado.' });
    throw e;
  }
}

/** DELETE /admin/bloqueos/{id} */
export async function desbloquear(db: Db, id: number): Promise<Response> {
  const borrados = await db.query('delete from bloqueos where id = $1 returning id', [id]);
  if (borrados.length === 0) throw noEncontrado();
  return json({ ok: true });
}
