import { atender } from './_lib/app';

/**
 * Función de Vercel con toda la API. vercel.json manda aquí /api/<ruta> (como /api?ruta=<ruta>),
 * /sitemap.xml y las páginas de diseños sin prerenderizar.
 *
 * Vercel pasa un segundo argumento (el contexto de la invocación): por eso no se exporta
 * `atender` directamente, cuyo segundo parámetro es la base de datos.
 */
const manejar = (request: Request) => atender(request);

export const GET = manejar;
export const HEAD = manejar;
export const POST = manejar;
export const PUT = manejar;
export const PATCH = manejar;
export const DELETE = manejar;
