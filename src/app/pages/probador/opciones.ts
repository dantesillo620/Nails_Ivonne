/**
 * Opciones del probador de uñas: lo que la clienta puede combinar, qué lleva cada dedo
 * y cómo se describe en la cita. No depende de Three.js, así que el HTML prerenderizado
 * puede usarlo. Las opciones salen de lo que más se repite en el catálogo de Ivonne.
 */

export type Forma = 'cuadrada' | 'redonda' | 'almendra' | 'bailarina' | 'stiletto';
export type Largo = 'corto' | 'medio' | 'largo';
export type Acabado = 'brillante' | 'mate' | 'cromado' | 'glitter' | 'aurora';
export type Estilo =
  | 'liso'
  | 'frances'
  | 'linea'
  | 'ombre'
  | 'marco'
  | 'marmol'
  | 'puntos'
  | 'estrellas'
  | 'corazones'
  | 'flores'
  | 'rayas';
/** Qué uñas llevan acento. `mix` = cada una distinta. */
export type Acento = 'ninguno' | 'anular' | 'dos' | 'alternadas' | 'mix';
/** Cómo son las uñas de acento: un estilo, o una de estas tres. */
export type EstiloAcento = Estilo | 'secundario' | 'glitter' | 'cromo';
export type Pedreria = 'ninguna' | 'cristales' | 'perlas' | 'gemas' | 'oro' | 'mono';
export type DondePedreria = 'todas' | 'acento' | 'una';
export type Arreglo = 'cuticula' | 'linea' | 'punta' | 'esparcida';
export type Vista = 'set' | 'una';
export type Dedo = 'pulgar' | 'indice' | 'medio' | 'anular' | 'menique';

export interface Diseno {
  forma: Forma;
  largo: Largo;
  /** Color principal (la base). */
  color: string;
  /** Color secundario: puntas, dibujos, líneas y vetas. */
  color2: string;
  acabado: Acabado;
  estilo: Estilo;
  acento: Acento;
  estiloAcento: EstiloAcento;
  pedreria: Pedreria;
  dondePedreria: DondePedreria;
  arreglo: Arreglo;
}

interface Opcion<T extends string> {
  valor: T;
  nombre: string;
  detalle?: string;
}

export interface Color {
  valor: string;
  nombre: string;
  /** Dorado y plata se ven metálicos en los detalles. */
  metalico?: boolean;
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
  { valor: '#f3b998', nombre: 'Durazno' },
  { valor: '#f3eee8', nombre: 'Blanco leche' },
  { valor: '#f1b9c4', nombre: 'Rosa ballet' },
  { valor: '#e8638f', nombre: 'Rosa chicle' },
  { valor: '#d6247a', nombre: 'Fucsia' },
  { valor: '#ee6a55', nombre: 'Coral' },
  { valor: '#b0162b', nombre: 'Rojo clásico' },
  { valor: '#6b1f3a', nombre: 'Vino' },
  { valor: '#b7a2d6', nombre: 'Lila' },
  { valor: '#9cc1e3', nombre: 'Azul cielo' },
  { valor: '#2b4fa8', nombre: 'Azul rey' },
  { valor: '#9fb393', nombre: 'Verde salvia' },
  { valor: '#6f7444', nombre: 'Verde olivo' },
  { valor: '#f4e3a1', nombre: 'Amarillo pastel' },
  { valor: '#6f6b72', nombre: 'Gris humo' },
  { valor: '#5b3a2e', nombre: 'Chocolate' },
  { valor: '#1b1517', nombre: 'Negro' },
  { valor: '#c9a55a', nombre: 'Dorado', metalico: true },
  { valor: '#c9cbd1', nombre: 'Plata', metalico: true },
];

export const ACABADOS: readonly Opcion<Acabado>[] = [
  { valor: 'brillante', nombre: 'Brillante', detalle: 'Gel' },
  { valor: 'mate', nombre: 'Mate', detalle: 'Aterciopelado' },
  { valor: 'cromado', nombre: 'Cromado', detalle: 'Espejo' },
  { valor: 'glitter', nombre: 'Glitter', detalle: 'Destellos' },
  { valor: 'aurora', nombre: 'Aurora', detalle: 'Tornasol' },
];

export const ESTILOS: readonly Opcion<Estilo>[] = [
  { valor: 'liso', nombre: 'Liso', detalle: 'Un tono' },
  { valor: 'frances', nombre: 'Francés', detalle: 'Punta' },
  { valor: 'linea', nombre: 'Francés fino', detalle: 'Solo línea' },
  { valor: 'ombre', nombre: 'Ombré', detalle: 'Degradado' },
  { valor: 'marco', nombre: 'Marco', detalle: 'Borde' },
  { valor: 'marmol', nombre: 'Mármol', detalle: 'Vetas' },
  { valor: 'puntos', nombre: 'Lunares', detalle: 'Puntos' },
  { valor: 'estrellas', nombre: 'Estrellas', detalle: 'Dibujo' },
  { valor: 'corazones', nombre: 'Corazones', detalle: 'Dibujo' },
  { valor: 'flores', nombre: 'Flores', detalle: 'Dibujo' },
  { valor: 'rayas', nombre: 'Rayas', detalle: 'Líneas' },
];

export const ACENTOS: readonly Opcion<Acento>[] = [
  { valor: 'ninguno', nombre: 'Sin acento', detalle: 'Todas iguales' },
  { valor: 'anular', nombre: 'Una', detalle: 'El anular' },
  { valor: 'dos', nombre: 'Dos', detalle: 'Medio y anular' },
  { valor: 'alternadas', nombre: 'Alternadas', detalle: 'Índice y anular' },
  { valor: 'mix', nombre: 'Cada una distinta', detalle: 'Mix' },
];

export const ESTILOS_ACENTO: readonly Opcion<EstiloAcento>[] = [
  { valor: 'secundario', nombre: 'Color secundario', detalle: 'Liso' },
  { valor: 'glitter', nombre: 'Glitter dorado', detalle: 'Destellos' },
  { valor: 'cromo', nombre: 'Cromo plata', detalle: 'Espejo' },
  ...ESTILOS.filter((e) => e.valor !== 'liso'),
];

export const PEDRERIAS: readonly Opcion<Pedreria>[] = [
  { valor: 'ninguna', nombre: 'Sin pedrería' },
  { valor: 'cristales', nombre: 'Cristales', detalle: 'Brillantes' },
  { valor: 'perlas', nombre: 'Perlas', detalle: 'Nacaradas' },
  { valor: 'gemas', nombre: 'Gemas', detalle: 'De colores' },
  { valor: 'oro', nombre: 'Esferas', detalle: 'Doradas' },
  { valor: 'mono', nombre: 'Moño', detalle: 'Dorado' },
];

export const DONDE_PEDRERIA: readonly Opcion<DondePedreria>[] = [
  { valor: 'todas', nombre: 'En todas' },
  { valor: 'acento', nombre: 'En las de acento' },
  { valor: 'una', nombre: 'Solo en una' },
];

export const ARREGLOS: readonly Opcion<Arreglo>[] = [
  { valor: 'cuticula', nombre: 'Junto a la cutícula' },
  { valor: 'linea', nombre: 'En línea' },
  { valor: 'punta', nombre: 'En la punta' },
  { valor: 'esparcida', nombre: 'Esparcida' },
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
  color: '#e3b9ab',
  color2: '#f3eee8',
  acabado: 'brillante',
  estilo: 'frances',
  acento: 'ninguno',
  estiloAcento: 'secundario',
  pedreria: 'ninguna',
  dondePedreria: 'todas',
  arreglo: 'cuticula',
};

// ---------- Qué lleva cada dedo ----------

const DEDOS_ACENTO: Record<Exclude<Acento, 'mix'>, readonly Dedo[]> = {
  ninguno: [],
  anular: ['anular'],
  dos: ['medio', 'anular'],
  alternadas: ['indice', 'anular'],
};

/** En "cada una distinta", lo que lleva cada dedo (como el Mix de dibujos del catálogo). */
const MIX: Record<Dedo, EstiloAcento> = {
  pulgar: 'frances',
  indice: 'puntos',
  medio: 'secundario',
  anular: 'flores',
  menique: 'corazones',
};

export function esAcento(d: Diseno, dedo: Dedo): boolean {
  return d.acento === 'mix' || DEDOS_ACENTO[d.acento].includes(dedo);
}

/** Lo que se pinta y se pega en una uña. */
export interface PlanUna {
  estilo: Estilo;
  /** Base. */
  color: string;
  /** Detalles: puntas, dibujos, líneas, vetas. */
  color2: string;
  acabado: Acabado;
  /** Los detalles se ven metálicos (dorado o plata). */
  metalico: boolean;
  pedreria: Pedreria;
  arreglo: Arreglo;
}

const ORO = '#c9a55a';
const PLATA = '#d9d9df';

export function esMetalico(color: string): boolean {
  return COLORES.some((c) => c.valor === color && c.metalico);
}

export function planDe(d: Diseno, dedo: Dedo): PlanUna {
  const acento = esAcento(d, dedo);
  const estiloAcento = d.acento === 'mix' ? MIX[dedo] : d.estiloAcento;

  let plan: PlanUna = {
    estilo: d.estilo,
    color: d.color,
    color2: d.color2,
    acabado: d.acabado,
    metalico: esMetalico(d.color2),
    pedreria: 'ninguna',
    arreglo: d.arreglo,
  };
  if (acento) {
    if (estiloAcento === 'secundario') {
      // Toda la uña en el color secundario; si es dorado o plata, en espejo.
      plan = {
        ...plan,
        estilo: 'liso',
        color: d.color2,
        metalico: false,
        acabado: esMetalico(d.color2) ? 'cromado' : d.acabado,
      };
    } else if (estiloAcento === 'glitter') {
      plan = { ...plan, estilo: 'liso', color: ORO, acabado: 'glitter', metalico: false };
    } else if (estiloAcento === 'cromo') {
      plan = { ...plan, estilo: 'liso', color: PLATA, acabado: 'cromado', metalico: false };
    } else {
      plan = { ...plan, estilo: estiloAcento };
    }
  }

  // Pedrería: "en las de acento" sin acentos elegidos = en el anular.
  const conPedreria =
    d.dondePedreria === 'todas' ||
    (d.dondePedreria === 'una' && dedo === 'anular') ||
    (d.dondePedreria === 'acento' && (d.acento === 'ninguno' ? dedo === 'anular' : acento));
  if (conPedreria) plan.pedreria = d.pedreria;
  return plan;
}

// ---------- Textos ----------

function nombreDe<T extends string>(lista: readonly Opcion<T>[], valor: T): string {
  return lista.find((o) => o.valor === valor)?.nombre ?? valor;
}

export function nombreColor(valor: string): string {
  return COLORES.find((c) => c.valor === valor)?.nombre ?? valor;
}

const LARGO_UNA: Record<Largo, string> = {
  corto: 'Uña corta',
  medio: 'Uña mediana',
  largo: 'Uña larga',
};

/** Partes del diseño para el resumen bajo la vista 3D. */
export function resumen(d: Diseno): { etiqueta: string; valor: string; detalle: string }[] {
  const acento =
    d.acento === 'ninguno' ? '' : `Acento: ${nombreDe(ACENTOS, d.acento).toLowerCase()}`;
  const pedreria = d.pedreria === 'ninguna' ? '' : nombreDe(PEDRERIAS, d.pedreria);
  return [
    { etiqueta: 'Forma', valor: nombreDe(FORMAS, d.forma), detalle: LARGO_UNA[d.largo] },
    {
      etiqueta: 'Colores',
      valor: nombreColor(d.color),
      detalle: `con ${nombreColor(d.color2).toLowerCase()}`,
    },
    {
      etiqueta: 'Estilo',
      valor: nombreDe(ESTILOS, d.estilo),
      detalle: nombreDe(ACABADOS, d.acabado),
    },
    {
      etiqueta: 'Extras',
      valor: pedreria || (acento ? 'Con acento' : 'Sin extras'),
      detalle: acento || (pedreria ? 'Sin acento' : 'Todas iguales'),
    },
  ];
}

/** Texto que llega a Ivonne en los comentarios de la cita (máximo 400 caracteres). */
export function describir(d: Diseno): string {
  const partes = [
    `forma ${nombreDe(FORMAS, d.forma).toLowerCase()}`,
    `largo ${nombreDe(LARGOS, d.largo).toLowerCase()}`,
    `color ${nombreColor(d.color).toLowerCase()} con ${nombreColor(d.color2).toLowerCase()}`,
    `acabado ${nombreDe(ACABADOS, d.acabado).toLowerCase()}`,
    `estilo ${nombreDe(ESTILOS, d.estilo).toLowerCase()}`,
  ];
  if (d.acento === 'mix') partes.push('cada uña con un diseño distinto');
  else if (d.acento !== 'ninguno') {
    const cuales = {
      anular: 'en el anular',
      dos: 'en medio y anular',
      alternadas: 'en índice y anular',
    }[d.acento];
    partes.push(`acento ${cuales}: ${nombreDe(ESTILOS_ACENTO, d.estiloAcento).toLowerCase()}`);
  }
  if (d.pedreria !== 'ninguna') {
    const donde = { todas: 'en todas', acento: 'en las de acento', una: 'en el anular' }[
      d.dondePedreria
    ];
    const arreglo = nombreDe(ARREGLOS, d.arreglo).toLowerCase();
    partes.push(`pedrería: ${nombreDe(PEDRERIAS, d.pedreria).toLowerCase()} ${donde}, ${arreglo}`);
  }
  return `Diseño del probador: ${partes.join(', ')}.`.slice(0, 400);
}

/** Lee un diseño guardado o compartido; lo que no existe toma el valor inicial. */
export function leerDiseno(datos: Record<string, unknown>): Diseno {
  const elegir = <T extends string>(lista: readonly Opcion<T>[], v: unknown, def: T): T =>
    lista.some((o) => o.valor === v) ? (v as T) : def;
  const color = (v: unknown, def: string) =>
    COLORES.some((c) => c.valor === v) ? (v as string) : def;
  const i = DISENO_INICIAL;
  return {
    forma: elegir(FORMAS, datos['forma'], i.forma),
    largo: elegir(LARGOS, datos['largo'], i.largo),
    color: color(datos['color'], i.color),
    color2: color(datos['color2'], i.color2),
    acabado: elegir(ACABADOS, datos['acabado'], i.acabado),
    estilo: elegir(ESTILOS, datos['estilo'], i.estilo),
    acento: elegir(ACENTOS, datos['acento'], i.acento),
    estiloAcento: elegir(ESTILOS_ACENTO, datos['estiloAcento'], i.estiloAcento),
    pedreria: elegir(PEDRERIAS, datos['pedreria'], i.pedreria),
    dondePedreria: elegir(DONDE_PEDRERIA, datos['dondePedreria'], i.dondePedreria),
    arreglo: elegir(ARREGLOS, datos['arreglo'], i.arreglo),
  };
}

// ---------- De paso a la agenda ----------

/** Lo que el probador deja para la agenda (en sessionStorage). */
export interface ParaAgenda {
  diseno: Diseno;
  descripcion: string;
  /** Foto de la vista 3D (data URL), si se pudo tomar. */
  imagen: string | null;
}

/** Lee lo que dejó el probador; acepta el formato viejo (solo el texto). */
export function leerParaAgenda(texto: string | null): ParaAgenda | null {
  if (!texto) return null;
  try {
    const datos = JSON.parse(texto) as Partial<ParaAgenda> | null;
    if (!datos || typeof datos !== 'object' || !datos.diseno) return null;
    const diseno = leerDiseno(datos.diseno as unknown as Record<string, unknown>);
    const imagen =
      typeof datos.imagen === 'string' && /^data:image\/(webp|png);base64,/.test(datos.imagen)
        ? datos.imagen
        : null;
    return { diseno, descripcion: describir(diseno), imagen };
  } catch {
    return null;
  }
}

// ---------- Inspirados en el catálogo ----------

export interface Inspiracion {
  /** Código del diseño en el catálogo (NI-06). */
  id: string;
  diseno: Diseno;
}

const color = (nombre: string) => COLORES.find((x) => x.nombre === nombre)!.valor;
const desde = (cambios: Partial<Diseno>): Diseno => ({ ...DISENO_INICIAL, ...cambios });

/** Versiones aproximadas de trabajos reales de Ivonne, para empezar desde ahí. */
export const INSPIRACIONES: readonly Inspiracion[] = [
  {
    id: 'NI-10',
    diseno: desde({
      forma: 'cuadrada',
      color: color('Rosa ballet'),
      color2: color('Blanco leche'),
    }),
  },
  { id: 'NI-06', diseno: desde({ color: color('Nude rosado'), color2: color('Negro') }) },
  {
    id: 'NI-21',
    diseno: desde({ color: color('Nude rosado'), color2: color('Dorado'), estilo: 'linea' }),
  },
  {
    id: 'NI-02',
    diseno: desde({
      forma: 'cuadrada',
      color: color('Vino'),
      color2: color('Beige'),
      estilo: 'liso',
      acento: 'anular',
      estiloAcento: 'secundario',
      pedreria: 'mono',
      dondePedreria: 'acento',
    }),
  },
  {
    id: 'NI-28',
    diseno: desde({
      color: color('Beige'),
      color2: color('Blanco leche'),
      estilo: 'liso',
      acento: 'dos',
      estiloAcento: 'estrellas',
    }),
  },
  {
    id: 'NI-16',
    diseno: desde({
      color: color('Rosa chicle'),
      color2: color('Blanco leche'),
      estilo: 'liso',
      acento: 'dos',
      estiloAcento: 'flores',
    }),
  },
  {
    id: 'NI-34',
    diseno: desde({
      color: color('Nude rosado'),
      color2: color('Negro'),
      estilo: 'puntos',
      pedreria: 'gemas',
      arreglo: 'esparcida',
    }),
  },
  {
    id: 'NI-32',
    diseno: desde({ color: color('Gris humo'), color2: color('Dorado'), estilo: 'marco' }),
  },
  {
    id: 'NI-08',
    diseno: desde({
      forma: 'cuadrada',
      color: color('Plata'),
      acabado: 'glitter',
      estilo: 'liso',
      pedreria: 'perlas',
    }),
  },
  {
    id: 'NI-18',
    diseno: desde({
      color: color('Rosa ballet'),
      color2: color('Fucsia'),
      acento: 'dos',
      estiloAcento: 'corazones',
    }),
  },
  {
    id: 'NI-04',
    diseno: desde({
      largo: 'largo',
      color: color('Rosa ballet'),
      acabado: 'aurora',
      estilo: 'liso',
    }),
  },
  {
    id: 'NI-22',
    diseno: desde({
      forma: 'redonda',
      largo: 'corto',
      color: color('Azul rey'),
      acabado: 'cromado',
      estilo: 'liso',
    }),
  },
  {
    id: 'NI-31',
    diseno: desde({
      color: color('Rosa ballet'),
      acabado: 'glitter',
      estilo: 'liso',
      pedreria: 'mono',
    }),
  },
  {
    id: 'NI-36',
    diseno: desde({ color: color('Nude rosado'), color2: color('Rosa chicle'), acento: 'mix' }),
  },
  {
    id: 'NI-27',
    diseno: desde({
      color: color('Azul cielo'),
      color2: color('Negro'),
      estilo: 'puntos',
      acento: 'alternadas',
      estiloAcento: 'rayas',
    }),
  },
  {
    id: 'NI-17',
    diseno: desde({
      forma: 'cuadrada',
      color: color('Rosa ballet'),
      color2: color('Amarillo pastel'),
    }),
  },
  { id: 'NI-20', diseno: desde({ color: color('Blanco leche'), estilo: 'liso' }) },
  {
    id: 'NI-25',
    diseno: desde({
      color: color('Durazno'),
      color2: color('Blanco leche'),
      estilo: 'rayas',
      acento: 'alternadas',
      estiloAcento: 'cromo',
      pedreria: 'perlas',
      dondePedreria: 'acento',
    }),
  },
  {
    id: 'NI-14',
    diseno: desde({
      color2: color('Blanco leche'),
      pedreria: 'oro',
      dondePedreria: 'todas',
      arreglo: 'linea',
    }),
  },
  {
    id: 'NI-35',
    diseno: desde({
      color: color('Nude rosado'),
      color2: color('Negro'),
      estilo: 'puntos',
      pedreria: 'gemas',
    }),
  },
  {
    id: 'NI-29',
    diseno: desde({
      color: color('Rosa ballet'),
      color2: color('Blanco leche'),
      acento: 'alternadas',
      estiloAcento: 'linea',
      pedreria: 'mono',
      dondePedreria: 'acento',
    }),
  },
  { id: 'NI-05', diseno: desde({ color: color('Nude rosado'), estilo: 'liso' }) },
  {
    id: 'NI-12',
    diseno: desde({
      color: color('Nude rosado'),
      color2: color('Negro'),
      estilo: 'puntos',
      acento: 'dos',
      estiloAcento: 'flores',
      pedreria: 'oro',
      dondePedreria: 'acento',
    }),
  },
  {
    id: 'NI-13',
    diseno: desde({
      forma: 'cuadrada',
      color: color('Rosa ballet'),
      color2: color('Dorado'),
      acabado: 'glitter',
    }),
  },
  {
    id: 'NI-26',
    diseno: desde({
      color: color('Nude rosado'),
      color2: color('Dorado'),
      estilo: 'liso',
      acento: 'alternadas',
      estiloAcento: 'glitter',
      pedreria: 'oro',
      arreglo: 'esparcida',
    }),
  },
  {
    id: 'NI-11',
    diseno: desde({
      forma: 'cuadrada',
      color: color('Rosa ballet'),
      color2: color('Rojo clásico'),
      acabado: 'glitter',
      estilo: 'liso',
      acento: 'dos',
      estiloAcento: 'corazones',
      pedreria: 'mono',
      dondePedreria: 'una',
    }),
  },
  {
    id: 'NI-03',
    diseno: desde({
      forma: 'cuadrada',
      largo: 'largo',
      color: color('Nude rosado'),
      color2: color('Rosa chicle'),
      estilo: 'estrellas',
      acento: 'alternadas',
      estiloAcento: 'cromo',
    }),
  },
  {
    id: 'NI-23',
    diseno: desde({
      color: color('Rojo clásico'),
      color2: color('Blanco leche'),
      estilo: 'puntos',
      acento: 'dos',
      estiloAcento: 'glitter',
    }),
  },
  {
    id: 'NI-33',
    diseno: desde({
      color: color('Rosa ballet'),
      color2: color('Dorado'),
      estilo: 'linea',
      pedreria: 'cristales',
      arreglo: 'esparcida',
    }),
  },
  {
    id: 'NI-01',
    diseno: desde({
      forma: 'cuadrada',
      largo: 'corto',
      color: color('Nude rosado'),
      color2: color('Fucsia'),
      acento: 'anular',
      estiloAcento: 'puntos',
    }),
  },
  {
    id: 'NI-09',
    diseno: desde({
      color: color('Azul rey'),
      color2: color('Plata'),
      estilo: 'liso',
      acento: 'alternadas',
      estiloAcento: 'estrellas',
    }),
  },
  {
    id: 'NI-19',
    diseno: desde({
      color: color('Nude rosado'),
      color2: color('Negro'),
      estilo: 'liso',
      acento: 'alternadas',
      estiloAcento: 'puntos',
      pedreria: 'cristales',
      dondePedreria: 'una',
    }),
  },
  {
    id: 'NI-30',
    diseno: desde({
      forma: 'redonda',
      largo: 'corto',
      color: color('Nude rosado'),
      color2: color('Dorado'),
      estilo: 'linea',
      acento: 'alternadas',
      estiloAcento: 'rayas',
    }),
  },
  {
    id: 'NI-24',
    diseno: desde({
      forma: 'redonda',
      largo: 'corto',
      color: color('Verde olivo'),
      color2: color('Blanco leche'),
      estilo: 'estrellas',
    }),
  },
  {
    id: 'NI-15',
    diseno: desde({ color: color('Blanco leche'), color2: color('Negro'), estilo: 'puntos' }),
  },
  {
    id: 'NI-07',
    diseno: desde({
      color: color('Rosa ballet'),
      color2: color('Blanco leche'),
      estilo: 'liso',
      acento: 'dos',
      estiloAcento: 'puntos',
    }),
  },
];

// ---------- Cualquier diseño del catálogo ----------

/** Palabras de los títulos y descripciones del catálogo → opciones del probador. */
const PALABRAS_COLOR: readonly (readonly [RegExp, string])[] = [
  [/rosa chicle|chicle/, 'Rosa chicle'],
  [/rosa fucsia|fucsia|magenta/, 'Fucsia'],
  [/coral/, 'Coral'],
  [/vino|guinda|borgo/, 'Vino'],
  [/rojo|roja/, 'Rojo clásico'],
  [/lila|morad|lavanda/, 'Lila'],
  [/azul cielo|celeste|azul bebe/, 'Azul cielo'],
  [/azul|marino/, 'Azul rey'],
  [/verde olivo|olivo|militar/, 'Verde olivo'],
  [/verde|menta|salvia/, 'Verde salvia'],
  [/amarill/, 'Amarillo pastel'],
  [/gris/, 'Gris humo'],
  [/chocolate|cafe|marron/, 'Chocolate'],
  [/negr/, 'Negro'],
  [/durazno|melocot/, 'Durazno'],
  [/beige|arena/, 'Beige'],
  [/nude|natural/, 'Nude rosado'],
  [/blanc/, 'Blanco leche'],
  [/rosa|rosad/, 'Rosa ballet'],
  [/dorad|\boro\b/, 'Dorado'],
  [/platead|\bplata/, 'Plata'],
];

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Versión aproximada de un diseño a partir de su título y su descripción, para los
 * diseños nuevos del catálogo que aún no tienen la suya en INSPIRACIONES.
 */
export function disenoDesdeTexto(texto: string): Diseno {
  const t = normalizar(texto);
  const hay = (re: RegExp) => re.test(t);
  const corto = hay(/\bcort/);

  const forma: Forma = hay(/stiletto|puntiagud/)
    ? 'stiletto'
    : hay(/bailarina|coffin/)
      ? 'bailarina'
      : hay(/cuadrad/)
        ? 'cuadrada'
        : hay(/almendr/)
          ? 'almendra'
          : corto || hay(/redond/)
            ? 'redonda'
            : 'almendra';
  const largo: Largo = corto ? 'corto' : hay(/\blarg/) ? 'largo' : 'medio';

  // Colores en el orden en que aparecen ("verde olivo" no cuenta también como "verde").
  const encontrados: { i: number; fin: number; valor: string }[] = [];
  for (const [re, nombre] of PALABRAS_COLOR) {
    for (const m of t.matchAll(new RegExp(re.source, 'g'))) {
      const i = m.index;
      const fin = i + m[0].length;
      if (encontrados.some((e) => i < e.fin && fin > e.i)) continue;
      encontrados.push({ i, fin, valor: color(nombre) });
    }
  }
  encontrados.sort((a, b) => a.i - b.i);
  const unicos = (lista: typeof encontrados) =>
    lista.map((e) => e.valor).filter((v, i, l) => l.indexOf(v) === i);

  // En un francés, lo que va después de "puntas" es el color de la punta y la base es nude.
  const punta = t.search(/puntas|frances/);
  const antes = punta < 0 ? unicos(encontrados) : unicos(encontrados.filter((e) => e.i < punta));
  const despues = punta < 0 ? [] : unicos(encontrados.filter((e) => e.i > punta));
  const todos = unicos(encontrados);
  const base =
    punta >= 0
      ? (antes.find((v) => !esMetalico(v) && v !== despues[0]) ?? color('Nude rosado'))
      : (todos.find((v) => !esMetalico(v)) ?? todos[0] ?? DISENO_INICIAL.color);
  const color2 =
    [...despues, ...todos].find((v) => v !== base) ??
    (base === color('Blanco leche') ? color('Nude rosado') : color('Blanco leche'));

  const estilo: Estilo = hay(/frances fino|linea dorada|linea fina/)
    ? 'linea'
    : hay(/frances|puntas/)
      ? 'frances'
      : hay(/lunar|puntos/)
        ? 'puntos'
        : hay(/estrella/)
          ? 'estrellas'
          : hay(/corazon/)
            ? 'corazones'
            : hay(/\bflor/)
              ? 'flores'
              : hay(/rayas|lineas/)
                ? 'rayas'
                : hay(/marmol/)
                  ? 'marmol'
                  : hay(/ombre|degradad|baby boomer/)
                    ? 'ombre'
                    : hay(/marco|borde/)
                      ? 'marco'
                      : 'liso';

  const acabado: Acabado = hay(/iridiscen|tornasol|aurora|perlad|nacarad/)
    ? 'aurora'
    : hay(/cromad|metalic|espejo/)
      ? 'cromado'
      : hay(/glitter|brillo|destell|escarcha/)
        ? 'glitter'
        : hay(/\bmate\b/)
          ? 'mate'
          : 'brillante';

  const pedreria: Pedreria = hay(/mono/)
    ? 'mono'
    : hay(/perla/)
      ? 'perlas'
      : hay(/gema/)
        ? 'gemas'
        : hay(/piedra|cristal|strass/)
          ? 'cristales'
          : hay(/esfera|relieve.*dorad|dije/)
            ? 'oro'
            : 'ninguna';

  const acento: Acento = hay(/cada una|distinto en cada/)
    ? 'mix'
    : hay(/dos de ellas/)
      ? 'dos'
      : hay(/una de ellas|una sola/)
        ? 'anular'
        : 'ninguno';

  return {
    ...DISENO_INICIAL,
    forma,
    largo,
    color: base,
    color2,
    acabado,
    estilo: acento === 'ninguno' ? estilo : 'liso',
    acento,
    estiloAcento:
      acento === 'ninguno' || acento === 'mix'
        ? 'secundario'
        : estilo === 'liso'
          ? 'secundario'
          : estilo,
    pedreria,
    dondePedreria:
      acento !== 'ninguno' && acento !== 'mix' && pedreria !== 'ninguna' ? 'acento' : 'todas',
  };
}

/** El diseño 3D de cualquier trabajo del catálogo: el hecho a mano o, si no hay, uno aproximado. */
export function disenoDeTrabajo(t: { id: string; titulo: string; alt: string }): Diseno {
  const id = t.id.toUpperCase();
  return (
    INSPIRACIONES.find((i) => i.id === id)?.diseno ?? disenoDesdeTexto(`${t.alt}. ${t.titulo}`)
  );
}
