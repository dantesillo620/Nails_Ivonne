import type { Db } from '../db';
import { esDuplicado } from '../db';
import { guardarAjuste, leerAjuste } from '../ajustes';
import { ANTICIPACIONES, anticipacion } from '../avisos';
import { ErrorHttp, errorDeDatos, iso, json, texto, type Peticion } from '../http';
import { avisarAUsuario, clavesPush, notificacion, pushConfigurado } from '../push';
import type { Usuario } from '../sesion';

/**
 * Avisos del panel en cada dispositivo de Ivonne.
 *
 * El navegador entrega una suscripción (endpoint y claves) cuando Ivonne acepta los avisos;
 * aquí se guarda a nombre de su cuenta. Un mismo endpoint se reemplaza en vez de repetirse.
 */

/**
 * GET /admin/push: la clave pública (null si el servidor no tiene claves), los dispositivos
 * de esta cuenta con avisos activos y la anticipación de los recordatorios.
 */
export async function avisos(db: Db, usuario: Usuario): Promise<Response> {
  const dispositivos = await db.query<{ id: number; endpoint: string; dispositivo: string | null; created: unknown }>(
    'select id, endpoint, dispositivo, created from push_suscripciones where usuario_id = $1 order by created desc, id desc',
    [usuario.id],
  );
  return json(
    {
      clavePublica: clavesPush()?.publica ?? null,
      recordatorioMinutos: anticipacion(await leerAjuste(db, 'avisos', {})),
      anticipaciones: ANTICIPACIONES,
      dispositivos: dispositivos.map((d) => ({
        id: d.id,
        endpoint: d.endpoint,
        dispositivo: d.dispositivo,
        creado: iso(d.created),
      })),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

/** POST /admin/push/suscripciones con {endpoint, keys: {p256dh, auth}, dispositivo?}. */
export async function suscribir(db: Db, p: Peticion, usuario: Usuario): Promise<Response> {
  const d = await p.cuerpo();
  const endpoint = String(d['endpoint'] ?? '');
  const keys = (d['keys'] && typeof d['keys'] === 'object' ? d['keys'] : {}) as Record<string, unknown>;
  const p256dh = texto(keys['p256dh']);
  const auth = texto(keys['auth']);
  const dispositivo = texto(d['dispositivo'])?.slice(0, 255) ?? null;

  const errores: Record<string, string> = {};
  if (!/^https:\/\/\S+$/.test(endpoint) || endpoint.length > 500) errores['endpoint'] = 'El endpoint debe ser https.';
  if (!p256dh || p256dh.length > 255) errores['p256dh'] = 'Falta la clave.';
  if (!auth || auth.length > 255) errores['auth'] = 'Falta la clave.';
  if (Object.keys(errores).length > 0) {
    throw errorDeDatos(errores, 'El navegador no entregó una suscripción válida. Intenta de nuevo.');
  }

  // El mismo navegador pudo estar con otra cuenta: queda a nombre de quien activa ahora.
  try {
    const [fila] = await db.query<{ id: number }>(
      `insert into push_suscripciones (usuario_id, endpoint, p256dh, auth, dispositivo) values ($1, $2, $3, $4, $5)
       on conflict (endpoint) do update set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh,
         auth = excluded.auth, dispositivo = excluded.dispositivo
       returning id`,
      [usuario.id, endpoint, p256dh, auth, dispositivo],
    );
    return json({ ok: true, id: fila!.id }, 201);
  } catch (e) {
    if (esDuplicado(e)) throw errorDeDatos({ endpoint: 'Intenta de nuevo.' });
    throw e;
  }
}

/** POST /admin/push/suscripciones/quitar con {endpoint}: este dispositivo deja de recibir avisos. */
export async function quitar(db: Db, p: Peticion, usuario: Usuario): Promise<Response> {
  const endpoint = String((await p.cuerpo())['endpoint'] ?? '');
  const borradas = await db.query('delete from push_suscripciones where endpoint = $1 and usuario_id = $2 returning id', [
    endpoint,
    usuario.id,
  ]);
  return json({ ok: true, borradas: borradas.length });
}

/**
 * PATCH /admin/push/ajustes con {recordatorioMinutos}: cuánto antes de cada cita llega el
 * recordatorio (0 lo apaga). Es para todas las cuentas del panel.
 */
export async function ajustes(db: Db, p: Peticion): Promise<Response> {
  const valor = (await p.cuerpo())['recordatorioMinutos'];
  const minutos = typeof valor === 'number' || (typeof valor === 'string' && /^\d+$/.test(valor)) ? Number(valor) : NaN;
  if (!ANTICIPACIONES.includes(minutos)) {
    throw errorDeDatos({ recordatorioMinutos: 'Opción no válida.' }, 'Elige una de las opciones.');
  }
  await guardarAjuste(db, 'avisos', { ...(await leerAjuste(db, 'avisos', {})), recordatorioMinutos: minutos });
  return json({ recordatorioMinutos: minutos });
}

/** POST /admin/push/prueba: un aviso de prueba a los dispositivos de esta cuenta. */
export async function prueba(db: Db, usuario: Usuario): Promise<Response> {
  if (!pushConfigurado()) throw new ErrorHttp(503, 'El servidor todavía no tiene configurados los avisos.');
  return json(
    await avisarAUsuario(
      db,
      usuario.id,
      notificacion(
        'Así se ven tus avisos',
        'Te llegará uno como este cada vez que alguien aparte una cita.',
        '/admin',
        'prueba',
      ),
    ),
  );
}
