/**
 * Piezas comunes de la API: la petición, respuestas JSON y errores con un mensaje para
 * mostrarse tal cual (a la clienta o a Ivonne).
 */

export type Datos = Record<string, unknown>;

/** Error que llega al navegador como {message, ...extra} con su código HTTP. */
export class ErrorHttp extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Datos = {},
  ) {
    super(message);
  }
}

/** 422 con los errores por campo, como los muestra el panel y la agenda. */
export function errorDeDatos(errores: Record<string, string>, message = 'Revisa los datos marcados.'): ErrorHttp {
  return new ErrorHttp(422, message, { errores });
}

export function noEncontrado(): ErrorHttp {
  return new ErrorHttp(404, 'No se encontró. Recarga la página.');
}

export class Peticion {
  readonly url: URL;
  readonly metodo: string;
  /** Ruta sin el prefijo /api: '/catalogo', '/admin/citas/3'. */
  readonly ruta: string;
  /** Cabeceras Set-Cookie que llevará la respuesta. */
  readonly cookiesNuevas: string[] = [];
  private cuerpoLeido: Promise<Datos> | null = null;
  private formLeido: Promise<FormData> | null = null;

  constructor(readonly request: Request) {
    this.url = new URL(request.url);
    this.metodo = request.method.toUpperCase();
    // En Vercel, vercel.json manda /api/<ruta> a esta función como /api?ruta=<ruta>.
    const ruta = this.url.searchParams.get('ruta') ?? this.url.pathname.replace(/^\/api(?=\/|$)/, '');
    this.ruta = '/' + ruta.replace(/^\/+|\/+$/g, '');
  }

  query(nombre: string): string | null {
    return this.url.searchParams.get(nombre);
  }

  /** IP de quien hace la petición (Vercel la pone primero en x-forwarded-for). */
  get ip(): string {
    const reenviada = this.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    return reenviada || this.request.headers.get('x-real-ip') || 'local';
  }

  get https(): boolean {
    return this.url.protocol === 'https:' || this.request.headers.get('x-forwarded-proto') === 'https';
  }

  /** Dirección pública del sitio ('https://nails-ivonne.vercel.app'). */
  get origen(): string {
    const host = this.request.headers.get('x-forwarded-host') ?? this.request.headers.get('host');
    return host ? `${this.https ? 'https' : 'http'}://${host}` : this.url.origin;
  }

  cookie(nombre: string): string | null {
    for (const parte of (this.request.headers.get('cookie') ?? '').split(';')) {
      const [clave, ...valor] = parte.trim().split('=');
      if (clave === nombre) return decodeURIComponent(valor.join('='));
    }
    return null;
  }

  ponerCookie(nombre: string, valor: string, opciones: { maxAge: number; path?: string }): void {
    const partes = [
      `${nombre}=${encodeURIComponent(valor)}`,
      `Path=${opciones.path ?? '/'}`,
      `Max-Age=${opciones.maxAge}`,
      'HttpOnly',
      'SameSite=Lax',
    ];
    if (this.https) partes.push('Secure');
    this.cookiesNuevas.push(partes.join('; '));
  }

  /** Cuerpo JSON o de formulario como objeto. Un cuerpo vacío o roto se toma como {}. */
  cuerpo(): Promise<Datos> {
    this.cuerpoLeido ??= (async () => {
      const tipo = this.request.headers.get('content-type') ?? '';
      if (tipo.includes('multipart/form-data') || tipo.includes('application/x-www-form-urlencoded')) {
        const form = await this.form();
        const datos: Datos = {};
        form.forEach((valor, clave) => {
          datos[clave] = valor;
        });
        return datos;
      }
      try {
        const datos: unknown = await this.request.json();
        return datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as Datos) : {};
      } catch {
        return {};
      }
    })();
    return this.cuerpoLeido;
  }

  form(): Promise<FormData> {
    this.formLeido ??= this.request.formData();
    return this.formLeido;
  }
}

export function json(datos: unknown, status = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8', ...cabeceras },
  });
}

/** Texto recortado, o null si no venía o venía vacío. */
export function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== 'string' && typeof valor !== 'number') return null;
  const t = String(valor).trim();
  return t === '' ? null : t;
}

/** Como FILTER_VALIDATE_BOOLEAN de PHP: 'true', '1', 'on', 'yes' son verdadero. */
export function booleano(valor: unknown): boolean {
  if (typeof valor === 'boolean') return valor;
  return ['1', 'true', 'on', 'yes'].includes(String(valor).trim().toLowerCase());
}

export function esFecha(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(valor);
}

/** 'HH:MM' o 'HH:MM:SS' -> 'HH:MM', o null si no es una hora. */
export function hora(valor: unknown): string | null {
  const m = typeof valor === 'string' ? /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(valor) : null;
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]}:${m[2]}`;
}

/** Fecha y hora ISO 8601 de lo que devuelve la base (Date o texto). */
export function iso(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const d = valor instanceof Date ? valor : new Date(String(valor));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
