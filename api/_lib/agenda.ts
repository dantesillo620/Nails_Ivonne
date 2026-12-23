import type { Db } from './db';
import { leerAjuste } from './ajustes';

/**
 * Reglas de la agenda con la hora del estudio (ajuste 'agenda'), las mismas que
 * generarSemanas() en src/app/core/agenda.ts:
 *
 * - Solo se ofrecen las horas del horario de cada día de la semana.
 * - Hoy, solo las horas que faltan con la anticipación mínima.
 * - Hasta `semanas` semanas después de la actual.
 *
 * Que el horario esté libre (citas y bloqueos) lo revisa quien usa esta clase.
 */
export interface ConfigAgenda {
  zonaHoraria: string;
  /** Horas de inicio por día de la semana ('0' domingo … '6' sábado). */
  horas: Record<string, string[]>;
  semanas: number;
  anticipacionMinutos: number;
  /** Lo que dura una cita: dos que empiezan con menos diferencia se enciman. */
  duracionMinutos: number;
}

/** Ajustes si no hay nada guardado (los mismos de SITE.agenda en el sitio). */
export const AGENDA_PREDETERMINADA: ConfigAgenda = {
  zonaHoraria: 'America/Mexico_City',
  horas: {},
  semanas: 2,
  anticipacionMinutos: 60,
  duracionMinutos: 120,
};

/** Horario real del estudio en Guadalajara: cada 2 horas desde que abre hasta el cierre. */
export const AGENDA_INICIAL: ConfigAgenda = {
  zonaHoraria: 'America/Mexico_City',
  horas: {
    '1': ['14:00', '16:00', '18:00', '20:00'],
    '2': ['14:00', '16:00', '18:00', '20:00'],
    '3': ['14:00', '16:00', '18:00', '20:00'],
    '4': ['14:00', '16:00', '18:00', '20:00'],
    '5': ['14:00', '16:00', '18:00', '20:00'],
    '6': ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00'],
  },
  semanas: 2,
  anticipacionMinutos: 60,
  duracionMinutos: 120,
};

export class Agenda {
  readonly config: ConfigAgenda;
  private readonly local: { fecha: string; hora: string };

  /** @param ahora Momento actual (para pruebas); por defecto, ahora. */
  constructor(config: Partial<ConfigAgenda>, ahora: Date = new Date()) {
    this.config = { ...AGENDA_PREDETERMINADA, ...config };
    this.local = enZona(ahora, this.config.zonaHoraria);
  }

  static async desdeDb(db: Db, ahora?: Date): Promise<Agenda> {
    return new Agenda(await leerAjuste<Partial<ConfigAgenda>>(db, 'agenda', AGENDA_PREDETERMINADA), ahora);
  }

  /** Ajustes que necesita el sitio para dibujar la agenda. */
  publica(): ConfigAgenda {
    return {
      zonaHoraria: this.config.zonaHoraria,
      horas: this.config.horas,
      semanas: Number(this.config.semanas),
      anticipacionMinutos: Number(this.config.anticipacionMinutos),
      duracionMinutos: this.duracion(),
    };
  }

  /** Hoy en el estudio ('AAAA-MM-DD'). */
  hoy(): string {
    return this.local.fecha;
  }

  /** Hora actual en el estudio ('HH:MM'). */
  horaActual(): string {
    return this.local.hora;
  }

  /**
   * Último día que se puede pedir: el domingo de la última semana visible.
   * Se cuenta una semana de más porque, si la actual ya terminó, el sitio empieza en la siguiente.
   */
  ultimoDia(): string {
    const iso = diaIso(this.hoy()); // 1 lunes … 7 domingo
    return sumarDias(this.hoy(), 7 - iso + 7 * Number(this.config.semanas));
  }

  /** Minutos que dura una cita. */
  duracion(): number {
    return Number(this.config.duracionMinutos);
  }

  /** Horas del horario de ese día que una cita a esa hora deja sin lugar (la suya y las que se enciman). */
  horasQueOcupa(fecha: string, hora: string): string[] {
    const encimadas = this.horasDe(fecha).filter((h) => Math.abs(minutos(h) - minutos(hora)) < this.duracion());
    return [...new Set([hora, ...encimadas])];
  }

  /** Horas del horario de ese día de la semana. */
  horasDe(fecha: string): string[] {
    const horas = this.config.horas[String(diaSemana(fecha))];
    return Array.isArray(horas) ? horas.map(String) : [];
  }

  /**
   * Por qué no se puede pedir ese horario, o null si se puede (sin contar si está ocupado).
   * Los mensajes son para la clienta.
   */
  motivoNoDisponible(fecha: string, hora: string): string | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}$/.test(hora)) {
      return 'Elige un día y una hora de la agenda.';
    }
    if (fecha < this.hoy()) return 'Ese día ya pasó.';
    if (fecha > this.ultimoDia()) return 'Ese día todavía no está en la agenda.';
    const horas = this.horasDe(fecha);
    if (horas.length === 0) return 'Ese día no se atiende.';
    if (!horas.includes(hora)) return 'Esa hora no está en el horario de ese día.';
    if (fecha === this.hoy()) {
      const faltan = minutos(hora) - minutos(this.horaActual());
      if (faltan < Number(this.config.anticipacionMinutos)) {
        return 'Esa hora ya no se alcanza a pedir hoy. Elige otra.';
      }
    }
    return null;
  }
}

/** Fecha y hora de un instante en una zona horaria. */
export function enZona(instante: Date, zona: string): { fecha: string; hora: string } {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instante)
      .map((p) => [p.type, p.value]),
  );
  return { fecha: `${partes['year']}-${partes['month']}-${partes['day']}`, hora: `${partes['hour']}:${partes['minute']}` };
}

/** Instante en que empieza '2026-12-14' '16:00' en esa zona horaria. */
export function instanteEn(fecha: string, hora: string, zona: string): Date {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  const comoUtc = Date.UTC(a!, m! - 1, d!, h!, min!);
  // Se ajusta con la diferencia entre lo que marca el reloj de la zona y UTC (dos vueltas por el horario de verano).
  let instante = comoUtc;
  for (let i = 0; i < 2; i++) {
    const local = enZona(new Date(instante), zona);
    const [la, lm, ld] = local.fecha.split('-').map(Number);
    const [lh, lmin] = local.hora.split(':').map(Number);
    instante += comoUtc - Date.UTC(la!, lm! - 1, ld!, lh!, lmin!);
  }
  return new Date(instante);
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** 0 domingo … 6 sábado. */
export function diaSemana(fecha: string): number {
  return new Date(`${fecha}T00:00:00Z`).getUTCDay();
}

/** 1 lunes … 7 domingo. */
export function diaIso(fecha: string): number {
  return diaSemana(fecha) || 7;
}

export function minutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h! * 60 + m!;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** 'jueves 5 de noviembre', como formatoDia() del sitio. */
export function formatoDia(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/** '16:00' -> '4:00 p. m.', como formatoHora() del sitio. */
export function formatoHora(hora: string): string {
  const total = minutos(hora);
  const h = Math.floor(total / 60);
  return `${h % 12 || 12}:${String(total % 60).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}
