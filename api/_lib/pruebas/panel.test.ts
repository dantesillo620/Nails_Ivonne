import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db';
import { usarAlmacen, type Almacen } from '../fotos';
import { usarShell } from '../pagina';
import { usarEnvio } from '../push';
import { baseDePrueba, Navegador, proximo } from './ayuda';

let db: Db & { cerrar(): Promise<void> };
const archivos = new Map<string, Buffer>();
const almacen: Almacen = {
  async guardar(ruta, datos) {
    archivos.set(ruta, datos);
    return `https://fotos.test/${ruta}`;
  },
  async borrar(urls) {
    for (const u of urls) archivos.delete(u.replace('https://fotos.test/', ''));
  },
  esPropia: (u) => u.startsWith('https://fotos.test/trabajos/web/'),
};

beforeAll(async () => {
  db = await baseDePrueba();
  usarAlmacen(almacen);
  usarShell('<html><head><title>x</title></head><body></body></html>');
});
afterAll(async () => {
  usarShell(null);
  await db.cerrar();
});
beforeEach(async () => {
  await db.query('delete from limites');
  usarEnvio(null);
});

describe('sesión', () => {
  it('sin sesión, el panel responde 401', async () => {
    const n = new Navegador(db);
    expect((await n.json('GET', '/admin/catalogo')).status).toBe(401);
    const { datos } = await n.json('GET', '/auth/sesion');
    expect(datos).toMatchObject({ usuario: null, csrfToken: expect.stringMatching(/^[a-f0-9]{64}$/) });
  });

  it('entra, ve el panel y sale', async () => {
    const n = new Navegador(db);
    await n.entrar();
    expect((await n.json('GET', '/auth/sesion')).datos['usuario']).toMatchObject({ email: 'ivonne@example.com' });
    expect((await n.json('GET', '/admin/catalogo')).status).toBe(200);
    await n.json('POST', '/auth/logout', {});
    expect((await n.json('GET', '/admin/catalogo')).status).toBe(401);
  });

  it('pide el token CSRF en cada cambio', async () => {
    const n = new Navegador(db);
    await n.entrar();
    const sinToken = await n.pedir('POST', '/admin/bloqueos', { fecha: proximo(1) }, { 'x-csrf-token': 'otro' });
    expect(sinToken.status).toBe(403);
    expect((await n.json('POST', '/auth/login', { email: 'x@y.z', password: 'x' })).status).toBe(401);
    const sinCookie = new Navegador(db);
    expect((await sinCookie.json('POST', '/auth/login', { email: 'x@y.z', password: 'x' })).status).toBe(403);
  });

  it('una cookie alterada no sirve', async () => {
    const n = new Navegador(db);
    await n.entrar();
    const [datos, firma] = decodeURIComponent(n.cookies.get('nails_sesion')!).split('.');
    const falsa = Buffer.from(JSON.stringify({ u: 2, t: Math.floor(Date.now() / 1000) })).toString('base64url');
    n.cookies.set('nails_sesion', encodeURIComponent(`${falsa}.${firma}`));
    expect(datos).not.toBe(falsa);
    expect((await n.json('GET', '/admin/catalogo')).status).toBe(401);
  });

  it('después de 5 intentos fallidos hay que esperar', async () => {
    const n = new Navegador(db);
    n.csrf = (await n.json('GET', '/auth/sesion')).datos['csrfToken'];
    for (let i = 0; i < 5; i++) {
      expect((await n.json('POST', '/auth/login', { email: 'ivonne@example.com', password: 'mala' })).status).toBe(401);
    }
    const r = await n.json('POST', '/auth/login', { email: 'ivonne@example.com', password: 'una-clave-segura' });
    expect(r.status).toBe(429);
  });
});

describe('catálogo en el panel', () => {
  async function foto(ancho: number, alto: number): Promise<Blob> {
    const datos = await sharp({ create: { width: ancho, height: alto, channels: 3, background: '#c08' } }).jpeg().toBuffer();
    return new Blob([new Uint8Array(datos)], { type: 'image/jpeg' });
  }

  it('agrega un diseño con su foto, primero y con el siguiente código', async () => {
    const n = new Navegador(db);
    await n.entrar();
    const form = new FormData();
    form.set('titulo', 'Rosa con brillo');
    form.set('alt', 'Uñas rosas con brillo.');
    form.set('categoria', 'brillo');
    form.set('destacado', 'true');
    form.set('foto', await foto(1200, 1600), 'foto.jpg');
    const { status, datos } = await n.json('POST', '/admin/trabajos', form);

    expect(status).toBe(201);
    const t = datos['trabajo'];
    expect(t).toMatchObject({ codigo: 'NI-37', categoria: 'brillo', destacado: true, visible: true });
    expect(t.imagen).toMatchObject({ width: 1200, height: 1600, widths: [480, 960, 1200] });
    expect(t.imagen.base).toMatch(/^https:\/\/fotos\.test\/trabajos\/web\/ni-37-[a-f0-9]{4}$/);
    expect([...archivos.keys()].sort()).toHaveLength(4);
    const og = await sharp([...archivos].find(([k]) => k.includes('/og/'))![1]).metadata();
    expect(og).toMatchObject({ format: 'jpeg', width: 800, height: 1067 });

    const publico = await new Navegador(db).json('GET', '/catalogo');
    expect(publico.datos['trabajos'][0].id).toBe('NI-37');
    expect((await new Navegador(db).pedir('GET', '/disenos/ni-37')).status).toBe(200);
  });

  it('explica qué falta o qué está mal', async () => {
    const n = new Navegador(db);
    await n.entrar();
    const form = new FormData();
    form.set('titulo', '');
    form.set('categoria', 'nada');
    const r = await n.json('POST', '/admin/trabajos', form);
    expect(r.status).toBe(422);
    expect(r.datos['errores']).toEqual({
      titulo: 'Escribe un título.',
      alt: 'Describe la foto para quien no puede verla.',
      categoria: 'Esa categoría no existe.',
      foto: 'Elige una foto del diseño.',
    });

    const chica = new FormData();
    chica.set('titulo', 'x');
    chica.set('alt', 'y');
    chica.set('foto', await foto(300, 300), 'f.jpg');
    expect((await n.json('POST', '/admin/trabajos', chica)).datos['errores'].foto).toContain('muy pequeña');

    const texto = new FormData();
    texto.set('titulo', 'x');
    texto.set('alt', 'y');
    texto.set('foto', new Blob(['hola']), 'f.txt');
    expect((await n.json('POST', '/admin/trabajos', texto)).datos['errores'].foto).toBe('Ese archivo no es una foto JPG, PNG o WebP.');
  });

  it('edita, reordena y borra', async () => {
    const n = new Navegador(db);
    await n.entrar();
    const [t] = await db.query<{ id: number }>("select id from trabajos where codigo = 'NI-37'");
    const editado = await n.json('PATCH', `/admin/trabajos/${t!.id}`, { titulo: 'Rosa', visible: false, categoria: '' });
    expect(editado.datos['trabajo']).toMatchObject({ titulo: 'Rosa', visible: false, categoria: null, destacado: true });
    expect((await n.json('PATCH', `/admin/trabajos/${t!.id}`, { titulo: ' ' })).status).toBe(422);

    const ids = (await db.query<{ id: number }>('select id from trabajos order by orden, id')).map((f) => f.id);
    const orden = await n.json('PUT', '/admin/trabajos/orden', { ids: [ids[2], ids[0]] });
    expect(orden.datos['trabajos'].slice(0, 3).map((x: { id: number }) => x.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect((await n.json('PUT', '/admin/trabajos/orden', { ids: [999999] })).status).toBe(422);

    expect((await n.json('DELETE', `/admin/trabajos/${t!.id}`)).status).toBe(200);
    expect(archivos.size).toBe(0);
    expect((await n.json('DELETE', `/admin/trabajos/${t!.id}`)).status).toBe(404);
    // El código de un diseño borrado no se vuelve a usar.
    const form = new FormData();
    form.set('titulo', 'Otro');
    form.set('alt', 'Otro diseño.');
    form.set('foto', await foto(800, 800), 'f.jpg');
    expect((await n.json('POST', '/admin/trabajos', form)).datos['trabajo'].codigo).toBe('NI-38');
  });
});

describe('agenda en el panel', () => {
  it('muestra la semana con las citas, sus diseños y los bloqueos', async () => {
    const lunes = proximo(1);
    const n = new Navegador(db);
    await n.entrar();
    await new Navegador(db).json('POST', '/agenda/citas', {
      nombre: 'Ana',
      telefono: '3312345678',
      fecha: lunes,
      hora: '14:00',
      disenos: ['NI-25'],
    });
    const creada = await n.json('POST', '/admin/citas', { nombre: 'Bety', telefono: '+1 385 522 1123', fecha: lunes, hora: '15:30' });
    expect(creada.status).toBe(201);
    expect(creada.datos['cita']).toMatchObject({ estado: 'confirmada', telefono: '13855221123', hora: '15:30' });
    expect((await n.json('POST', '/admin/citas', { nombre: 'Caro', telefono: '3312345678', fecha: lunes, hora: '14:00' })).status).toBe(422);

    const bloqueo = await n.json('POST', '/admin/bloqueos', { fecha: lunes, hora: '', motivo: 'Curso' });
    expect(bloqueo.datos['bloqueo']).toMatchObject({ fecha: lunes, hora: null, motivo: 'Curso' });
    expect((await n.json('POST', '/admin/bloqueos', { fecha: lunes, hora: '' })).datos['errores']).toEqual({
      hora: 'Ese horario ya está bloqueado.',
    });

    const { datos } = await n.json('GET', `/admin/agenda?semana=${lunes}`);
    expect(datos['desde']).toBe(lunes);
    expect(datos['citas'].map((c: { nombre: string }) => c.nombre)).toEqual(['Ana', 'Bety']);
    expect(datos['citas'][0].disenos[0]).toMatchObject({ codigo: 'NI-25', imagen: { widths: expect.any(Array) } });
    expect(datos['pendientes']).toBe(1);
    expect(datos['bloqueos']).toHaveLength(1);

    const id = datos['citas'][0].id;
    // El detalle que abren las notificaciones: solo con sesión.
    const detalle = await n.json('GET', `/admin/citas/${id}`);
    expect(detalle.datos['cita']).toEqual(datos['citas'][0]);
    expect((await n.json('GET', '/admin/citas/999999')).status).toBe(404);
    expect((await new Navegador(db).json('GET', `/admin/citas/${id}`)).status).toBe(401);

    expect((await n.json('PATCH', `/admin/citas/${id}`, { estado: 'confirmada' })).datos['cita'].estado).toBe('confirmada');
    expect((await n.json('PATCH', `/admin/citas/${id}`, { estado: 'otra' })).status).toBe(422);
    expect((await n.json('DELETE', `/admin/bloqueos/${bloqueo.datos['bloqueo'].id}`)).status).toBe(200);
  });
});

describe('avisos', () => {
  it('guarda el dispositivo, cambia la anticipación y manda la prueba', async () => {
    const n = new Navegador(db);
    await n.entrar();
    const sub = { endpoint: 'https://push.test/abc', keys: { p256dh: 'clave', auth: 'secreto' }, dispositivo: 'iPhone · Safari (app)' };
    expect((await n.json('POST', '/admin/push/suscripciones', sub)).status).toBe(201);
    expect((await n.json('POST', '/admin/push/suscripciones', sub)).status).toBe(201);
    expect((await n.json('POST', '/admin/push/suscripciones', { endpoint: 'http://x' })).status).toBe(422);

    const { datos } = await n.json('GET', '/admin/push');
    expect(datos['dispositivos']).toHaveLength(1);
    expect(datos['recordatorioMinutos']).toBe(60);
    expect(JSON.stringify(datos)).not.toContain('secreto');

    expect((await n.json('PATCH', '/admin/push/ajustes', { recordatorioMinutos: 120 })).datos).toEqual({ recordatorioMinutos: 120 });
    expect((await n.json('PATCH', '/admin/push/ajustes', { recordatorioMinutos: 45 })).status).toBe(422);

    // 410: el dispositivo ya no existe y se borra.
    usarEnvio(async () => 410);
    expect((await n.json('POST', '/admin/push/prueba', {})).datos).toEqual({ enviadas: 0, fallidas: 1, borradas: 1 });
    expect((await n.json('GET', '/admin/push')).datos['dispositivos']).toHaveLength(0);
  });
});
