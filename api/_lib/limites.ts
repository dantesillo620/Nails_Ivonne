import { createHash } from 'node:crypto';
import type { Db } from './db';

/**
 * Contadores que vencen solos: intentos fallidos al entrar al panel y solicitudes de cita
 * por IP. Las claves llevan un hash, nunca la IP o el correo tal cual.
 */
export function claveLimite(tipo: string, valor: string): string {
  return `${tipo}_${createHash('sha1').update(valor).digest('hex')}`;
}

export async function cuenta(db: Db, clave: string): Promise<number> {
  const [fila] = await db.query<{ cuenta: number }>(
    'select cuenta from limites where clave = $1 and expira > now()',
    [clave],
  );
  return fila?.cuenta ?? 0;
}

/** Suma uno; el plazo empieza con el primer intento. */
export async function sumar(db: Db, clave: string, segundos: number): Promise<void> {
  await db.query(
    `insert into limites (clave, cuenta, expira) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (clave) do update set
       cuenta = case when limites.expira > now() then limites.cuenta + 1 else 1 end,
       expira = case when limites.expira > now() then limites.expira else excluded.expira end`,
    [clave, segundos],
  );
}

export async function borrar(db: Db, clave: string): Promise<void> {
  await db.query('delete from limites where clave = $1', [clave]);
}

export async function limpiarVencidos(db: Db): Promise<void> {
  await db.query('delete from limites where expira < now()');
}
