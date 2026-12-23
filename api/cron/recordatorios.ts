import { handleSchedule } from '@vercel/schedules';
import { mandarRecordatorios, mandarRecordatoriosClientas } from '../_lib/avisos';
import { db } from '../_lib/db';

/** Recordatorios antes de cada cita, a Ivonne y a las clientas que los pidieron. Lo corre Vercel Schedules cada 15 minutos (vercel.json). */
export const POST = handleSchedule(async (meta) => {
  console.log(`${meta.name} (${meta.executionId}):`, await mandarRecordatorios(db()));
  console.log(await mandarRecordatoriosClientas(db()));
});
