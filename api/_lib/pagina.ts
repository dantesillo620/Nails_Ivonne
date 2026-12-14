import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Toma el index.csr.html del sitio Angular y le pone las meta tags de una página,
 * las mismas que genera SeoService en el sitio: título, descripción, canonical,
 * Open Graph y Twitter Card. Así WhatsApp y Google ven la página completa aunque
 * no se haya prerenderizado (los rastreadores de WhatsApp no ejecutan JavaScript).
 */
export interface Metas {
  titulo: string;
  descripcion: string;
  /** URLs absolutas. */
  url: string;
  sitio: string;
  imagen?: string;
  imagenAncho?: number;
  imagenAlto?: number;
  imagenAlt?: string;
  noindex?: boolean;
}

function e(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

export function conMetas(shell: string, m: Metas): string {
  const nombres: Record<string, string> = {
    description: m.descripcion,
    robots: m.noindex ? 'noindex, follow' : 'index, follow',
    'twitter:card': 'summary_large_image',
    'twitter:title': m.titulo,
    'twitter:description': m.descripcion,
  };
  const props: Record<string, string> = {
    'og:site_name': m.sitio,
    'og:locale': 'es_MX',
    'og:type': 'website',
    'og:title': m.titulo,
    'og:description': m.descripcion,
    'og:url': m.url,
  };
  if (m.imagen) {
    props['og:image'] = m.imagen;
    props['og:image:width'] = String(m.imagenAncho ?? '');
    props['og:image:height'] = String(m.imagenAlto ?? '');
    props['og:image:alt'] = m.imagenAlt ?? '';
    nombres['twitter:image'] = m.imagen;
  }

  const tags = [
    ...Object.entries(nombres).map(([n, v]) => `<meta name="${n}" content="${e(v)}">`),
    ...Object.entries(props)
      .filter(([, v]) => v !== '')
      .map(([p, v]) => `<meta property="${p}" content="${e(v)}">`),
    `<link rel="canonical" href="${e(m.url)}">`,
  ];

  // Se quitan las que trae el index.html para no duplicarlas.
  return shell
    .replace(/\s*<meta\s+(?:name|property)="(?:description|robots|og:[^"]*|twitter:[^"]*)"[^>]*>/gi, '')
    .replace(/\s*<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${e(m.titulo)}</title>`)
    .replace(/<\/head>/i, `  ${tags.join('\n  ')}\n</head>`);
}

let shell: string | null = null;

/**
 * index.csr.html del build. En Vercel va dentro de la función (includeFiles en vercel.json);
 * si no está, se pide al propio sitio.
 */
export async function leerShell(origen: string): Promise<string> {
  if (shell) return shell;
  for (const ruta of [join(process.cwd(), 'dist/nails-ivonne/browser/index.csr.html')]) {
    try {
      shell = await readFile(ruta, 'utf8');
      return shell;
    } catch {
      /* se intenta lo siguiente */
    }
  }
  const r = await fetch(`${origen}/index.csr.html`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`No se encontró el sitio compilado (HTTP ${r.status}).`);
  shell = await r.text();
  return shell;
}

/** Para pruebas. */
export function usarShell(html: string | null): void {
  shell = html;
}
