import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (clave: string, sal: Buffer, largo: number, opciones: object) => Promise<Buffer>;

const N = 16384;
const R = 8;
const P = 1;
const LARGO = 64;

/** Hash de una contraseña: 'scrypt$N$r$p$sal$hash' (base64url). */
export async function cifrar(password: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scryptAsync(password, sal, LARGO, { N, r: R, p: P });
  return ['scrypt', N, R, P, sal.toString('base64url'), hash.toString('base64url')].join('$');
}

export async function verificar(password: string, guardado: string): Promise<boolean> {
  const [tipo, n, r, p, sal, hash] = guardado.split('$');
  if (tipo !== 'scrypt' || !sal || !hash) return false;
  const esperado = Buffer.from(hash, 'base64url');
  const calculado = await scryptAsync(password, Buffer.from(sal, 'base64url'), esperado.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
}

/** Hash de una contraseña al azar que nadie conoce (para no revelar qué correos tienen cuenta). */
export const HASH_FALSO = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$' + 'A'.repeat(86);
