import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FotosCitaService, MAX_FOTOS_CITA } from '../../../core/fotos-cita.service';

/** Subir la foto del diseño que ya trae pensado la clienta, para mandarla con su cita. */
@Component({
  selector: 'app-fotos-cita',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fotos-cita.html',
  styleUrl: './fotos-cita.scss',
})
export class FotosCita {
  private readonly servicio = inject(FotosCitaService);
  protected readonly fotos = this.servicio.fotos;
  protected readonly maxFotos = MAX_FOTOS_CITA;
  protected readonly errorFoto = signal('');
  protected readonly leyendoFoto = signal(false);

  protected async subirFotos(event: Event): Promise<void> {
    const entrada = event.target as HTMLInputElement;
    const archivos = [...(entrada.files ?? [])];
    entrada.value = '';
    if (!archivos.length) return;
    this.errorFoto.set('');
    this.leyendoFoto.set(true);
    const libres = MAX_FOTOS_CITA - this.fotos().length;
    try {
      for (const archivo of archivos.slice(0, libres)) await this.servicio.agregar(archivo);
      if (archivos.length > libres) {
        this.errorFoto.set(`Puedes agregar hasta ${MAX_FOTOS_CITA} fotos.`);
      }
    } catch (e) {
      console.error('[fotos-cita]', e);
      this.errorFoto.set(
        'No pudimos leer esa foto. Prueba con otra o con una captura de pantalla.',
      );
    } finally {
      this.leyendoFoto.set(false);
    }
  }

  protected quitarFoto(indice: number): void {
    this.errorFoto.set('');
    this.servicio.quitar(indice);
  }
}
