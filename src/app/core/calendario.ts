import { whatsappNumero } from './contacto';
import { SITE } from './site.config';

export interface EnlaceCalendario {
  url: string;
  /** Abre otra pestaña (Google Calendar) o el propio dispositivo se encarga (archivo .ics). */
  otraPestana: boolean;
}

/** 'AAAA-MM-DD' y 'HH:MM' más unos minutos -> '20261229T160000', en hora del estudio. */
function fechaLocal(fecha: string, hora: string, masMinutos = 0): string {
  const d = new Date(`${fecha}T${hora}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + masMinutos);
  return d.toISOString().slice(0, 19).replace(/[-:]/g, '');
}

/**
 * Enlace para guardar la cita en el calendario de la clienta. En iPhone, iPad y Mac es un .ics de
 * la API, que abre su Calendario; en los demás, Google Calendar con todo lleno.
 */
export function enlaceCalendario(
  fecha: string,
  hora: string,
  agente = navigator.userAgent,
): EnlaceCalendario {
  if (/iPhone|iPad|iPod|Macintosh/.test(agente)) {
    const datos = new URLSearchParams({ fecha, hora });
    return {
      url: `${SITE.api}/agenda/cita.ics?${datos}`,
      // En la app instalada no hay botón para regresar: se abre aparte.
      otraPestana: matchMedia('(display-mode: standalone)').matches,
    };
  }
  const { zonaHoraria, duracionMinutos } = SITE.agenda;
  const numero = whatsappNumero();
  const datos = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Cita de uñas con Ivonne',
    dates: `${fechaLocal(fecha, hora)}/${fechaLocal(fecha, hora, duracionMinutos)}`,
    ctz: zonaHoraria,
    details:
      'Ivonne te confirma por WhatsApp. Si necesitas cambiarla, escríbele' +
      (numero ? `: https://wa.me/${numero}` : '.'),
  });
  return { url: `https://calendar.google.com/calendar/render?${datos}`, otraPestana: true };
}
