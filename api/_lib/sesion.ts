import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Db } from './db';
import { ErrorHttp, type Peticion } from './http';

/**
 * Sesión del panel en una cookie firmada (HMAC con SESSION_SECRET). Solo guarda el id del
 * usuario: en cada petición se vuelve a leer de la base, así una cuenta borrada pierde el
 * acceso al momento. Dura 30 días sin actividad: la cookie se renueva una vez al día.
 *
 * Contra CSRF: la cookie `nails_csrf` (que el panel no puede leer) tiene que coincidir con
 * la cabecera X-CSRF-Token, y el panel recibe el valor en GET /auth/sesion.
 */
export const COOKIE_SESION = 'nails_sesion';
export const COOKIE_CSRF = 'nails_csrf';
const DURACION = 60 * 60 * 24 * 30;
const RENOVAR_CADA = 60 * 60 * 24;

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
}

function secreto(): string {
  const s = process.env['SESSION_SECRET'];
  if (s && s.length >= 32) return s;
  if (process.env['VERCEL_ENV'] === 'production' || process.env['VERCEL_ENV'] === 'preview') {
    throw new Error('Falta SESSION_SECRET (al menos 32 caracteres).');
  }
  return 'solo-para-desarrollo-local-no-usar-en-produccion';
}

function firmar(datos: string): string {
  return createHmac('sha256', secreto()).update(datos).digest('base64url');
}

function iguales(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Firma que recibe la clienta al apartar: con ella puede pedir los avisos de esa cita y de
 * ninguna otra (los números de cita son consecutivos y se adivinan).
 */
export function firmaCita(id: number): string {
  return firmar(`avisos-cita:${id}`);
}

export function firmaCitaValida(id: number, firma: string): boolean {
  return iguales(firma, firmaCita(id));
}

interface Contenido {
  /** Id del usuario. */
  u: number;
  /** Cuándo se emitió (segundos). */
  t: number;
}

function leerCookie(p: Peticion): Contenido | null {
  const valor = p.cookie(COOKIE_SESION);
  const [datos, firma] = valor?.split('.') ?? [];
  if (!datos || !firma || !iguales(firma, firmar(datos))) return null;
  try {
    const c = JSON.parse(Buffer.from(datos, 'base64url').toString()) as Contenido;
    const ahora = Math.floor(Date.now() / 1000);
    return Number.isInteger(c.u) && c.t + DURACION > ahora ? c : null;
  } catch {
    return null;
  }
}

export function abrirSesion(p: Peticion, usuarioId: number): void {
  const datos = Buffer.from(JSON.stringify({ u: usuarioId, t: Math.floor(Date.now() / 1000) })).toString('base64url');
  p.ponerCookie(COOKIE_SESION, `${datos}.${firmar(datos)}`, { maxAge: DURACION });
}

export function cerrarSesion(p: Peticion): void {
  p.ponerCookie(COOKIE_SESION, '', { maxAge: 0 });
}

/** El usuario con sesión abierta, o null. */
export async function usuarioActual(db: Db, p: Peticion): Promise<Usuario | null> {
  const c = leerCookie(p);
  if (!c) return null;
  const [usuario] = await db.query<Usuario>('select id, nombre, email from usuarios where id = $1', [c.u]);
  if (!usuario) return null;
  if (Math.floor(Date.now() / 1000) - c.t > RENOVAR_CADA) abrirSesion(p, usuario.id);
  return usuario;
}

export async function exigirUsuario(db: Db, p: Peticion): Promise<Usuario> {
  const usuario = await usuarioActual(db, p);
  if (!usuario) throw new ErrorHttp(401, 'Tu sesión se cerró. Vuelve a entrar.');
  return usuario;
}

/** Token CSRF de este navegador; lo crea si no hay. */
export function tokenCsrf(p: Peticion): string {
  const actual = p.cookie(COOKIE_CSRF);
  if (actual && /^[a-f0-9]{64}$/.test(actual)) return actual;
  const nuevo = randomBytes(32).toString('hex');
  p.ponerCookie(COOKIE_CSRF, nuevo, { maxAge: DURACION, path: '/api' });
  return nuevo;
}

export function revisarCsrf(p: Peticion): void {
  const cookie = p.cookie(COOKIE_CSRF);
  const cabecera = p.request.headers.get('x-csrf-token');
  if (!cookie || !cabecera || !iguales(cookie, cabecera)) {
    throw new ErrorHttp(403, 'La sesión expiró. Recarga la página e intenta de nuevo.');
  }
}
