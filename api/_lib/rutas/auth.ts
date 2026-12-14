import type { Db } from '../db';
import { HASH_FALSO, verificar } from '../clave';
import { ErrorHttp, json, type Peticion } from '../http';
import { borrar, claveLimite, cuenta, sumar } from '../limites';
import { abrirSesion, cerrarSesion, tokenCsrf, usuarioActual } from '../sesion';

/** Intentos fallidos permitidos por IP y por correo antes de esperar 15 minutos. */
export const MAX_INTENTOS = 5;

/**
 * GET /auth/sesion: además de decir si hay sesión, entrega el token CSRF que el panel debe
 * mandar en la cabecera X-CSRF-Token de cada POST, PATCH o DELETE.
 */
export async function sesion(db: Db, p: Peticion): Promise<Response> {
  return json({ usuario: await usuarioActual(db, p), csrfToken: tokenCsrf(p) }, 200, { 'Cache-Control': 'no-store' });
}

/** POST /auth/login con {email, password}. */
export async function login(db: Db, p: Peticion): Promise<Response> {
  const d = await p.cuerpo();
  const email = String(d['email'] ?? '').trim().toLowerCase();
  const password = String(d['password'] ?? '');
  if (email === '' || password === '') throw new ErrorHttp(400, 'Escribe tu correo y tu contraseña.');

  const claves = [claveLimite('ip', p.ip), claveLimite('email', email)];
  for (const clave of claves) {
    if ((await cuenta(db, clave)) >= MAX_INTENTOS) {
      throw new ErrorHttp(429, 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.');
    }
  }

  const [usuario] = await db.query<{ id: number; nombre: string; email: string; password: string }>(
    'select id, nombre, email, password from usuarios where email = $1',
    [email],
  );
  // Se verifica aunque el correo no exista, para no revelar qué correos tienen cuenta.
  const correcta = await verificar(password, usuario?.password ?? HASH_FALSO);
  if (!usuario || !correcta) {
    for (const clave of claves) await sumar(db, clave, 15 * 60);
    throw new ErrorHttp(401, 'El correo o la contraseña no coinciden.');
  }

  for (const clave of claves) await borrar(db, clave);
  abrirSesion(p, usuario.id);
  return json({
    usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email },
    csrfToken: tokenCsrf(p),
  });
}

/** POST /auth/logout */
export function logout(p: Peticion): Response {
  cerrarSesion(p);
  return json({ usuario: null });
}
