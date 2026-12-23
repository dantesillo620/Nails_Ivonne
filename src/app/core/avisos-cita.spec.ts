import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import type { Mock } from 'vitest';
import { AvisosCita } from './avisos-cita';

const permiso = { clavePublica: 'clave', firma: 'firma-3' };
const turno = () => new Promise((listo) => setTimeout(listo));

function preparar(
  permission: NotificationPermission,
  isEnabled = true,
): {
  avisos: AvisosCita;
  backend: HttpTestingController;
  notificacion: { permission: NotificationPermission; requestPermission: Mock };
  requestSubscription: Mock;
} {
  const notificacion = {
    permission,
    requestPermission: vi.fn(async () => (notificacion.permission = 'granted')),
  };
  vi.stubGlobal('Notification', notificacion);
  const requestSubscription = vi.fn(async () => ({
    toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }),
  }));
  TestBed.configureTestingModule({
    providers: [
      AvisosCita,
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SwPush, useValue: { isEnabled, requestSubscription } },
    ],
  });
  return {
    avisos: TestBed.inject(AvisosCita),
    backend: TestBed.inject(HttpTestingController),
    notificacion,
    requestSubscription,
  };
}

describe('avisos de la cita', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('se ofrecen y se activan al tocar el botón', async () => {
    const { avisos, backend, requestSubscription } = preparar('default');
    avisos.preparar(3, permiso);
    expect(avisos.estado()).toBe('ofrecer');
    expect(requestSubscription).not.toHaveBeenCalled();

    const activar = avisos.activar();
    await turno();
    const req = backend.expectOne('/api/agenda/citas/3/avisos');
    expect(req.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/x',
      keys: { p256dh: 'p', auth: 'a' },
      firma: 'firma-3',
    });
    req.flush({ ok: true });
    await activar;
    expect(avisos.estado()).toBe('activo');
  });

  it('si ya había dado permiso, se activan solos', async () => {
    const { avisos, backend } = preparar('granted');
    avisos.preparar(4, permiso);
    await turno();
    backend.expectOne('/api/agenda/citas/4/avisos').flush({ ok: true });
    await turno();
    expect(avisos.estado()).toBe('activo');
  });

  it('no se ofrecen si el navegador no puede, los bloqueó o el servidor no tiene claves', () => {
    const { avisos, notificacion } = preparar('default');
    avisos.preparar(3, null);
    expect(avisos.estado()).toBe('oculto');
    notificacion.permission = 'denied';
    avisos.preparar(3, permiso);
    expect(avisos.estado()).toBe('oculto');
    TestBed.resetTestingModule();
    const sinSoporte = preparar('default', false).avisos;
    sinSoporte.preparar(3, permiso);
    expect(sinSoporte.estado()).toBe('oculto');
  });

  it('distingue si cerró la pregunta o si dijo que no', async () => {
    const { avisos, notificacion, requestSubscription } = preparar('default');
    avisos.preparar(3, permiso);
    notificacion.requestPermission.mockResolvedValueOnce('default');
    await avisos.activar();
    expect(avisos.estado()).toBe('sin-permiso');
    notificacion.requestPermission.mockImplementationOnce(
      async () => (notificacion.permission = 'denied'),
    );
    await avisos.activar();
    expect(avisos.estado()).toBe('bloqueado');
    expect(requestSubscription).not.toHaveBeenCalled();
  });

  it('si el navegador falla, lo intenta otra vez antes de rendirse', async () => {
    vi.useFakeTimers();
    try {
      const { avisos, backend, requestSubscription } = preparar('default');
      const falla = new Error('Registration failed - push service error');
      avisos.preparar(3, permiso);
      requestSubscription.mockRejectedValueOnce(falla);
      const activar = avisos.activar();
      await vi.advanceTimersByTimeAsync(2000);
      backend.expectOne('/api/agenda/citas/3/avisos').flush({ ok: true });
      await activar;
      expect(avisos.estado()).toBe('activo');

      avisos.preparar(4, null);
      requestSubscription.mockRejectedValue(falla);
      avisos.preparar(4, permiso);
      await vi.advanceTimersByTimeAsync(2000);
      expect(avisos.estado()).toBe('error');
    } finally {
      vi.useRealTimers();
    }
  });
});
