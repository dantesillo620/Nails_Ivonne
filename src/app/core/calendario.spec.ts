import { enlaceCalendario } from './calendario';

const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari';

describe('calendario', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('en Android abre Google Calendar con el día, la hora y lo que dura', () => {
    const { url, otraPestana } = enlaceCalendario('2026-12-29', '20:00', ANDROID);
    const datos = new URL(url).searchParams;
    expect(new URL(url).host).toBe('calendar.google.com');
    expect(datos.get('dates')).toBe('20261229T200000/20261229T220000');
    expect(datos.get('ctz')).toBe('America/Mexico_City');
    expect(datos.get('text')).toBe('Cita de uñas con Ivonne');
    expect(otraPestana).toBe(true);
  });

  it('en iPhone usa el archivo de calendario', () => {
    expect(enlaceCalendario('2026-12-29', '16:00', IPHONE)).toEqual({
      url: '/api/agenda/cita.ics?fecha=2026-12-29&hora=16%3A00',
      otraPestana: false,
    });
  });
});
