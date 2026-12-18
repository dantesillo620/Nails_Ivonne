/** Nombre y WhatsApp se recuerdan en este navegador para la siguiente cita. */
const CLAVE = 'nails-ivonne:contacto';

export interface ContactoGuardado {
  nombre: string;
  telefono: string;
}

export function leerContacto(): ContactoGuardado {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Partial<
      Record<keyof ContactoGuardado, unknown>
    > | null;
    return {
      nombre: typeof c?.nombre === 'string' ? c.nombre : '',
      telefono: typeof c?.telefono === 'string' ? c.telefono : '',
    };
  } catch {
    return { nombre: '', telefono: '' };
  }
}

export function guardarContacto(c: ContactoGuardado): void {
  try {
    localStorage.setItem(
      CLAVE,
      JSON.stringify({ nombre: c.nombre.trim(), telefono: c.telefono.trim() }),
    );
  } catch {
    /* sin almacenamiento: se escribe cada vez */
  }
}
