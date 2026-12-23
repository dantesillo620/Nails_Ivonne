import { db as dbPredeterminada, type Db } from './db';
import { ErrorHttp, json, Peticion } from './http';
import { exigirUsuario, revisarCsrf, type Usuario } from './sesion';
import * as publico from './rutas/publico';
import * as auth from './rutas/auth';
import * as catalogo from './rutas/admin-catalogo';
import * as agenda from './rutas/admin-agenda';
import * as push from './rutas/admin-push';

/**
 * La API completa en una sola función: recibe la petición (sin el prefijo /api) y la manda
 * a su ruta. Todo /admin/* pide sesión. Todo lo que cambia algo pide el token CSRF, salvo
 * pedir una cita (es público y sin sesión: ver publico.crearCita).
 */
interface Contexto {
  db: Db;
  p: Peticion;
  /** Parámetros de la ruta ya convertidos (ids numéricos, códigos). */
  params: string[];
  usuario: Usuario;
}

interface Ruta {
  metodo: string;
  patron: RegExp;
  admin: boolean;
  csrf: boolean;
  accion: (c: Contexto) => Promise<Response> | Response;
}

const rutas: Ruta[] = [];

function ruta(metodo: string, patron: string, accion: Ruta['accion'], opciones: { csrf?: boolean } = {}): void {
  rutas.push({
    metodo,
    patron: new RegExp(`^${patron}$`),
    admin: patron.startsWith('/admin'),
    csrf: opciones.csrf ?? metodo !== 'GET',
    accion,
  });
}

const ID = '(\\d{1,9})';
const n = (c: Contexto, i = 0) => Number(c.params[i]);

ruta('GET', '/', () => publico.estado());
ruta('GET', '/catalogo', (c) => publico.catalogo(c.db));
ruta('GET', '/catalogo/([A-Za-z]{2,4}-\\d{2,4})', (c) => publico.diseno(c.db, c.params[0]!));
// Páginas del sitio que arma la API (vercel.json las manda aquí).
ruta('GET', '/disenos/([A-Za-z0-9-]{1,20})', (c) => publico.paginaDiseno(c.db, c.p, c.params[0]!));
ruta('GET', '/sitemap\\.xml', (c) => publico.sitemap(c.db, c.p));
// Agenda pública.
ruta('GET', '/agenda/disponibilidad', (c) => publico.disponibilidad(c.db));
ruta('GET', '/agenda/cita\\.ics', (c) => publico.calendario(c.db, c.p));
ruta('POST', '/agenda/citas', (c) => publico.crearCita(c.db, c.p), { csrf: false });
ruta('POST', `/agenda/citas/${ID}/avisos`, (c) => publico.pedirAvisos(c.db, c.p, n(c)), { csrf: false });
// Sesión del panel.
ruta('GET', '/auth/sesion', (c) => auth.sesion(c.db, c.p));
ruta('POST', '/auth/login', (c) => auth.login(c.db, c.p));
ruta('POST', '/auth/logout', (c) => auth.logout(c.p));

// Panel.
ruta('GET', '/admin/catalogo', (c) => catalogo.catalogoPanel(c.db));
ruta('POST', '/admin/trabajos', (c) => catalogo.crearTrabajo(c.db, c.p));
ruta('PUT', '/admin/trabajos/orden', (c) => catalogo.ordenar(c.db, c.p));
ruta('PATCH', `/admin/trabajos/${ID}`, (c) => catalogo.editarTrabajo(c.db, c.p, n(c)));
ruta('DELETE', `/admin/trabajos/${ID}`, (c) => catalogo.borrarTrabajo(c.db, n(c)));
ruta('GET', '/admin/agenda', (c) => agenda.semana(c.db, c.p));
ruta('POST', '/admin/citas', (c) => agenda.crearCitaPanel(c.db, c.p));
ruta('GET', `/admin/citas/${ID}`, (c) => agenda.verCita(c.db, n(c)));
ruta('PATCH', `/admin/citas/${ID}`, (c) => agenda.cambiarCita(c.db, c.p, n(c)));
ruta('POST', `/admin/citas/${ID}/recordatorio`, (c) => agenda.anotarRecordatorio(c.db, n(c)));
ruta('POST', '/admin/bloqueos', (c) => agenda.bloquear(c.db, c.p));
ruta('DELETE', `/admin/bloqueos/${ID}`, (c) => agenda.desbloquear(c.db, n(c)));
ruta('GET', '/admin/push', (c) => push.avisos(c.db, c.usuario));
ruta('POST', '/admin/push/suscripciones', (c) => push.suscribir(c.db, c.p, c.usuario));
// POST y no DELETE: algunos servidores descartan el cuerpo de un DELETE.
ruta('POST', '/admin/push/suscripciones/quitar', (c) => push.quitar(c.db, c.p, c.usuario));
ruta('POST', '/admin/push/prueba', (c) => push.prueba(c.db, c.usuario));
ruta('PATCH', '/admin/push/ajustes', (c) => push.ajustes(c.db, c.p));

export async function atender(request: Request, db: Db = dbPredeterminada()): Promise<Response> {
  const p = new Peticion(request);
  let respuesta: Response;
  try {
    respuesta = await despachar(db, p);
  } catch (e) {
    if (e instanceof ErrorHttp) {
      respuesta = json({ message: e.message, ...e.extra }, e.status);
    } else {
      console.error(`${p.metodo} ${p.ruta}:`, e);
      respuesta = json({ message: 'Algo salió mal en el servidor. Intenta de nuevo en un momento.' }, 500);
    }
  }
  for (const cookie of p.cookiesNuevas) respuesta.headers.append('Set-Cookie', cookie);
  if (!respuesta.headers.has('Cache-Control')) respuesta.headers.set('Cache-Control', 'no-store');
  return respuesta;
}

async function despachar(db: Db, p: Peticion): Promise<Response> {
  const metodo = p.metodo === 'HEAD' ? 'GET' : p.metodo;
  let existe = false;
  for (const r of rutas) {
    const m = r.patron.exec(p.ruta);
    if (!m) continue;
    existe = true;
    if (r.metodo !== metodo) continue;

    if (r.csrf) revisarCsrf(p);
    const usuario = r.admin ? await exigirUsuario(db, p) : (null as unknown as Usuario);
    return r.accion({ db, p, params: m.slice(1), usuario });
  }
  if (existe) throw new ErrorHttp(405, 'Método no permitido.');
  throw new ErrorHttp(404, 'No existe esa dirección.');
}
