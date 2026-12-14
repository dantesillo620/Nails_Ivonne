import { Pool } from 'pg';
import { attachDatabasePool } from '@vercel/functions';

/**
 * Acceso a Postgres. En Vercel es Neon (DATABASE_URL); en las pruebas y con `npm run api`
 * es PGlite, un Postgres que corre dentro de Node (ver dev.ts).
 *
 * Las fechas y horas se piden como texto en el SQL (to_char) para no depender de la
 * zona horaria del servidor: '2026-12-14' y '16:00'.
 */
export interface Db {
  query<T = Fila>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  /** Todo lo que haga `fn` con el `Db` que recibe se guarda junto o no se guarda nada. */
  transaction<R>(fn: (db: Db) => Promise<R>): Promise<R>;
}

export type Fila = Record<string, unknown>;

let actual: Db | null = null;

export function db(): Db {
  actual ??= desdePool();
  return actual;
}

/** Para pruebas y para el servidor local. */
export function usarDb(nueva: Db | null): void {
  actual = nueva;
}

function desdePool(): Db {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('Falta DATABASE_URL.');
  // 'require' ya verifica el certificado en pg; se escribe explícito para que no avise en cada arranque.
  const conexion = url.replace(/([?&]sslmode=)require\b/, '$1verify-full');
  const pool = new Pool({ connectionString: conexion, max: 5, idleTimeoutMillis: 5_000 });
  // Cierra las conexiones ociosas antes de que la función se suspenda.
  attachDatabasePool(pool);

  return {
    async query<T>(sql: string, params: readonly unknown[] = []) {
      return (await pool.query(sql, params as unknown[])).rows as T[];
    },
    async transaction<R>(fn: (db: Db) => Promise<R>) {
      const cliente = await pool.connect();
      const tx: Db = {
        async query<T>(sql: string, params: readonly unknown[] = []) {
          return (await cliente.query(sql, params as unknown[])).rows as T[];
        },
        transaction: (f) => f(tx),
      };
      try {
        await cliente.query('begin');
        const r = await fn(tx);
        await cliente.query('commit');
        return r;
      } catch (e) {
        await cliente.query('rollback').catch(() => undefined);
        throw e;
      } finally {
        cliente.release();
      }
    },
  };
}

/** El error es de un índice único (p. ej. dos citas en el mismo horario). */
export function esDuplicado(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505';
}
