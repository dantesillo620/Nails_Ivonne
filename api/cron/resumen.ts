import { handleSchedule } from '@vercel/schedules';
import { mandarResumen } from '../_lib/avisos';
import { db } from '../_lib/db';

/** Resumen del día para Ivonne. Lo corre Vercel Schedules cada mañana (vercel.json). */
export const POST = handleSchedule(async (meta) => {
  console.log(`${meta.name} (${meta.executionId}):`, await mandarResumen(db()));
});
