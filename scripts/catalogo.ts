// Guarda el catálogo en src/app/data/catalogo.json antes de `npm run build` (script "prebuild").
//
// Esa copia es lo que se prerenderiza (HTML con SEO y vista previa para WhatsApp) y lo primero
// que ve la clienta; después el navegador pide el catálogo fresco a /api.
//
// - En Vercel (hay DATABASE_URL) se lee directo de la base. Si falla, el build falla: así no sale
//   una versión con un catálogo viejo sin darse cuenta.
// - En tu computadora se pide a la API local (`npm run api`, o API_URL). Si no responde se
//   conserva la copia guardada.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { catalogoPublico } from '../api/_lib/catalogo';
import { db } from '../api/_lib/db';

const ARCHIVO = 'src/app/data/catalogo.json';
const api = (process.env['API_URL'] ?? 'http://127.0.0.1:8765').replace(/\/$/, '');
const desdeBase = !!process.env['DATABASE_URL'];
const estricto = desdeBase || process.env['CATALOGO_ESTRICTO'] === '1';
const origen = desdeBase ? 'la base de datos' : api;

interface Catalogo {
  categorias: unknown[];
  trabajos: { id: unknown; titulo: unknown; imagen?: { base?: unknown } }[];
}

function validar(datos: Catalogo): Catalogo {
  if (!Array.isArray(datos?.categorias) || !Array.isArray(datos?.trabajos)) {
    throw new Error('la respuesta no trae categorias y trabajos');
  }
  if (datos.trabajos.length === 0) throw new Error('el catálogo viene vacío');
  for (const t of datos.trabajos) {
    if (typeof t.id !== 'string' || typeof t.titulo !== 'string' || !t.imagen?.base) {
      throw new Error(`diseño incompleto: ${JSON.stringify(t).slice(0, 80)}`);
    }
  }
  return { categorias: datos.categorias, trabajos: datos.trabajos };
}

async function descargar(): Promise<Catalogo> {
  if (desdeBase) return (await catalogoPublico(db())) as Catalogo;
  const res = await fetch(`${api}/catalogo`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Catalogo;
}

async function main() {
try {
  const catalogo = validar(await descargar());
  const json = JSON.stringify(catalogo, null, 2) + '\n';
  const cambio = !existsSync(ARCHIVO) || readFileSync(ARCHIVO, 'utf8') !== json;
  writeFileSync(ARCHIVO, json);
  console.log(`catalogo.json: ${catalogo.trabajos.length} diseños desde ${origen}${cambio ? ' (actualizado)' : ' (sin cambios)'}`);
  process.exit(0);
} catch (error) {
  const motivo = error instanceof Error ? error.message : String(error);
  if (estricto || !existsSync(ARCHIVO)) {
    console.error(`No se pudo leer el catálogo de ${origen}: ${motivo}`);
    process.exit(1);
  }
  console.warn(`⚠ No se pudo leer el catálogo de ${origen} (${motivo}). Se usa la copia guardada.`);
}
}

void main();
