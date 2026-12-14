import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { atender } from './app';
import { usarDb } from './db';
import { usarAlmacen, type Almacen } from './fotos';
import { dbLocal } from './pglite';
import { guardarUsuario, sembrar } from './sembrar';

/**
 * API local para `npm start` (el proxy de Angular manda /api aquí, en el puerto 8765).
 *
 * Usa una base Postgres local (PGlite en .dev/db), nunca la de producción, y guarda las fotos
 * del panel en .dev/fotos. La primera vez carga el catálogo y crea la cuenta
 * demo@nailsivonne.mx con la contraseña "demo-ivonne-123".
 */
const PUERTO = Number(process.env['PUERTO_API'] ?? 8765);
const RAIZ = process.cwd();
const FOTOS = join(RAIZ, '.dev/fotos');

const almacenLocal: Almacen = {
  async guardar(ruta, datos) {
    const archivo = join(FOTOS, normalize(ruta));
    await mkdir(dirname(archivo), { recursive: true });
    await writeFile(archivo, datos);
    return `/api/_fotos/${ruta}`;
  },
  async borrar(urls) {
    for (const url of urls) await rm(join(FOTOS, normalize(url.replace(/^\/api\/_fotos\//, ''))), { force: true });
  },
  esPropia: (url) => url.startsWith('/api/_fotos/trabajos/web/'),
};

async function main() {
  await mkdir(join(RAIZ, '.dev'), { recursive: true });
  const db = await dbLocal(join(RAIZ, '.dev/db'));
  usarDb(db);
  usarAlmacen(almacenLocal);
  const sembrados = await sembrar(db, RAIZ);
  if (sembrados.trabajos > 0) {
    await guardarUsuario(db, 'demo@nailsivonne.mx', 'Ivonne (demo)', 'demo-ivonne-123');
    console.log(`Base local nueva: ${sembrados.trabajos} diseños y la cuenta demo@nailsivonne.mx / demo-ivonne-123`);
  }

  createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    // El proxy de Angular quita el /api; las fotos locales se sirven aquí.
    const ruta = url.pathname.replace(/^\/api(?=\/|$)/, '');
    if (ruta.startsWith('/_fotos/')) {
      try {
        const datos = await readFile(join(FOTOS, normalize(ruta.slice('/_fotos/'.length))));
        res.writeHead(200, { 'Content-Type': ruta.endsWith('.webp') ? 'image/webp' : 'image/jpeg' });
        res.end(datos);
      } catch {
        res.writeHead(404).end();
      }
      return;
    }

    const cuerpo: Buffer[] = [];
    for await (const parte of req) cuerpo.push(parte as Buffer);
    const cabeceras = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabeceras.set(k, v);
    const r = await atender(
      new Request(`http://${req.headers.host}${ruta || '/'}${url.search}`, {
        method: req.method,
        headers: cabeceras,
        body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(cuerpo),
      }),
    );
    const salida: Record<string, string | string[]> = {};
    r.headers.forEach((v, k) => {
      if (k !== 'set-cookie') salida[k] = v;
    });
    const cookies = r.headers.getSetCookie();
    if (cookies.length > 0) salida['set-cookie'] = cookies;
    res.writeHead(r.status, salida);
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(PUERTO, '127.0.0.1', () => console.log(`API local en http://127.0.0.1:${PUERTO}`));
}

void main();
