/**
 * Opciones del probador de uñas: lo que la clienta puede combinar y cómo se describe
 * en la cita. No depende de Three.js, así que el HTML prerenderizado puede usarlo.
 */

export type Forma = 'cuadrada' | 'redonda' | 'almendra' | 'bailarina' | 'stiletto';
export type Largo = 'corto' | 'medio' | 'largo';
export type Acabado = 'brillante' | 'mate' | 'cromado' | 'glitter' | 'aurora';
export type Estilo = 'liso' | 'frances' | 'ombre' | 'marmol' | 'puntos';
export type Acento = 'ninguno' | 'glitter' | 'cromo' | 'brillantes';
export type Vista = 'set' | 'una';
export type Dedo = 'pulgar' | 'indice' | 'medio' | 'anular' | 'menique';

export interface Diseno {
  forma: Forma;
  largo: Largo;
  color: string;
  acabado: Acabado;
  estilo: Estilo;
  acento: Acento;
}

interface Opcion<T extends string> {
  valor: T;
  nombre: string;
  detalle?: string;
}

export interface Color {
  valor: string;
  nombre: string;
}

export const FORMAS: readonly Opcion<Forma>[] = [
  { valor: 'cuadrada', nombre: 'Cuadrada', detalle: 'Punta recta' },
  { valor: 'redonda', nombre: 'Redonda', detalle: 'Natural' },
  { valor: 'almendra', nombre: 'Almendra', detalle: 'Estiliza' },
  { valor: 'bailarina', nombre: 'Bailarina', detalle: 'Coffin' },
  { valor: 'stiletto', nombre: 'Stiletto', detalle: 'En punta' },
];

export const LARGOS: readonly Opcion<Largo>[] = [
  { valor: 'corto', nombre: 'Corto' },
  { valor: 'medio', nombre: 'Medio' },
  { valor: 'largo', nombre: 'Largo' },
];

export const COLORES: readonly Color[] = [
  { valor: '#e3b9ab', nombre: 'Nude rosado' },
  { valor: '#d6b393', nombre: 'Beige' },
  { valor: '#f3eee8', nombre: 'Blanco leche' },
  { valor: '#f1b9c4', nombre: 'Rosa ballet' },
  { valor: '#e8638f', nombre: 'Rosa chicle' },
  { valor: '#ee6a55', nombre: 'Coral' },
  { valor: '#b0162b', nombre: 'Rojo clásico' },
  { valor: '#6b1f3a', nombre: 'Vino' },
  { valor: '#b7a2d6', nombre: 'Lila' },
  { valor: '#9cc1e3', nombre: 'Azul cielo' },
  { valor: '#9fb393', nombre: 'Verde salvia' },
  { valor: '#5b3a2e', nombre: 'Chocolate' },
  { valor: '#1b1517', nombre: 'Negro' },
  { valor: '#c9a55a', nombre: 'Dorado' },
];

export const ACABADOS: readonly Opcion<Acabado>[] = [
  { valor: 'brillante', nombre: 'Brillante', detalle: 'Gel' },
  { valor: 'mate', nombre: 'Mate', detalle: 'Aterciopelado' },
  { valor: 'cromado', nombre: 'Cromado', detalle: 'Espejo' },
  { valor: 'glitter', nombre: 'Glitter', detalle: 'Destellos' },
  { valor: 'aurora', nombre: 'Aurora', detalle: 'Tornasol' },
];

export const ESTILOS: readonly Opcion<Estilo>[] = [
  { valor: 'liso', nombre: 'Liso', detalle: 'Un solo tono' },
  { valor: 'frances', nombre: 'Francés', detalle: 'Punta de color' },
  { valor: 'ombre', nombre: 'Ombré', detalle: 'Degradado' },
  { valor: 'marmol', nombre: 'Mármol', detalle: 'Vetas' },
  { valor: 'puntos', nombre: 'Puntitos', detalle: 'Lunares' },
];

export const ACENTOS: readonly Opcion<Acento>[] = [
  { valor: 'ninguno', nombre: 'Sin acento', detalle: 'Todas iguales' },
  { valor: 'glitter', nombre: 'Glitter dorado', detalle: 'En el anular' },
  { valor: 'cromo', nombre: 'Cromo plata', detalle: 'En el anular' },
  { valor: 'brillantes', nombre: 'Brillantes', detalle: 'Cristales en el anular' },
];

export const DEDOS: readonly Opcion<Dedo>[] = [
  { valor: 'pulgar', nombre: 'Pulgar' },
  { valor: 'indice', nombre: 'Índice' },
  { valor: 'medio', nombre: 'Medio' },
  { valor: 'anular', nombre: 'Anular' },
  { valor: 'menique', nombre: 'Meñique' },
];

export const DISENO_INICIAL: Diseno = {
  forma: 'almendra',
  largo: 'medio',
  color: '#f1b9c4',
  acabado: 'brillante',
  estilo: 'frances',
  acento: 'ninguno',
};

function nombreDe<T extends string>(lista: readonly Opcion<T>[], valor: T): string {
  return lista.find((o) => o.valor === valor)?.nombre ?? valor;
}

export function nombreColor(valor: string): string {
  return COLORES.find((c) => c.valor === valor)?.nombre ?? valor;
}

/** Partes del diseño para el resumen bajo la vista 3D. */
export function resumen(d: Diseno): { etiqueta: string; valor: string; detalle: string }[] {
  return [
    {
      etiqueta: 'Forma',
      valor: nombreDe(FORMAS, d.forma),
      detalle: { corto: 'Uña corta', medio: 'Uña mediana', largo: 'Uña larga' }[d.largo],
    },
    { etiqueta: 'Color', valor: nombreColor(d.color), detalle: nombreDe(ACABADOS, d.acabado) },
    {
      etiqueta: 'Estilo',
      valor: nombreDe(ESTILOS, d.estilo),
      detalle: d.estilo === 'liso' ? 'Un solo tono' : 'Diseño',
    },
    {
      etiqueta: 'Acento',
      valor: nombreDe(ACENTOS, d.acento),
      detalle: d.acento === 'ninguno' ? 'Las cinco iguales' : 'Uña del anular',
    },
  ];
}

/** Texto que llega a Ivonne en los comentarios de la cita. */
export function describir(d: Diseno): string {
  const partes = [
    `forma ${nombreDe(FORMAS, d.forma).toLowerCase()}`,
    `largo ${nombreDe(LARGOS, d.largo).toLowerCase()}`,
    `color ${nombreColor(d.color).toLowerCase()}`,
    `acabado ${nombreDe(ACABADOS, d.acabado).toLowerCase()}`,
    `estilo ${nombreDe(ESTILOS, d.estilo).toLowerCase()}`,
  ];
  if (d.acento !== 'ninguno')
    partes.push(`acento ${nombreDe(ACENTOS, d.acento).toLowerCase()} en el anular`);
  return `Diseño del probador: ${partes.join(', ')}.`;
}

/** Lee un diseño guardado o compartido; ignora valores que no existen. */
export function leerDiseno(datos: Record<string, unknown>): Diseno {
  const elegir = <T extends string>(lista: readonly Opcion<T>[], v: unknown, def: T): T =>
    lista.some((o) => o.valor === v) ? (v as T) : def;
  const color = COLORES.some((c) => c.valor === datos['color'])
    ? (datos['color'] as string)
    : DISENO_INICIAL.color;
  return {
    forma: elegir(FORMAS, datos['forma'], DISENO_INICIAL.forma),
    largo: elegir(LARGOS, datos['largo'], DISENO_INICIAL.largo),
    color,
    acabado: elegir(ACABADOS, datos['acabado'], DISENO_INICIAL.acabado),
    estilo: elegir(ESTILOS, datos['estilo'], DISENO_INICIAL.estilo),
    acento: elegir(ACENTOS, datos['acento'], DISENO_INICIAL.acento),
  };
}
