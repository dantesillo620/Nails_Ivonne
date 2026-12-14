import { describe, expect, it } from 'vitest';
import { Agenda, AGENDA_INICIAL, formatoDia, formatoHora, instanteEn } from '../agenda';
import { anticipacion, textoRecordatorio, textoResumen } from '../avisos';
import { normalizarTelefono } from '../citas';

// Jueves 5 de noviembre de 2026, 15:10 en Guadalajara (21:10 UTC).
const AHORA = new Date('2026-11-05T21:10:00Z');
const agenda = new Agenda(AGENDA_INICIAL, AHORA);

describe('Agenda', () => {
  it('usa la fecha y hora de Guadalajara, no la del servidor', () => {
    expect(agenda.hoy()).toBe('2026-11-05');
    expect(agenda.horaActual()).toBe('15:10');
    // A las 23:30 de Guadalajara ya es otro día en UTC.
    expect(new Agenda(AGENDA_INICIAL, new Date('2026-11-06T05:30:00Z')).hoy()).toBe('2026-11-05');
  });

  it('el último día es el domingo de la última semana visible', () => {
    expect(agenda.ultimoDia()).toBe('2026-11-22');
    // En domingo la semana actual termina ese día.
    expect(new Agenda(AGENDA_INICIAL, new Date('2026-11-08T18:00:00Z')).ultimoDia()).toBe('2026-11-22');
  });

  it('explica por qué no se puede pedir un horario', () => {
    expect(agenda.motivoNoDisponible('2026-11-04', '16:00')).toBe('Ese día ya pasó.');
    expect(agenda.motivoNoDisponible('2026-11-23', '14:00')).toBe('Ese día todavía no está en la agenda.');
    expect(agenda.motivoNoDisponible('2026-11-08', '14:00')).toBe('Ese día no se atiende.');
    expect(agenda.motivoNoDisponible('2026-11-06', '15:00')).toBe('Esa hora no está en el horario de ese día.');
    // Hoy a las 16:00 faltan 50 minutos, menos que la anticipación (60).
    expect(agenda.motivoNoDisponible('2026-11-05', '16:00')).toBe('Esa hora ya no se alcanza a pedir hoy. Elige otra.');
    expect(agenda.motivoNoDisponible('2026-11-05', '18:00')).toBeNull();
    expect(agenda.motivoNoDisponible('2026-11-07', '09:00')).toBeNull();
    expect(agenda.motivoNoDisponible('mañana', '18:00')).toBe('Elige un día y una hora de la agenda.');
  });

  it('da formato como el sitio', () => {
    expect(formatoDia('2026-11-05')).toBe('jueves 5 de noviembre');
    expect(formatoHora('16:00')).toBe('4:00 p. m.');
    expect(formatoHora('09:30')).toBe('9:30 a. m.');
    expect(formatoHora('12:00')).toBe('12:00 p. m.');
  });

  it('convierte una hora de Guadalajara a un instante', () => {
    expect(instanteEn('2026-11-05', '16:00', 'America/Mexico_City').toISOString()).toBe('2026-11-05T22:00:00.000Z');
    expect(instanteEn('2026-07-01', '09:00', 'America/New_York').toISOString()).toBe('2026-07-01T13:00:00.000Z');
  });
});

describe('textos', () => {
  it('normaliza el WhatsApp: 10 dígitos son de México', () => {
    expect(normalizarTelefono('33 1234 5678')).toBe('523312345678');
    expect(normalizarTelefono('+1 (385) 522-1123')).toBe('13855221123');
    expect(normalizarTelefono('52 33 1234 5678')).toBe('523312345678');
  });

  it('arma el resumen del día', () => {
    expect(textoResumen([], 0)).toBeNull();
    expect(
      textoResumen(
        [
          { id: 1, nombre: 'Ana López', fecha: '2026-11-05', hora: '16:00', estado: 'confirmada' },
          { id: 2, nombre: 'Bety', fecha: '2026-11-05', hora: '18:00', estado: 'pendiente' },
        ],
        1,
      ),
    ).toEqual({
      titulo: 'Hoy tienes 2 citas',
      cuerpo: '4:00 p. m. Ana · 6:00 p. m. Bety (por confirmar) · 1 solicitud por confirmar',
    });
    expect(textoResumen([], 3)?.titulo).toBe('Hoy no tienes citas');
  });

  it('arma el recordatorio', () => {
    const cita = { id: 1, nombre: 'Ana', fecha: '2026-11-05', hora: '16:00', estado: 'pendiente' };
    expect(textoRecordatorio(cita, ['NI-25'], 58)).toEqual({
      titulo: 'En 1 h: Ana',
      cuerpo: '4:00 p. m. · NI-25 · aún por confirmar',
    });
    expect(textoRecordatorio({ ...cita, estado: 'confirmada' }, [], 83).titulo).toBe('En 1 h 25 min: Ana');
    expect(textoRecordatorio(cita, [], 2).titulo).toBe('En 5 min: Ana');
  });

  it('solo acepta anticipaciones conocidas', () => {
    expect(anticipacion({})).toBe(60);
    expect(anticipacion({ recordatorioMinutos: 0 })).toBe(0);
    expect(anticipacion({ recordatorioMinutos: 45 })).toBe(60);
  });
});
