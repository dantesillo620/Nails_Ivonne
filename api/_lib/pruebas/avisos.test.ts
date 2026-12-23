import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mandarRecordatorios, mandarRecordatoriosClientas, mandarResumen } from '../avisos';
import { Agenda, AGENDA_INICIAL } from '../agenda';
import { citasPorRecordar } from '../citas';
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
      expect.objectContaining({ title: 'Hoy tienes 2 citas', body: '4:00 p. m. Ana · 6:00 p. m. Bety (por confirmar) · 1 solicitud por confirmar · 1 recordatorio por mandar' }),
    ]);
    expect(await mandarResumen(db, MANANA)).toContain('ya se había mandado');
    expect(enviados).toHaveLength(1);
  });

  it('le recuerda a Ivonne escribirles a las clientas de mañana', async () => {
    await cita('Dani', '2026-11-06', '14:00');
    await cita('Eva', '2026-11-06', '16:00');
    await cita('Fer', '2026-11-06', '18:00', 'pendiente');
    await db.query("update citas set clienta_avisada = now() where nombre = 'Eva'");
    await mandarResumen(db, new Date('2026-11-05T14:00:00Z'));
    expect(enviados[0]).toMatchObject({
      title: 'Hoy no tienes citas',
      body: '1 solicitud por confirmar · 1 recordatorio por mandar',
    });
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

describe('citas por recordar a las clientas', () => {
  const nombres = async (ahora: string) =>
    (await citasPorRecordar(db, new Agenda(AGENDA_INICIAL, new Date(ahora)))).map((c) => c.nombre);

  it('son las confirmadas de mañana; el sábado, las del lunes', async () => {
    await cita('Hoy', '2026-11-05', '16:00');
    await cita('Viernes', '2026-11-06', '14:00');
    await cita('Pendiente', '2026-11-06', '16:00', 'pendiente');
    await cita('Sábado', '2026-11-07', '09:00');
    await cita('Lunes', '2026-11-09', '14:00');
    await cita('Martes', '2026-11-10', '14:00');
    expect(await nombres('2026-11-05T14:00:00Z')).toEqual(['Viernes']);
    expect(await nombres('2026-11-07T14:00:00Z')).toEqual(['Lunes']);
    // El viernes no se trabaja: el jueves salen las del sábado (y la que sí dejó el viernes).
    await db.query("insert into bloqueos (fecha) values ('2026-11-06')");
    expect(await nombres('2026-11-05T14:00:00Z')).toEqual(['Viernes', 'Sábado']);
    await db.query('delete from bloqueos');
  });
});

describe('recordatorios a las clientas', () => {
  const conAvisos = async (nombre: string, endpoint = `https://push.test/${nombre}`) =>
    db.query(
      `insert into avisos_clientas (cita_id, endpoint, p256dh, auth) select id, $2, 'k', 'a' from citas where nombre = $1`,
      [nombre, endpoint],
    );
  const correr = async (ahora: string) => {
    enviados.length = 0;
    await mandarRecordatoriosClientas(db, new Date(ahora));
    return enviados.map((e) => `${e.title}: ${e.body}`);
  };

  it('un día antes y dos horas antes, una sola vez y solo si está confirmada', async () => {
    await cita('Ana', '2026-11-06', '16:00');
    await cita('Bety', '2026-11-06', '18:00', 'pendiente');
    await cita('Caro', '2026-11-06', '14:00');
    await conAvisos('Ana');
    await conAvisos('Bety');
    // Jueves 3:30 p. m.: todavía falta más de un día.
    expect(await correr('2026-11-05T21:30:00Z')).toEqual([]);
    const dia = 'Mañana es tu cita con Ivonne: 4:00 p. m. Si no puedes venir, avísale por WhatsApp.';
    expect(await correr('2026-11-05T21:50:00Z')).toEqual([dia]);
    expect(await correr('2026-11-05T22:05:00Z')).toEqual([]);
    // Viernes 1:50 p. m.
    const horas = 'Hoy es tu cita con Ivonne: 4:00 p. m. Si no puedes venir, avísale por WhatsApp.';
    expect(await correr('2026-11-06T19:50:00Z')).toEqual([horas]);
    expect(await correr('2026-11-06T20:05:00Z')).toEqual([]);
  });

  it('si la apartó con poca anticipación, solo llega el de dos horas antes', async () => {
    await cita('Ana', '2026-11-06', '09:00');
    await conAvisos('Ana');
    expect(await correr('2026-11-05T23:00:00Z')).toEqual([]);
    expect(await correr('2026-11-06T13:05:00Z')).toHaveLength(1);
  });

  it('un teléfono que ya no existe se borra, pero no uno recién registrado', async () => {
    await cita('Ana', '2026-11-06', '16:00');
    await conAvisos('Ana');
    usarEnvio(async () => 410);
    // Google puede responder 410 justo después de registrarlo.
    await correr('2026-11-05T21:50:00Z');
    expect(await db.query('select 1 from avisos_clientas')).toHaveLength(1);
    await db.query("update avisos_clientas set created = now() - interval '1 hour'");
    await correr('2026-11-06T19:50:00Z');
    expect(await db.query('select 1 from avisos_clientas')).toHaveLength(0);
  });

  it('a quien le llega sola, Ivonne no tiene que recordarle', async () => {
    await cita('Ana', '2026-11-06', '16:00');
    await cita('Bety', '2026-11-06', '18:00');
    await conAvisos('Ana');
    await mandarResumen(db, MANANA);
    expect(enviados[0]!.body).toBe('1 recordatorio por mandar');
  });
});
