import { atender } from './_lib/app';

/**
 * Función de Vercel con toda la API. vercel.json manda aquí /api/<ruta> (como /api?ruta=<ruta>),
 * /sitemap.xml y las páginas de diseños sin prerenderizar.
 */
export const GET = atender;
export const HEAD = atender;
export const POST = atender;
export const PUT = atender;
export const PATCH = atender;
export const DELETE = atender;
