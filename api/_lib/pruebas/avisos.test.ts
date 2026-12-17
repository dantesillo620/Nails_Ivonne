import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mandarRecordatorios, mandarResumen } from '../avisos';
import type { Db } from '../db';
import { usarEnvio } from '../push';
import { baseDePrueba } from './ayuda';

let db: Db & { cerrar(): Promise<void> };
const enviados: { title: string; body: string; data: { onActionClick: { default: { url: string } } } }[] = [];

beforeAll(async () => {
  db = await baseDePrueba();
  await db.query("insert into push_suscripciones (usuario_id, endpoint, p256dh, auth) values (1, 'https://push.test/1', 'k', 'a')");
});
afterAll(() => db.cerrar());
beforeEach(async () => {
  enviados.length = 0;
  usarEnvio(async (_s, payload) => {
    enviados.push(JSON.parse(payload).notification);
    return 201;
  });
  await db.query('delete from citas');
  await db.query("delete from ajustes where clave in ('resumen', 'avisos')");
});

async function cita(nombre: string, fecha: string, hora: string, estado = 'confirmada') {
  await db.query('insert into citas (nombre, telefono, fecha, hora, estado) values ($1, $2, $3, $4, $5)', [
    nombre,
    '523312345678',
    fecha,
    hora,
    estado,
  ]);
}

// Jueves 5 de noviembre de 2026, 8:00 en Guadalajara.
const MANANA = new Date('2026-11-05T14:00:00Z');

describe('resumen del día', () => {
  it('avisa las citas de hoy una sola vez', async () => {
    await cita('Ana López', '2026-11-05', '16:00');
    await cita('Bety', '2026-11-05', '18:00', 'pendiente');
    await cita('Caro', '2026-11-05', '20:00', 'cancelada');
    await cita('Dani', '2026-11-06', '14:00');

    expect(await mandarResumen(db, MANANA)).toContain('Hoy tienes 2 citas');
    expect(enviados).toEqual([
      expect.objectContaining({ title: 'Hoy tienes 2 citas', body: '4:00 p. m. Ana · 6:00 p. m. Bety (por confirmar) · 1 solicitud por confirmar' }),
    ]);
    expect(await mandarResumen(db, MANANA)).toContain('ya se había mandado');
    expect(enviados).toHaveLength(1);
  });

  it('sin citas no manda nada', async () => {
    expect(await mandarResumen(db, MANANA)).toContain('no se manda aviso');
    expect(enviados).toHaveLength(0);
  });
});

describe('recordatorios', () => {
  it('avisa cada cita una vez, antes de que empiece', async () => {
    await cita('Ana', '2026-11-05', '16:00'); // 22:00 UTC
    await cita('Bety', '2026-11-05', '18:00');

    // 14:40: faltan 80 minutos; con 60 de anticipación y 30 de margen ya entra.
    expect(await mandarRecordatorios(db, new Date('2026-11-05T20:40:00Z'))).toContain('En 1 h 20 min: Ana');
    expect(enviados.map((e) => e.title)).toEqual(['En 1 h 20 min: Ana']);
    // Al tocarlo se abre esa cita.
    const [ana] = await db.query<{ id: number }>("select id from citas where nombre = 'Ana'");
    expect(enviados[0]!.data.onActionClick.default.url).toBe(`/admin/citas/${ana!.id}`);
    // La siguiente vuelta no repite.
    await mandarRecordatorios(db, new Date('2026-11-05T20:55:00Z'));
    expect(enviados).toHaveLength(1);
    // Una cita que ya empezó no se recuerda.
    expect(await mandarRecordatorios(db, new Date('2026-11-06T00:01:00Z'))).toBe('No hay citas por recordar.');
  });

  it('respeta la anticipación elegida o que estén apagados', async () => {
    await cita('Ana', '2026-11-05', '16:00');
    await db.query(`insert into ajustes (clave, valor) values ('avisos', '{"recordatorioMinutos": 0}')`);
    expect(await mandarRecordatorios(db, new Date('2026-11-05T21:30:00Z'))).toContain('apagados');
    await db.query(`update ajustes set valor = '{"recordatorioMinutos": 30}' where clave = 'avisos'`);
    expect(await mandarRecordatorios(db, new Date('2026-11-05T20:30:00Z'))).toBe('No hay citas por recordar.');
    expect(await mandarRecordatorios(db, new Date('2026-11-05T21:30:00Z'))).toContain('En 30 min: Ana');
  });
});
