import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CatalogoService } from '../../core/catalogo.service';
import { Trabajo } from '../../data/trabajos';
import { Catalogo } from './catalogo';

function trabajo(id: string, extra: Partial<Trabajo> = {}): Trabajo {
  return {
    id,
    titulo: `Diseño ${id}`,
    alt: 'Uñas.',
    imagen: {
      base: `/images/trabajos/web/${id.toLowerCase()}`,
      width: 800,
      height: 1000,
      widths: [480],
    },
    ...extra,
  };
}

describe('Catalogo', () => {
  it('muestra primero los destacados y conserva el orden de los demás', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    // Como llegan de la API: `destacado` solo viene cuando es verdadero.
    TestBed.inject(CatalogoService).trabajos.set([
      trabajo('NI-60'),
      trabajo('NI-59'),
      trabajo('NI-02', { destacado: true }),
      trabajo('NI-05'),
      trabajo('NI-34', { destacado: true }),
    ]);

    const fixture = TestBed.createComponent(Catalogo);
    await fixture.whenStable();

    const tarjetas = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('li[data-id]');
    expect([...tarjetas].map((li) => li.dataset['id'])).toEqual([
      'NI-02',
      'NI-34',
      'NI-60',
      'NI-59',
      'NI-05',
    ]);
  });
});
