import type { Db } from './db';
import { anchos, type FilaTrabajo } from './catalogo';
import type { Referencia } from './fotos';
import { esFecha, hora, iso, texto } from './http';

export const ESTADOS = ['pendiente', 'confirmada', 'cancelada'] as const;
export type Estado = (typeof ESTADOS)[number];

export interface FilaCita {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  estado: Estado;
  nota: string | null;
  probador: Probador | null;
  referencias: Referencia[] | null;
  created: unknown;
}

/** Diseño del probador: solo textos cortos (forma, colores, estilo…); el sitio lo interpreta. */
export type Probador = Record<string, string>;

const CAMPOS_PROBADOR = [
  'forma',
  'largo',
  'color',
  'color2',
  'acabado',
  'estilo',
  'acento',
  'estiloAcento',
  'pedreria',
  'dondePedreria',
  'arreglo',
] as const;

/**
 * Lo que manda el probador, limpio: solo los campos conocidos, con valores como
 * 'almendra' o '#e3b9ab'. Cualquier otra cosa se ignora; sin forma no hay diseño.
 */
export function validarProbador(v: unknown): Probador | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const datos = v as Record<string, unknown>;
  const limpio: Probador = {};
  for (const campo of CAMPOS_PROBADOR) {
    const valor = datos[campo];
    if (typeof valor === 'string' && /^[#a-z0-9]{1,16}$/i.test(valor)) limpio[campo] = valor;
  }
  return limpio['forma'] ? limpio : null;
}

export const SELECT_CITAS = `
  select c.id, c.nombre, c.telefono, to_char(c.fecha, 'YYYY-MM-DD') as fecha,
         to_char(c.hora, 'HH24:MI') as hora, c.estado, c.nota, c.probador, c.referencias, c.created
  from citas c`;

/**
 * Un WhatsApp de 10 dígitos se toma como de México (+52); con '+' se respeta el país.
 * Se guardan solo los dígitos.
 */
export function normalizarTelefono(telefono: string): string {
  const digitos = telefono.replace(/\D/g, '');
  if (telefono.trimStart().startsWith('+')) return digitos;
  return digitos.length === 10 ? `52${digitos}` : digitos;
}

export interface DatosCita {
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  nota: string | null;
}

/** Revisa los datos de una cita; los mensajes son para quien la escribe. */
export function validarCita(d: Record<string, unknown>): {
  datos: DatosCita;
  errores: Record<string, string>;
} {
  const errores: Record<string, string> = {};
  const nombre = texto(d['nombre']) ?? '';
  const telefono = normalizarTelefono(String(d['telefono'] ?? ''));
  const fecha = String(d['fecha'] ?? '');
  const h = hora(d['hora']);
  const nota = texto(d['nota']);

  if (nombre === '') errores['nombre'] = 'Escribe tu nombre.';
  else if (nombre.length > 80) errores['nombre'] = 'Usa como máximo 80 caracteres.';
  if (telefono === '') errores['telefono'] = 'Escribe tu WhatsApp.';
  else if (telefono.length < 10 || telefono.length > 15) {
    errores['telefono'] = 'Revisa el número: escribe los 10 dígitos con lada.';
  }
  if (!esFecha(fecha)) errores['fecha'] = 'Elige un día.';
  if (h === null) errores['hora'] = 'Elige una hora.';
  if (nota !== null && nota.length > 500) errores['nota'] = 'Usa como máximo 500 caracteres.';

  return { datos: { nombre, telefono, fecha, hora: h ?? '', nota }, errores };
}

export function citaPublica(c: Pick<FilaCita, 'id' | 'fecha' | 'hora' | 'estado'>) {
  return { id: c.id, fecha: c.fecha, hora: c.hora, estado: c.estado };
}

type DisenoCita = Pick<
  FilaTrabajo,
  'id' | 'codigo' | 'titulo' | 'imagen_base' | 'imagen_ancho' | 'imagen_alto' | 'imagen_anchos'
> & {
  cita_id: number;
};

/** Diseños de cada cita, en el orden del catálogo. */
export async function disenosDe(db: Db, ids: number[]): Promise<Map<number, DisenoCita[]>> {
  const mapa = new Map<number, DisenoCita[]>();
  if (ids.length === 0) return mapa;
  const filas = await db.query<DisenoCita>(
    `select ct.cita_id, t.id, t.codigo, t.titulo, t.imagen_base, t.imagen_ancho, t.imagen_alto, t.imagen_anchos
     from citas_trabajos ct join trabajos t on t.id = ct.trabajo_id
     where ct.cita_id = any($1::int[]) order by t.orden asc, t.id asc`,
    [ids],
  );
  for (const f of filas) mapa.set(f.cita_id, [...(mapa.get(f.cita_id) ?? []), f]);
  return mapa;
}

export function citaPanel(c: FilaCita, disenos: DisenoCita[] = []) {
  return {
    ...citaPublica(c),
    nombre: c.nombre,
    telefono: c.telefono,
    nota: c.nota,
    probador: c.probador ?? null,
    referencias: c.referencias ?? [],
    disenos: disenos.map((t) => ({
      id: t.id,
      codigo: t.codigo,
      titulo: t.titulo,
      imagen: {
        base: t.imagen_base,
        width: t.imagen_ancho,
        height: t.imagen_alto,
        widths: anchos(t),
      },
    })),
    creada: iso(c.created),
  };
}

export async function citaPanelPorId(db: Db, id: number) {
  const [c] = await db.query<FilaCita>(`${SELECT_CITAS} where c.id = $1`, [id]);
  if (!c) return null;
  return citaPanel(c, (await disenosDe(db, [id])).get(id));
}
