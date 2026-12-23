import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  CitaPanel,
  PanelAgendaService,
  whatsappCita,
  whatsappMovida,
  whatsappRecordatorio,
} from './panel-agenda.service';
import { PanelCatalogoService, TrabajoPanel } from './panel-catalogo.service';
import { SesionService, explicarError, panelConocido, panelInterceptor } from './sesion.service';
import { HttpErrorResponse } from '@angular/common/http';

function trabajo(id: number): TrabajoPanel {
  return {
    id,
    codigo: `NI-${String(id).padStart(2, '0')}`,
    titulo: `Diseño ${id}`,
    alt: 'Uñas.',
    categoria: null,
    destacado: false,
    visible: true,
    orden: id,
    imagen: { base: `/fotos/trabajos/web/ni-${id}`, width: 800, height: 1000, widths: [480] },
    modificado: null,
  };
}

function preparar() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([panelInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  return {
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
    sesion: TestBed.inject(SesionService),
    agenda: TestBed.inject(PanelAgendaService),
    catalogo: TestBed.inject(PanelCatalogoService),
    router: TestBed.inject(Router),
  };
}

const cita: CitaPanel = {
  id: 3,
  fecha: '2026-12-26',
  hora: '13:00',
  estado: 'confirmada',
  nombre: 'Ana López',
  telefono: '523312345678',
  nota: null,
  disenos: [],
  probador: null,
  referencias: [],
  creada: null,
};

/** Deja que avancen las promesas pendientes. */
const turno = () => new Promise((listo) => setTimeout(listo));

describe('Panel', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('si la cita se encima, pregunta y la guarda solo si Ivonne acepta', async () => {
    const { backend, agenda } = preparar();
    const preguntar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const encimada = () =>
      backend
        .expectOne('/api/admin/citas/3')
        .flush(
          { message: 'Se encima con la cita de Caro (2:00 p. m.)', encimada: true },
          { status: 422, statusText: 'No' },
        );

    const rechazada = agenda.mover(3, '2026-12-26', '13:00');
    encimada();
    expect(await rechazada).toBeNull();
    expect(preguntar).toHaveBeenCalledWith(expect.stringContaining('la cita de Caro'));
    backend.expectNone('/api/admin/citas/3');

    preguntar.mockReturnValue(true);
    const aceptada = agenda.mover(3, '2026-12-26', '13:00');
    encimada();
    await turno();
    const otra = backend.expectOne('/api/admin/citas/3');
    expect(otra.request.body).toEqual({ fecha: '2026-12-26', hora: '13:00', encimar: true });
    otra.flush({ cita });
    await turno();
    backend.expectOne('/api/admin/agenda').flush({ pendientes: 0 });
    expect(await aceptada).toEqual(cita);
  });

  it('otros errores no preguntan nada', async () => {
    const { backend, agenda } = preparar();
    const preguntar = vi.spyOn(window, 'confirm');
    const cambio = agenda.mover(3, '2026-12-26', '13:00');
    backend
      .expectOne('/api/admin/citas/3')
      .flush({ message: 'Revisa los datos marcados.' }, { status: 422, statusText: 'No' });
    await expect(cambio).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(preguntar).not.toHaveBeenCalled();
  });

  it('arma el WhatsApp de una cita que cambió de horario', () => {
    const texto = (url: string) => new URL(url).searchParams.get('text');
    expect(texto(whatsappMovida(cita))).toBe(
      'Hola, Ana. Tu cita cambió de horario: ahora es el sábado 26 de diciembre a la 1:00 p. m. Si no te queda, avísame. — Ivonne, Nails Ivonne',
    );
    expect(texto(whatsappCita(cita))).toContain(
      'Te confirmo tu cita el sábado 26 de diciembre a la 1:00 p. m. ¡Te espero!',
    );
  });

  it('arma el WhatsApp para recordar una cita', () => {
    const texto = (manana: boolean) =>
      new URL(
        whatsappRecordatorio({ ...cita, avisada: null, automatico: false }, manana),
      ).searchParams.get('text');
    expect(texto(true)).toBe(
      'Hola, Ana. Te recuerdo tu cita de uñas: es mañana, sábado 26 de diciembre, a la 1:00 p. m. ¿Me confirmas que vienes? — Ivonne, Nails Ivonne',
    );
    expect(texto(false)).toContain('es el sábado 26 de diciembre a la 1:00 p. m. ¿Me confirmas');
  });

  it('un diseño que está en una cita se queda en el panel, oculto', async () => {
    const { backend, catalogo } = preparar();
    catalogo.trabajos.set([trabajo(1), trabajo(2)]);

    const enCita = catalogo.borrar(1);
    backend
      .expectOne('/api/admin/trabajos/1')
      .flush({ ok: true, citas: 2, trabajo: { ...trabajo(1), visible: false } });
    expect(await enCita).toBe(2);
    expect(catalogo.trabajos().map((t) => [t.id, t.visible])).toEqual([
      [1, false],
      [2, true],
    ]);

    const libre = catalogo.borrar(2);
    backend.expectOne('/api/admin/trabajos/2').flush({ ok: true, citas: 0 });
    expect(await libre).toBe(0);
    expect(catalogo.trabajos().map((t) => t.id)).toEqual([1]);
  });

  it('el sitio recuerda que aquí se entró al panel, hasta que se cierra la sesión', async () => {
    const { backend, sesion } = preparar();

    const visita = sesion.cargar();
    backend.expectOne('/api/auth/sesion').flush({ usuario: null, csrfToken: 't' });
    await visita;
    expect(panelConocido()).toBe(false);

    const conSesion = sesion.cargar(true);
    backend.expectOne('/api/auth/sesion').flush({
      usuario: { id: 1, nombre: 'Ivonne', email: 'ivonne@ejemplo.com' },
      csrfToken: 't',
    });
    await conSesion;
    expect(panelConocido()).toBe(true);

    const salir = sesion.salir();
    backend.expectOne('/api/auth/logout').flush({});
    await salir;
    expect(panelConocido()).toBe(false);
  });

  it('entra con el token CSRF de la sesión y lo manda en cada cambio', async () => {
    const { http, backend, sesion } = preparar();

    const entrar = sesion.entrar('ivonne@ejemplo.com', 'secreta');
    backend.expectOne('/api/auth/sesion').flush({ usuario: null, csrfToken: 'token-1' });
    await new Promise((listo) => setTimeout(listo));
    const login = backend.expectOne('/api/auth/login');
    expect(login.request.headers.get('X-CSRF-Token')).toBe('token-1');
    login.flush({
      usuario: { id: 1, nombre: 'Ivonne', email: 'ivonne@ejemplo.com' },
      csrfToken: 'token-2',
    });
    await entrar;
    expect(sesion.usuario()?.nombre).toBe('Ivonne');

    void firstValueFrom(http.patch('/api/admin/trabajos/1', {}));
    expect(backend.expectOne('/api/admin/trabajos/1').request.headers.get('X-CSRF-Token')).toBe(
      'token-2',
    );

    // Las lecturas y las peticiones fuera de la API no llevan el token.
    void firstValueFrom(http.get('/api/admin/catalogo'));
    expect(backend.expectOne('/api/admin/catalogo').request.headers.has('X-CSRF-Token')).toBe(
      false,
    );
    void firstValueFrom(http.post('https://otro.sitio/algo', {}));
    expect(backend.expectOne('https://otro.sitio/algo').request.headers.has('X-CSRF-Token')).toBe(
      false,
    );
  });

  it('si la sesión vence, cierra la sesión local y manda a entrar', async () => {
    const { http, backend, sesion, router } = preparar();
    sesion.usuario.set({ id: 1, nombre: 'Ivonne', email: 'i@e.com' });
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const peticion = firstValueFrom(http.get('/api/admin/catalogo'));
    backend
      .expectOne('/api/admin/catalogo')
      .flush({ message: 'x' }, { status: 401, statusText: 'No' });
    await expect(peticion).rejects.toBeInstanceOf(HttpErrorResponse);

    expect(sesion.usuario()).toBeNull();
    expect(navegar).toHaveBeenCalledWith(['/admin/entrar'], expect.anything());
  });

  it('mover se ve al momento y se deshace si no se guarda', async () => {
    const { backend, catalogo } = preparar();
    catalogo.trabajos.set([trabajo(1), trabajo(2), trabajo(3)]);

    const mover = catalogo.mover(3, -1);
    expect(catalogo.trabajos().map((t) => t.id)).toEqual([1, 3, 2]);
    const req = backend.expectOne('/api/admin/trabajos/orden');
    expect(req.request.body).toEqual({ ids: [1, 3, 2] });
    req.flush('error', { status: 500, statusText: 'Error' });
    await expect(mover).rejects.toBeTruthy();

    expect(catalogo.trabajos().map((t) => t.id)).toEqual([1, 2, 3]);
  });

  it('no mueve más allá de los extremos', async () => {
    const { backend, catalogo } = preparar();
    catalogo.trabajos.set([trabajo(1), trabajo(2)]);

    await catalogo.mover(1, -1);
    await catalogo.mover(2, 1);
    backend.expectNone('/api/admin/trabajos/orden');
  });

  it('explica los errores con mensajes para Ivonne', () => {
    const campos = new HttpErrorResponse({
      status: 422,
      error: { message: 'Revisa los datos marcados.', errores: { titulo: 'Escribe un título.' } },
    });
    expect(explicarError(campos)).toEqual({
      mensaje: 'Revisa los datos marcados.',
      campos: { titulo: 'Escribe un título.' },
    });
    expect(explicarError(new HttpErrorResponse({ status: 0 })).mensaje).toContain(
      'No hay conexión',
    );
    expect(
      explicarError(new HttpErrorResponse({ status: 500, error: { message: 'SQLSTATE…' } }))
        .mensaje,
    ).toBe('Algo salió mal. Intenta de nuevo en un momento.');
    expect(explicarError(new Error('x')).mensaje).toBe(
      'Algo salió mal. Intenta de nuevo en un momento.',
    );
  });
});
