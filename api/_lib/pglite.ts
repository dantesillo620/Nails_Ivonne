import { PGlite, type Transaction } from '@electric-sql/pglite';
import type { Db } from './db';
import { migrar } from './sembrar';

/**
 * Postgres dentro de Node, sin instalar nada: lo usan las pruebas (en memoria) y
 * `npm run api` (en la carpeta .dev/db). Nunca se usa en Vercel.
 */
export async function dbLocal(carpeta?: string): Promise<Db & { cerrar(): Promise<void> }> {
  const pg = new PGlite(carpeta);
  const envolver = (c: PGlite | Transaction): Db => ({
    async query<T>(sql: string, params: readonly unknown[] = []) {
      return (await c.query<T>(sql, params as unknown[])).rows;
    },
    transaction<R>(fn: (db: Db) => Promise<R>): Promise<R> {
      if (c instanceof PGlite) return c.transaction((tx) => fn(envolver(tx)));
      return fn(envolver(c));
    },
  });
  const db = envolver(pg);
  await migrar(db);
  return { ...db, cerrar: () => pg.close() };
}
