import { sumarDias, type Agenda } from './agenda';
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

/**
 * Turno para cambiar la agenda, dentro de una transacción: quien llega después espera a que
 * termine quien va primero. Así, lo que se revisa (que nadie se encime) sigue siendo cierto al guardar.
 */
export async function esperarTurno(tx: Db): Promise<void> {
  await tx.query(`select pg_advisory_xact_lock(hashtext('agenda'))`);
}

/** La cita activa más cercana que se encima con ese horario, o null. `excepto`: la que se está cambiando. */
export async function citaEncimada(
  db: Db,
  fecha: string,
  hora: string,
  duracion: number,
  excepto: number | null = null,
): Promise<{ nombre: string; hora: string } | null> {
  const [c] = await db.query<{ nombre: string; hora: string }>(
    `select nombre, to_char(hora, 'HH24:MI') as hora from citas
     where estado <> 'cancelada' and fecha = $1 and id is distinct from $4::int
       and abs(extract(epoch from (hora - $2::time))) < $3::int * 60
     order by abs(extract(epoch from (hora - $2::time))) limit 1`,
    [fecha, hora, duracion, excepto],
  );
  return c ?? null;
}

/** Citas activas que esa persona tiene por venir. Se compara por los últimos 10 dígitos (52…, 521…). */
export async function citasPorVenir(db: Db, telefono: string, hoy: string, hora: string): Promise<number> {
  const [f] = await db.query<{ n: number }>(
    `select count(*)::int as n from citas
     where estado <> 'cancelada' and right(telefono, 10) = right($1::text, 10)
       and (fecha > $2::date or (fecha = $2::date and hora >= $3::time))`,
    [telefono, hoy, hora],
  );
  return f?.n ?? 0;
}

/** Cita confirmada a la que toca recordarle a la clienta. */
export interface CitaPorRecordar {
  id: number;
  nombre: string;
  telefono: string;
  fecha: string;
  hora: string;
  /** Cuándo le escribió Ivonne, o null si falta. */
  avisada: string | null;
  /** Pidió avisos en su teléfono: el recordatorio le llega solo. */
  automatico: boolean;
}

/**
 * Las citas confirmadas de mañana, para recordárselas a las clientas. Si mañana no se atiende
 * (domingo o día bloqueado), también las del siguiente día de trabajo: el sábado salen las del lunes.
 */
export async function citasPorRecordar(db: Db, agenda: Agenda): Promise<CitaPorRecordar[]> {
  const manana = sumarDias(agenda.hoy(), 1);
  const limite = sumarDias(agenda.hoy(), 7);
  const bloqueados = new Set(
    (
      await db.query<{ fecha: string }>(
        `select to_char(fecha, 'YYYY-MM-DD') as fecha from bloqueos where hora is null and fecha between $1 and $2`,
        [manana, limite],
      )
    ).map((b) => b.fecha),
  );
  let hasta = manana;
  while (hasta < limite && (agenda.horasDe(hasta).length === 0 || bloqueados.has(hasta))) hasta = sumarDias(hasta, 1);

  const filas = await db.query<Omit<CitaPorRecordar, 'avisada'> & { avisada: unknown }>(
    `select id, nombre, telefono, to_char(fecha, 'YYYY-MM-DD') as fecha, to_char(hora, 'HH24:MI') as hora,
            clienta_avisada as avisada,
            exists (select 1 from avisos_clientas a where a.cita_id = citas.id) as automatico
     from citas where estado = 'confirmada' and fecha between $1 and $2 order by citas.fecha, citas.hora, id`,
    [manana, hasta],
  );
  return filas.map((f) => ({ ...f, avisada: iso(f.avisada) }));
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
