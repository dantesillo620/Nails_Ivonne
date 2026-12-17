import type { Db } from '../db';
import { esDuplicado } from '../db';
import { Agenda, diaIso, sumarDias } from '../agenda';
import { citaPanel, citaPanelPorId, disenosDe, ESTADOS, SELECT_CITAS, validarCita, type FilaCita } from '../citas';
import { errorDeDatos, esFecha, hora, json, noEncontrado, texto, type Peticion } from '../http';

/**
 * Agenda en el panel: ver la semana, confirmar o cancelar citas, agregar citas que
 * llegaron por otro lado y bloquear días u horas.
 */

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

  const [citas, bloqueos, [pendientes]] = await Promise.all([
    db.query<FilaCita>(`${SELECT_CITAS} where c.fecha between $1 and $2 order by c.fecha, c.hora, c.id`, [desde, hasta]),
    db.query<FilaBloqueo>(`${SELECT_BLOQUEOS} where fecha between $1 and $2 order by fecha, hora nulls first`, [
      desde,
      hasta,
    ]),
    // Pendientes de hoy en adelante, en cualquier semana: para el aviso del panel.
    db.query<{ n: number }>(`select count(*)::int as n from citas where estado = 'pendiente' and fecha >= $1`, [
      agenda.hoy(),
    ]),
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

/** PATCH /admin/citas/{id} con {estado}: confirmar, cancelar o regresar a pendiente. */
export async function cambiarEstado(db: Db, p: Peticion, id: number): Promise<Response> {
  const estado = String((await p.cuerpo())['estado'] ?? '');
  const [existe] = await db.query('select 1 from citas where id = $1', [id]);
  if (!existe) throw noEncontrado();
  if (!(ESTADOS as readonly string[]).includes(estado)) throw errorDeDatos({ estado: 'Estado no válido.' });

  try {
    await db.query('update citas set estado = $2, modified = now() where id = $1', [id, estado]);
  } catch (e) {
    // Volver a activar una cancelada cuyo horario ya ocupó alguien más.
    if (esDuplicado(e)) throw errorDeDatos({ hora: 'Ese horario ya está apartado.' });
    throw e;
  }
  return json({ cita: await citaPanelPorId(db, id) });
}

/**
 * POST /admin/citas con {nombre, telefono, fecha, hora, nota?}: una cita que llegó por
 * WhatsApp o en persona. Queda confirmada. Ivonne puede usar cualquier hora; lo único que se
 * cuida es no encimarla con otra cita.
 */
export async function crearCitaPanel(db: Db, p: Peticion): Promise<Response> {
  const { datos, errores } = validarCita(await p.cuerpo());
  if (Object.keys(errores).length > 0) throw errorDeDatos(errores);
  try {
    const [nueva] = await db.query<{ id: number }>(
      `insert into citas (nombre, telefono, fecha, hora, nota, estado) values ($1, $2, $3, $4, $5, 'confirmada') returning id`,
      [datos.nombre, datos.telefono, datos.fecha, datos.hora, datos.nota],
    );
    return json({ cita: await citaPanelPorId(db, nueva!.id) }, 201);
  } catch (e) {
    if (esDuplicado(e)) throw errorDeDatos({ hora: 'Ese horario ya está apartado.' });
    throw e;
  }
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
