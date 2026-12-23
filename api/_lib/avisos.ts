import type { Db } from './db';
import { Agenda, formatoDia, formatoHora, instanteEn, sumarDias } from './agenda';
import { guardarAjuste, leerAjuste } from './ajustes';
import { citasPorRecordar } from './citas';
import { limpiarVencidos } from './limites';
import {
  avisarAClienta,
  avisarATodos,
  mandar,
  notificacion,
  notificacionClienta,
  pushConfigurado,
  type Suscripcion,
} from './push';

/**
 * Avisos de la agenda para Ivonne y para las clientas que los pidieron, como notificaciones. Los lanzan las funciones de
 * api/cron/ con Vercel Schedules (ver vercel.json):
 *
 *   resumen         resumen del día, cada mañana a las 8:00 de Guadalajara
 *   recordatorios   aviso antes de cada cita, a Ivonne y a la clienta, cada 15 minutos
 *
 * Usan la hora de Guadalajara, sin importar la zona horaria del servidor.
 */
export const RECORDATORIO_PREDETERMINADO = 60;
/** Anticipaciones que Ivonne puede elegir en el panel (0: sin recordatorios). */
export const ANTICIPACIONES = [0, 30, 60, 120, 180];
/**
 * El plan gratis de Vercel corre la tarea cada 15 minutos con hasta 15 de retraso, así que
 * entre una vuelta y otra pueden pasar hasta 30. Se avisa desde un poco antes para que
 * ninguna cita se quede sin recordatorio: llega entre la anticipación elegida y 30 minutos antes.
 */
export const MARGEN_MINUTOS = 30;

export function anticipacion(avisos: { recordatorioMinutos?: unknown }): number {
  const minutos = Number(avisos.recordatorioMinutos ?? RECORDATORIO_PREDETERMINADO);
  return ANTICIPACIONES.includes(minutos) ? minutos : RECORDATORIO_PREDETERMINADO;
}

interface CitaAviso {
  id: number;
  nombre: string;
  fecha: string;
  hora: string;
  estado: string;
}

/**
 * Título y texto del resumen, o null si no hay nada que avisar. `porRecordar`: clientas a las que
 * Ivonne todavía no les recuerda su cita de mañana.
 */
export function textoResumen(
  deHoy: CitaAviso[],
  pendientes: number,
  porRecordar = 0,
): { titulo: string; cuerpo: string } | null {
  if (deHoy.length === 0 && pendientes === 0 && porRecordar === 0) return null;
  const n = deHoy.length;
  const titulo = n === 0 ? 'Hoy no tienes citas' : n === 1 ? 'Hoy tienes 1 cita' : `Hoy tienes ${n} citas`;
  const partes = deHoy.map(
    (c) => `${formatoHora(c.hora)} ${c.nombre.split(' ')[0]}${c.estado === 'pendiente' ? ' (por confirmar)' : ''}`,
  );
  if (pendientes > 0) {
    partes.push(pendientes === 1 ? '1 solicitud por confirmar' : `${pendientes} solicitudes por confirmar`);
  }
  if (porRecordar > 0) {
    partes.push(porRecordar === 1 ? '1 recordatorio por mandar' : `${porRecordar} recordatorios por mandar`);
  }
  return { titulo, cuerpo: partes.join(' · ') };
}

/** Texto del aviso: 'En 1 h: Ana' / '4:00 p. m. · NI-25 · aún por confirmar'. */
export function textoRecordatorio(c: CitaAviso, codigos: string[], faltan: number): { titulo: string; cuerpo: string } {
  // Se redondea a 5 minutos: la tarea no corre al minuto exacto.
  const redondeo = Math.max(5, Math.round(faltan / 5) * 5);
  const h = Math.floor(redondeo / 60);
  const m = redondeo % 60;
  const cuando = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
  const partes = [formatoHora(c.hora)];
  if (codigos.length > 0) partes.push(codigos.join(', '));
  if (c.estado === 'pendiente') partes.push('aún por confirmar');
  return { titulo: `En ${cuando}: ${c.nombre}`, cuerpo: partes.join(' · ') };
}

/** Manda el resumen del día una sola vez por día. Devuelve lo que pasó, para el log. */
export async function mandarResumen(db: Db, ahora = new Date()): Promise<string> {
  await limpiarVencidos(db);
  const agenda = await Agenda.desdeDb(db, ahora);
  const hoy = agenda.hoy();
  const estado = await leerAjuste<{ ultimoResumen?: string }>(db, 'resumen', {});
  if (estado.ultimoResumen === hoy) return `El resumen de ${hoy} ya se había mandado.`;

  const deHoy = await db.query<CitaAviso>(
    `select id, nombre, to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora, estado
     from citas where estado <> 'cancelada' and fecha = $1 order by hora, id`,
    [hoy],
  );
  const [{ n: pendientes } = { n: 0 }] = await db.query<{ n: number }>(
    `select count(*)::int as n from citas where estado = 'pendiente' and fecha >= $1`,
    [hoy],
  );
  const porRecordar = (await citasPorRecordar(db, agenda)).filter((c) => !c.avisada && !c.automatico).length;
  const resumen = textoResumen(deHoy, pendientes, porRecordar);
  if (!resumen) return `Hoy (${hoy}) no hay citas ni pendientes: no se manda aviso.`;
  if (!pushConfigurado()) return 'Faltan las claves de push (PUSH_PUBLIC_KEY y PUSH_PRIVATE_KEY).';

  await guardarAjuste(db, 'resumen', { ...estado, ultimoResumen: hoy });
  const r = await avisarATodos(db, notificacion(resumen.titulo, resumen.cuerpo, '/admin', 'resumen'));
  return `${resumen.titulo} — ${resumen.cuerpo} (enviadas: ${r.enviadas}, fallidas: ${r.fallidas})`;
}

/**
 * Avisa de las citas que empiezan dentro de la anticipación elegida (ajuste 'avisos'), una
 * vez por cita. Las que ya empezaron no se recuerdan (llegaría tarde).
 */
export async function mandarRecordatorios(db: Db, ahora = new Date()): Promise<string> {
  const minutos = anticipacion(await leerAjuste(db, 'avisos', {}));
  if (minutos === 0) return 'Los recordatorios están apagados en el panel.';
  if (!pushConfigurado()) return 'Faltan las claves de push (PUSH_PUBLIC_KEY y PUSH_PRIVATE_KEY).';

  const agenda = await Agenda.desdeDb(db, ahora);
  const zona = agenda.config.zonaHoraria;
  const ventana = minutos + MARGEN_MINUTOS;
  const hasta = new Agenda(agenda.config, new Date(ahora.getTime() + ventana * 60_000)).hoy();
  const candidatas = await db.query<CitaAviso>(
    `select id, nombre, to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora, estado
     from citas where estado <> 'cancelada' and recordada is null and fecha between $1 and $2
     order by fecha, hora`,
    [agenda.hoy(), hasta],
  );

  const enviados: string[] = [];
  for (const c of candidatas) {
    const faltan = Math.floor((instanteEn(c.fecha, c.hora, zona).getTime() - ahora.getTime()) / 60_000);
    if (faltan <= 0 || faltan > ventana) continue;
    // Se marca antes de mandar: si la tarea corre dos veces a la vez, solo una avisa.
    const marcada = await db.query('update citas set recordada = now() where id = $1 and recordada is null returning id', [
      c.id,
    ]);
    if (marcada.length === 0) continue;
    const codigos = (
      await db.query<{ codigo: string }>(
        `select t.codigo from citas_trabajos ct join trabajos t on t.id = ct.trabajo_id
         where ct.cita_id = $1 order by t.orden, t.id`,
        [c.id],
      )
    ).map((f) => f.codigo);
    const aviso = textoRecordatorio(c, codigos, faltan);
    await avisarATodos(db, notificacion(aviso.titulo, aviso.cuerpo, `/admin/citas/${c.id}`, `recordatorio-${c.id}`));
    enviados.push(`${aviso.titulo} — ${aviso.cuerpo}`);
  }
  return enviados.length > 0 ? `Recordatorios enviados: ${enviados.join(' | ')}` : 'No hay citas por recordar.';
}

/** Ivonne confirmó, movió o canceló la cita: se le avisa a la clienta, si lo pidió. */
export async function avisarCambio(
  db: Db,
  agenda: Agenda,
  cita: { id: number; fecha: string; hora: string },
  cambio: 'confirmada' | 'movida' | 'cancelada',
): Promise<void> {
  // De una cita que ya pasó no hay nada que avisar.
  if (`${cita.fecha} ${cita.hora}` < `${agenda.hoy()} ${agenda.horaActual()}`) return;
  const cuando = `${formatoDia(cita.fecha)}, ${formatoHora(cita.hora)}`;
  const [titulo, cuerpo] = {
    confirmada: ['Tu cita está confirmada', `Ivonne te espera el ${cuando}`],
    movida: ['Tu cita cambió de horario', `Ahora es el ${cuando} Si no te queda, escríbele a Ivonne.`],
    cancelada: ['Tu cita se canceló', `Era el ${cuando} Escríbele a Ivonne para buscar otro horario.`],
  }[cambio] as [string, string];
  await avisarAClienta(db, cita.id, notificacionClienta(titulo, cuerpo, cita.id));
}

const MINUTOS_DIA = 24 * 60;
/** Antes de esto ya no se manda el "mañana es tu cita" (la apartó con poca anticipación). */
const MINIMO_DIA = 22 * 60;
const MINUTOS_HORAS = 2 * 60;
/** La tarea corre cada 15 minutos: se manda desde un poco antes. */
const MARGEN_CLIENTA = 15;

/**
 * Recordatorios a las clientas que pidieron avisos: un día antes y dos horas antes, una vez en
 * cada teléfono. Solo de citas confirmadas: de las otras, Ivonne todavía no les asegura el lugar.
 */
export async function mandarRecordatoriosClientas(db: Db, ahora = new Date()): Promise<string> {
  if (!pushConfigurado()) return 'Faltan las claves de push (PUSH_PUBLIC_KEY y PUSH_PRIVATE_KEY).';
  const agenda = await Agenda.desdeDb(db, ahora);
  const filas = await db.query<
    Suscripcion & { id: number; cita: number; fecha: string; hora: string; dia_antes: unknown; horas_antes: unknown }
  >(
    `select a.id, a.endpoint, a.p256dh, a.auth, a.dia_antes, a.horas_antes, c.id as cita,
            to_char(c.fecha, 'YYYY-MM-DD') as fecha, to_char(c.hora, 'HH24:MI') as hora
     from avisos_clientas a join citas c on c.id = a.cita_id
     where c.estado = 'confirmada' and c.fecha between $1 and $2 and (a.dia_antes is null or a.horas_antes is null)
     order by c.fecha, c.hora, a.id`,
    [agenda.hoy(), sumarDias(agenda.hoy(), 1)],
  );

  let enviados = 0;
  for (const f of filas) {
    const faltan = (instanteEn(f.fecha, f.hora, agenda.config.zonaHoraria).getTime() - ahora.getTime()) / 60_000;
    const cual =
      !f.dia_antes && faltan > MINIMO_DIA && faltan <= MINUTOS_DIA + MARGEN_CLIENTA
        ? 'dia_antes'
        : !f.horas_antes && faltan > 0 && faltan <= MINUTOS_HORAS + MARGEN_CLIENTA
          ? 'horas_antes'
          : null;
    if (!cual) continue;
    // Se marca antes de mandar: si la tarea corre dos veces a la vez, solo una avisa.
    const marcada = await db.query(
      `update avisos_clientas set ${cual} = now() where id = $1 and ${cual} is null returning id`,
      [f.id],
    );
    if (marcada.length === 0) continue;
    const titulo = `${cual === 'dia_antes' ? 'Mañana' : 'Hoy'} es tu cita con Ivonne`;
    const cuerpo = `${formatoHora(f.hora)} Si no puedes venir, avísale por WhatsApp.`;
    enviados += (await mandar(db, [f], notificacionClienta(titulo, cuerpo, f.cita))).enviadas;
  }
  return `Recordatorios a clientas: ${enviados}.`;
}
