import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { Db } from '../db';
import { almacenBlob, usarAlmacen } from '../fotos';
import { usarShell } from '../pagina';
import { usarEnvio } from '../push';
import { baseDePrueba, Navegador, proximo } from './ayuda';

let db: Db & { cerrar(): Promise<void> };
const enviados: string[] = [];

beforeAll(async () => {
  db = await baseDePrueba();
  usarShell(
    '<html><head><title>Nails by Ivonne</title><meta name="description" content="x"><meta property="og:title" content="x"><link rel="canonical" href="/"></head><body></body></html>',
  );
});
afterAll(async () => {
  usarShell(null);
  await db.cerrar();
});
afterEach(async () => {
  usarEnvio(null);
  enviados.length = 0;
  await db.query('delete from citas');
  await db.query('delete from bloqueos');
  await db.query('delete from limites');
  await db.query('delete from push_suscripciones');
});

describe('catálogo', () => {
  it('entrega categorías y diseños visibles en orden', async () => {
    await db.query("update trabajos set visible = false where codigo = 'NI-02'");
    const { status, datos } = await new Navegador(db).json('GET', '/catalogo');
    expect(status).toBe(200);
    expect(datos['categorias'].map((c: { id: string }) => c.id)).toEqual(['clasicos', 'brillo', 'arte']);
    expect(datos['trabajos'].length).toBe(35);
    expect(datos['trabajos'].some((t: { id: string }) => t.id === 'NI-02')).toBe(false);
    expect(datos['trabajos'][0]).toMatchObject({ imagen: { widths: expect.any(Array) } });
    await db.query("update trabajos set visible = true where codigo = 'NI-02'");
  });

  it('busca un diseño sin importar mayúsculas', async () => {
    const n = new Navegador(db);
    expect((await n.json('GET', '/catalogo/ni-25')).datos['trabajo'].id).toBe('NI-25');
    expect((await n.json('GET', '/catalogo/NI-99')).status).toBe(404);
  });

  it('arma la página de un diseño con sus meta tags', async () => {
    const r = await new Navegador(db).pedir('GET', '/disenos/ni-25');
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(html).toContain('<link rel="canonical" href="https://nails.test/disenos/ni-25">');
    expect(html).toContain('<meta property="og:image" content="https://nails.test/images/trabajos/og/ni-25.jpg">');
    expect(html.match(/og:title/g)?.length).toBe(1);
    const noExiste = await new Navegador(db).pedir('GET', '/disenos/ni-99');
    expect(noExiste.status).toBe(404);
    expect(await noExiste.text()).toContain('noindex');
  });

  it('el sitemap incluye los diseños visibles', async () => {
    const xml = await (await new Navegador(db).pedir('GET', '/sitemap.xml')).text();
    expect(xml).toContain('<loc>https://nails.test/</loc>');
    expect(xml).toContain('<loc>https://nails.test/disena</loc>');
    expect(xml).toContain('<loc>https://nails.test/disenos/ni-25</loc>');
  });

  it('responde 404 y 405 en JSON', async () => {
    const n = new Navegador(db);
    expect((await n.json('GET', '/nada')).status).toBe(404);
    expect((await n.json('DELETE', '/catalogo')).status).toBe(405);
  });
});

describe('agenda pública', () => {
  const lunes = proximo(1);
  const pedir = (n: Navegador, extra: Record<string, unknown> = {}) =>
    n.json('POST', '/agenda/citas', {
      nombre: 'Ana López',
      telefono: '33 1234 5678',
      fecha: lunes,
      hora: '16:00',
      nota: 'Quiero algo discreto',
      disenos: ['ni-25', 'NI-02', 'NI-99'],
      ...extra,
    });

  it('aparta una cita pendiente con sus diseños y avisa a Ivonne', async () => {
    usarEnvio(async (_s, payload) => {
      enviados.push(payload);
      return 201;
    });
    await db.query(
      "insert into push_suscripciones (usuario_id, endpoint, p256dh, auth) values (1, 'https://push.test/1', 'k', 'a')",
    );
    const { status, datos } = await pedir(new Navegador(db));
    expect(status).toBe(201);
    expect(datos['cita']).toMatchObject({ fecha: lunes, hora: '16:00', estado: 'pendiente' });

    const [cita] = await db.query<{ telefono: string; disenos: number }>(
      'select telefono, (select count(*)::int from citas_trabajos where cita_id = citas.id) as disenos from citas',
    );
    expect(cita).toEqual({ telefono: '523312345678', disenos: 2 });
    expect(enviados).toHaveLength(1);
    expect(JSON.parse(enviados[0]!).notification).toMatchObject({
      title: 'Nueva cita por confirmar',
      body: expect.stringContaining('Ana López · lunes'),
      // Al tocarla se abre el detalle de esa cita.
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: `/admin/citas/${datos['cita'].id}` },
        },
      },
    });
  });

  it('guarda las fotos del diseño que trae la clienta y solo el panel las ve', async () => {
    const guardados = new Map<string, Buffer>();
    usarAlmacen({
      guardar: async (ruta, datos) => {
        guardados.set(ruta, datos);
        return `https://blob.test/${ruta}`;
      },
      borrar: async () => undefined,
      esPropia: () => false,
    });
    usarEnvio(async (_s, payload) => {
      enviados.push(payload);
      return 201;
    });
    await db.query(
      `insert into push_suscripciones (usuario_id, endpoint, p256dh, auth) values ((select id from usuarios limit 1), 'https://push.test/f', 'x', 'y')`,
    );
    try {
      const jpg = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#c06' } })
        .withExif({ IFD0: { Make: 'Teléfono' } })
        .jpeg()
        .toBuffer();
      const foto = `data:image/jpeg;base64,${jpg.toString('base64')}`;
      const r = await pedir(new Navegador(db), { fotos: [foto, 'data:text/html;base64,PGI+', foto, foto] });
      expect(r.status).toBe(201);
      // Máximo 3: la inválida se descarta sin perder la cita y la cuarta ni se mira.
      expect(r.datos['fotosFallidas']).toBe(1);
      expect(JSON.stringify(r.datos)).not.toContain('blob.test');
      expect(guardados.size).toBe(2);
      const [ruta, datos] = [...guardados][0]!;
      expect(ruta).toMatch(/^referencias\/[0-9a-f-]{36}\.webp$/);
      const meta = await sharp(datos).metadata();
      expect(meta).toMatchObject({ format: 'webp', width: 1280, height: 640 });
      expect(meta.exif).toBeUndefined();
      expect(JSON.parse(enviados[0]!).notification.body).toContain('trae 2 fotos de su diseño');

      const panel = new Navegador(db);
      await panel.entrar();
      const semana = await panel.json('GET', `/admin/agenda?semana=${lunes}`);
      // Las dos se procesan a la vez y cualquiera puede guardarse primero: se comparan sin orden.
      const referencias = semana.datos['citas'][0].referencias as { url: string }[];
      expect(referencias.map((x) => x.url).sort()).toEqual(
        [...guardados.keys()].map((k) => `https://blob.test/${k}`).sort(),
      );
      for (const x of referencias) expect(x).toMatchObject({ ancho: 1280, alto: 640 });
    } finally {
      usarAlmacen(almacenBlob);
    }
  });

  it('si falla el guardado de la foto, la cita queda apartada', async () => {
    usarAlmacen({
      guardar: async () => {
        throw new Error('sin espacio');
      },
      borrar: async () => undefined,
      esPropia: () => false,
    });
    try {
      const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#fff' } })
        .png()
        .toBuffer();
      const r = await pedir(new Navegador(db), { fotos: [`data:image/png;base64,${png.toString('base64')}`] });
      expect(r.status).toBe(201);
      expect(r.datos['fotosFallidas']).toBe(1);
      expect((await db.query('select 1 from citas where referencias is null')).length).toBe(1);
    } finally {
      usarAlmacen(almacenBlob);
    }
  });

  it('guarda el diseño del probador limpio y lo anuncia', async () => {
    usarEnvio(async (_s, payload) => {
      enviados.push(payload);
      return 201;
    });
    await db.query(
      "insert into push_suscripciones (usuario_id, endpoint, p256dh, auth) values (1, 'https://push.test/1', 'k', 'a')",
    );
    const probador = {
      forma: 'almendra',
      color: '#e3b9ab',
      pedreria: 'perlas',
      intruso: 'x',
      estilo: '<script>alert(1)</script>',
    };
    expect((await pedir(new Navegador(db), { probador, disenos: [] })).status).toBe(201);
    const [cita] = await db.query<{ probador: unknown }>('select probador from citas');
    expect(cita!.probador).toEqual({ forma: 'almendra', color: '#e3b9ab', pedreria: 'perlas' });
    expect(JSON.parse(enviados[0]!).notification.body).toContain('diseño del probador');

    // Sin forma no es un diseño.
    await db.query('delete from citas');
    expect((await pedir(new Navegador(db), { probador: { color: '#fff' } })).status).toBe(201);
    const [otra] = await db.query<{ probador: unknown }>('select probador from citas');
    expect(otra!.probador).toBeNull();
  });

  it('no ofrece ni deja apartar un horario ocupado o bloqueado', async () => {
    const n = new Navegador(db);
    expect((await pedir(n)).status).toBe(201);
    const otra = await pedir(new Navegador(db));
    expect(otra.status).toBe(422);
    expect(otra.datos).toMatchObject({
      ocupado: true,
      errores: { hora: 'Ese horario ya está apartado.' },
    });

    await db.query("insert into bloqueos (fecha, hora) values ($1, '18:00')", [lunes]);
    await db.query('insert into bloqueos (fecha) values ($1::date + 1)', [lunes]);
    const bloqueada = await pedir(n, { hora: '18:00' });
    expect(bloqueada.datos).toMatchObject({
      ocupado: true,
      errores: { hora: 'Ese horario no está disponible. Elige otro.' },
    });

    const { datos } = await n.json('GET', '/agenda/disponibilidad');
    expect(datos['ocupados']).toEqual([`${lunes} 16:00`, `${lunes} 18:00`]);
    expect(datos['diasBloqueados']).toHaveLength(1);
    expect(datos['agenda'].zonaHoraria).toBe('America/Mexico_City');
    expect(JSON.stringify(datos)).not.toContain('Ana');
  });

  it('una cita cancelada libera el horario', async () => {
    expect((await pedir(new Navegador(db))).status).toBe(201);
    await db.query("update citas set estado = 'cancelada'");
    expect((await pedir(new Navegador(db))).status).toBe(201);
  });

  describe('avisos en el teléfono de la clienta', () => {
    const sub = (endpoint = 'https://fcm.googleapis.com/fcm/send/abc') => ({
      endpoint,
      keys: { p256dh: 'BNcRdreALRFXTkOOUHK1', auth: 'tBHItJI5svbpez7KI4CCXg' },
    });
    const titulos = () => enviados.map((e) => JSON.parse(e).notification.title);

    beforeEach(() => {
      process.env['PUSH_PUBLIC_KEY'] = 'publica';
      process.env['PUSH_PRIVATE_KEY'] = 'privada';
      usarEnvio(async (_s, payload) => {
        enviados.push(payload);
        return 201;
      });
    });
    afterEach(() => {
      delete process.env['PUSH_PUBLIC_KEY'];
      delete process.env['PUSH_PRIVATE_KEY'];
    });

    it('le avisa cuando Ivonne confirma, cambia o cancela su cita', async () => {
      const n = new Navegador(db);
      const { datos } = await pedir(n);
      const { id } = datos['cita'];
      expect(datos['avisos'].clavePublica).toBe('publica');
      const { firma } = datos['avisos'];
      expect((await n.json('POST', `/agenda/citas/${id}/avisos`, { ...sub(), firma })).status).toBe(201);
      expect((await n.json('POST', `/agenda/citas/${id}/avisos`, { ...sub(), firma })).status).toBe(201);

      const panel = new Navegador(db);
      await panel.entrar();
      await panel.json('PATCH', `/admin/citas/${id}`, { estado: 'confirmada' });
      // Repetir lo mismo no vuelve a avisar.
      await panel.json('PATCH', `/admin/citas/${id}`, { estado: 'confirmada' });
      await panel.json('PATCH', `/admin/citas/${id}`, { fecha: lunes, hora: '18:00' });
      await panel.json('PATCH', `/admin/citas/${id}`, { estado: 'cancelada' });
      expect(titulos()).toEqual(['Tu cita está confirmada', 'Tu cita cambió de horario', 'Tu cita se canceló']);
      expect(JSON.parse(enviados[1]!).notification.body).toMatch(/^Ahora es el lunes .*, 6:00 p\. m\. Si no te queda/);
    });

    it('solo acepta la firma de esa cita y servicios de push de verdad', async () => {
      const n = new Navegador(db);
      const una = (await pedir(n)).datos;
      const otra = (await pedir(n, { hora: '18:00' })).datos;
      const ruta = `/agenda/citas/${una['cita'].id}/avisos`;
      const { firma } = una['avisos'];
      expect((await n.json('POST', ruta, { ...sub(), firma: otra['avisos'].firma })).status).toBe(404);
      expect((await n.json('POST', ruta, sub())).status).toBe(404);
      for (const malo of [
        'https://ejemplo.com/x',
        'http://fcm.googleapis.com/x',
        'https://fcm.googleapis.com.ejemplo.com/x',
        'https://fcm.googleapis.com:8443/x',
        'https://169.254.169.254/x',
      ]) {
        expect((await n.json('POST', ruta, { ...sub(malo), firma })).status).toBe(422);
      }
      for (const bueno of ['https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/x']) {
        expect((await n.json('POST', ruta, { ...sub(bueno), firma })).status).toBe(201);
      }
    });

    it('sin claves de push no se ofrecen', async () => {
      delete process.env['PUSH_PUBLIC_KEY'];
      expect((await pedir(new Navegador(db))).datos['avisos']).toBeNull();
    });
  });

  it('entrega el evento para el calendario, sin datos de nadie', async () => {
    const n = new Navegador(db);
    const r = await n.pedir('GET', '/agenda/cita.ics?fecha=2026-12-29&hora=20:00');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('text/calendar; charset=UTF-8');
    const ics = await r.text();
    // 8:00 p. m. de Guadalajara son las 2:00 UTC del día siguiente; dura 2 horas.
    expect(ics).toContain('DTSTART:20261230T020000Z\r\nDTEND:20261230T040000Z\r\n');
    expect(ics).toContain('SUMMARY:Cita de uñas con Ivonne\r\n');
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    // Sin los saltos de las líneas largas, el texto sigue completo.
    expect(ics.replace(/\r\n /g, '')).toContain('Si necesitas cambiarla\\, escríbele.');
    expect((await n.pedir('GET', '/agenda/cita.ics?fecha=2026-13-40&hora=20:00')).status).toBe(400);
    expect((await n.pedir('GET', '/agenda/cita.ics?fecha=2026-12-29')).status).toBe(400);
  });

  it('revisa los datos', async () => {
    const { status, datos } = await pedir(new Navegador(db), {
      nombre: ' ',
      telefono: '123',
      hora: '15:00',
    });
    expect(status).toBe(422);
    expect(datos['ocupado']).toBe(false);
    expect(datos['errores']).toEqual({
      nombre: 'Escribe tu nombre.',
      telefono: 'Revisa el número: escribe los 10 dígitos con lada.',
      hora: 'Esa hora no está en el horario de ese día.',
    });
  });

  it('frena a los bots y los abusos', async () => {
    expect((await pedir(new Navegador(db), { sitio: 'spam' })).status).toBe(400);
    const n = new Navegador(db);
    const horas = ['14:00', '16:00', '18:00', '20:00'];
    for (let i = 0; i < 5; i++) {
      const fecha = i < 4 ? lunes : proximo(2);
      expect((await pedir(n, { fecha, hora: horas[i % 4], telefono: `331234567${i}` })).status).toBe(201);
    }
    const sexta = await pedir(n, { fecha: proximo(2), hora: '16:00', telefono: '3312345675' });
    expect(sexta.status).toBe(429);
    // Otra IP sí puede.
    const otra = new Navegador(db);
    otra.ip = '198.51.100.1';
    expect((await pedir(otra, { fecha: proximo(2), hora: '16:00', telefono: '3312345675' })).status).toBe(201);
  });

  it('una cita a otra hora también ocupa los horarios con los que se encima', async () => {
    const panel = new Navegador(db);
    await panel.entrar();
    const cita = { nombre: 'Bety', telefono: '3399998888', fecha: lunes, hora: '15:00' };
    expect((await panel.json('POST', '/admin/citas', cita)).status).toBe(201);

    const { datos } = await new Navegador(db).json('GET', '/agenda/disponibilidad');
    expect(datos['ocupados']).toEqual([`${lunes} 14:00`, `${lunes} 15:00`, `${lunes} 16:00`]);
    for (const hora of ['14:00', '16:00']) {
      const r = await pedir(new Navegador(db), { hora });
      expect(r.status).toBe(422);
      expect(r.datos).toMatchObject({ ocupado: true, errores: { hora: 'Ese horario ya está apartado.' } });
    }
    expect((await pedir(new Navegador(db), { hora: '18:00' })).status).toBe(201);
  });

  it('un mismo WhatsApp aparta hasta 2 citas por venir, desde cualquier conexión', async () => {
    const desde = (ip: string) => {
      const n = new Navegador(db);
      n.ip = ip;
      return n;
    };
    // Las que ya pasaron no cuentan.
    await db.query(
      "insert into citas (nombre, telefono, fecha, hora, estado) values ('Ana', '523312345678', '2026-01-05', '16:00', 'confirmada')",
    );
    expect((await pedir(desde('198.51.100.1'), { hora: '14:00' })).status).toBe(201);
    expect((await pedir(desde('198.51.100.2'), { hora: '16:00' })).status).toBe(201);
    const tercera = await pedir(desde('198.51.100.3'), { hora: '18:00', telefono: '+52 1 33 1234 5678' });
    expect(tercera.status).toBe(429);
    expect(tercera.datos['message']).toBe(
      'Ya tienes 2 citas apartadas con este WhatsApp. Si necesitas otra, escríbele a Ivonne.',
    );
    // Al cancelar una se libera el lugar.
    await db.query("update citas set estado = 'cancelada' where hora = '14:00'");
    expect((await pedir(desde('198.51.100.3'), { hora: '18:00' })).status).toBe(201);
  });
});
