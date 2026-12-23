import { atender } from '../app';
import type { Db } from '../db';
import { dbLocal } from '../pglite';
import { guardarUsuario, sembrar } from '../sembrar';

export const RAIZ = process.cwd();

/** Base nueva en memoria con el catálogo, el horario y la cuenta de Ivonne. */
export async function baseDePrueba(): Promise<Db & { cerrar(): Promise<void> }> {
  const db = await dbLocal();
  await sembrar(db, RAIZ);
  await guardarUsuario(db, 'ivonne@example.com', 'Ivonne', 'una-clave-segura');
  return db;
}

/** Navegador de prueba: guarda las cookies y manda el token CSRF como el panel. */
export class Navegador {
  cookies = new Map<string, string>();
  csrf: string | null = null;
  ip = '203.0.113.7';

  constructor(private db: Db) {}

  async pedir(metodo: string, ruta: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}): Promise<Response> {
    const h = new Headers({ 'x-forwarded-for': this.ip, ...cabeceras });
    if (this.cookies.size > 0) h.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    if (metodo !== 'GET' && this.csrf && !h.has('x-csrf-token')) h.set('x-csrf-token', this.csrf);
    let body: BodyInit | undefined;
    if (cuerpo instanceof FormData) body = cuerpo;
    else if (cuerpo !== undefined) {
      body = JSON.stringify(cuerpo);
      h.set('content-type', 'application/json');
    }
    const r = await atender(new Request(`https://nails.test/api${ruta}`, { method: metodo, headers: h, body }), this.db);
    for (const c of r.headers.getSetCookie()) {
      const [par] = c.split(';');
      const [k, ...v] = par!.split('=');
      const valor = decodeURIComponent(v.join('='));
      if (/Max-Age=0/.test(c)) this.cookies.delete(k!);
      else this.cookies.set(k!, encodeURIComponent(valor));
    }
    return r;
  }

  async json<T = Record<string, any>>(metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; datos: T }> {
    const r = await this.pedir(metodo, ruta, cuerpo);
    return { status: r.status, datos: (await r.json()) as T };
  }

  /** Abre la sesión del panel. */
  async entrar(email = 'ivonne@example.com', password = 'una-clave-segura'): Promise<void> {
    this.csrf = (await this.json('GET', '/auth/sesion')).datos['csrfToken'];
    const r = await this.json('POST', '/auth/login', { email, password });
    if (r.status !== 200) throw new Error(`No se pudo entrar: ${JSON.stringify(r.datos)}`);
    this.csrf = r.datos['csrfToken'];
  }
}

/** Hoy en Guadalajara (AAAA-MM-DD). */
export function hoyGdl(ahora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(ahora);
}

/** Fecha (AAAA-MM-DD) del próximo día de la semana pedido (0 domingo … 6 sábado), después de hoy. */
export function proximo(dia: number, desde = new Date()): string {
  const d = new Date(`${hoyGdl(desde)}T00:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() !== dia);
  return d.toISOString().slice(0, 10);
}
