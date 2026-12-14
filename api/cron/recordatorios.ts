import { handleSchedule } from '@vercel/schedules';
import { mandarRecordatorios } from '../_lib/avisos';
import { db } from '../_lib/db';

/** Recordatorio a Ivonne antes de cada cita. Lo corre Vercel Schedules cada 15 minutos (vercel.json). */
export const POST = handleSchedule(async (meta) => {
  console.log(`${meta.name} (${meta.executionId}):`, await mandarRecordatorios(db()));
});
