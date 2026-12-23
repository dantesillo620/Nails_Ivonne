import { instanteEn } from './agenda';

/** Escapa un texto para un archivo .ics (RFC 5545). */
function escapar(texto: string): string {
  return texto.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
}

/** Las líneas de un .ics miden como máximo 75 bytes; las largas siguen en otra que empieza con espacio. */
function doblar(linea: string): string {
  const partes: string[] = [];
  let actual = '';
  for (const letra of linea) {
    if (Buffer.byteLength(actual + letra) > 74) {
      partes.push(actual);
      actual = '';
    }
    actual += letra;
  }
  return [...partes, actual].join('\r\n ');
}

/** 2026-12-29T20:00:00.000Z -> 20261229T200000Z */
function fechaIcs(d: Date): string {
  return d.toISOString().replace(/[-:]|\.\d+/g, '');
}

/**
 * La cita como evento de calendario (.ics), con avisos un día y dos horas antes. Solo lleva el día
 * y la hora: ni el nombre ni el teléfono de la clienta.
 */
export function eventoIcs(
  cita: { fecha: string; hora: string; duracion: number; zona: string; sitio: string },
  ahora = new Date(),
): string {
  const inicio = instanteEn(cita.fecha, cita.hora, cita.zona);
  const fin = new Date(inicio.getTime() + cita.duracion * 60_000);
  const aviso = (antes: string) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Cita de uñas con Ivonne',
    `TRIGGER:-${antes}`,
    'END:VALARM',
  ];
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Nails by Ivonne//Agenda//ES',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:cita-${fechaIcs(inicio)}@nails-ivonne`,
      `DTSTAMP:${fechaIcs(ahora)}`,
      `DTSTART:${fechaIcs(inicio)}`,
      `DTEND:${fechaIcs(fin)}`,
      'SUMMARY:Cita de uñas con Ivonne',
      `DESCRIPTION:${escapar('Ivonne te confirma por WhatsApp. Si necesitas cambiarla, escríbele.')}`,
      `URL:${cita.sitio}`,
      ...aviso('P1D'),
      ...aviso('PT2H'),
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(doblar)
      .join('\r\n') + '\r\n'
  );
}
