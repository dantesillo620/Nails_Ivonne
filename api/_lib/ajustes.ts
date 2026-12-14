import type { Db } from './db';

/** Ajustes guardados como JSON en la tabla `ajustes` ('agenda', 'avisos', 'catalogo'…). */
export async function leerAjuste<T extends object>(db: Db, clave: string, predeterminado: T): Promise<T> {
  const [fila] = await db.query<{ valor: unknown }>('select valor from ajustes where clave = $1', [clave]);
  const valor = typeof fila?.valor === 'string' ? JSON.parse(fila.valor) : fila?.valor;
  return valor && typeof valor === 'object' ? (valor as T) : predeterminado;
}

export async function guardarAjuste(db: Db, clave: string, valor: object): Promise<void> {
  await db.query(
    `insert into ajustes (clave, valor, modified) values ($1, $2::jsonb, now())
     on conflict (clave) do update set valor = excluded.valor, modified = now()`,
    [clave, JSON.stringify(valor)],
  );
}
