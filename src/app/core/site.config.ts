/**
 * Configuración central de Nails by Ivonne.
 *
 * Aquí se editan los datos del negocio, los textos principales y el SEO.
 * Los campos vacíos ('' o []) no se muestran en la página ni en los datos
 * para Google: completa solo lo que quieras publicar.
 */

export interface Horario {
  /** Texto visible, p. ej. 'Lunes a viernes'. */
  dias: string;
  /** Texto visible, p. ej. '10:00 – 19:00'. */
  horas: string;
  /** Formato schema.org para Google, p. ej. 'Mo-Fr 10:00-19:00'. Opcional. */
  schema?: string;
}

export interface Direccion {
  calle: string;
  colonia: string;
  ciudad: string;
  estado: string;
  codigoPostal: string;
  pais: string;
}

export interface SiteConfig {
  name: string;
  url: string;
  locale: string;
  defaultDescription: string;
  defaultImage: string;
  /** Ruta de la API (CakePHP) en el mismo dominio. En desarrollo la atiende el proxy de Angular. */
  api: string;
  /** Diseños que se usan como foto fija; si alguno se oculta, se elige otro. */
  fotos: {
    /** Foto principal y secundaria de la portada. */
    portada: [string, string];
    experiencia: string;
  };
  contacto: {
    /**
     * WhatsApp en formato internacional, solo dígitos y sin '+':
     * código de país + número. EE. UU.: '1' + 10 dígitos, p. ej. '13855221123'; México: '52' + 10 dígitos.
     */
    whatsapp: string;
    /** Usuario de Instagram sin '@', p. ej. 'nails_byivonne'. */
    instagram: string;
    /** Usuario de TikTok sin '@'. */
    tiktok: string;
    direccion: Direccion;
    /** Enlace de Google Maps a la ubicación. Opcional. */
    mapsUrl: string;
    horarios: Horario[];
  };
  /**
   * Agenda de la página. No es un sistema de reservas: la clienta elige día y
   * hora y se arma un WhatsApp para que Ivonne confirme.
   */
  agenda: {
    /**
     * Zona horaria del estudio. "Hoy" y la anticipación se calculan con esta
     * hora, no con la del dispositivo de la clienta.
     */
    zonaHoraria: string;
    /**
     * Horas de inicio de cita por día, en formato 24 h ('14:00').
     * Clave: 0 domingo, 1 lunes … 6 sábado. Un día sin horas no se atiende.
     */
    horas: Partial<Record<number, string[]>>;
    /** Cuántas semanas se muestran. */
    semanas: number;
    /** Minutos mínimos de anticipación para ofrecer una hora del mismo día. */
    anticipacionMinutos: number;
    /** Minutos que dura una cita: dos que empiezan con menos diferencia se enciman. */
    duracionMinutos: number;
  };
  /** `tituloEnfasis` son las palabras del título que van escritas a mano, como la firma. */
  textos: {
    hero: { etiqueta: string; titulo: string; tituloEnfasis: string; texto: string };
    catalogo: { titulo: string; texto: string; textoElegir: string };
    experiencia: {
      titulo: string;
      tituloEnfasis: string;
      texto: string;
      puntos: { titulo: string; texto: string }[];
    };
    agenda: {
      titulo: string;
      tituloEnfasis: string;
      /** Texto y aviso cuando la cita se aparta en la página. */
      texto: string;
      aviso: string;
      /** Si la API no responde, la agenda solo arma un WhatsApp. */
      textoWhatsapp: string;
      avisoWhatsapp: string;
    };
    contacto: { titulo: string; tituloEnfasis: string; texto: string; textoSinWhatsapp: string };
    whatsapp: {
      /** Mensaje general para consultar una cita. */
      consulta: string;
      /** Mensaje para un diseño; {titulo}, {id} y {url} se reemplazan. */
      diseno: string;
    };
  };
}

export const SITE: SiteConfig = {
  name: 'Nails by Ivonne',
  // TODO: reemplazar por el dominio definitivo (sin "/" al final).
  url: 'https://nails-ivonne.vercel.app',
  locale: 'es_MX',
  defaultDescription:
    'Nails by Ivonne, salón de uñas en Guadalajara: desde un nude impecable hasta arte, brillo y dorado. Mira el catálogo de trabajos reales y agenda tu cita.',
  // Imagen para compartir en redes (1200×630).
  defaultImage: '/brand/og-nails-by-ivonne.jpg',
  api: '/api',

  fotos: {
    portada: ['NI-16', 'NI-29'],
    experiencia: 'NI-10',
  },

  contacto: {
    whatsapp: '13855221123',
    instagram: 'nails_byivonne',
    tiktok: 'nails_byivonne',
    direccion: {
      calle: '', // TODO
      colonia: '',
      ciudad: 'Guadalajara',
      estado: 'Jalisco',
      codigoPostal: '',
      pais: 'MX',
    },
    mapsUrl: '',
    horarios: [
      { dias: 'Lunes a viernes', horas: '2:00 a 8:00 p. m.', schema: 'Mo-Fr 14:00-20:00' },
      { dias: 'Sábado', horas: '9:00 a. m. a 8:00 p. m.', schema: 'Sa 09:00-20:00' },
      { dias: 'Domingo', horas: 'Cerrado' },
    ],
  },

  agenda: {
    // El estudio está en Guadalajara.
    zonaHoraria: 'America/Mexico_City',
    // Citas cada 2 horas desde que abre y hasta la hora de cierre, si cae en ese ritmo.
    horas: {
      1: ['14:00', '16:00', '18:00', '20:00'],
      2: ['14:00', '16:00', '18:00', '20:00'],
      3: ['14:00', '16:00', '18:00', '20:00'],
      4: ['14:00', '16:00', '18:00', '20:00'],
      5: ['14:00', '16:00', '18:00', '20:00'],
      6: ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00'],
    },
    semanas: 2,
    anticipacionMinutos: 60,
    duracionMinutos: 120,
  },

  /** `tituloEnfasis` son las palabras del título que van escritas a mano, como la firma. */
  textos: {
    hero: {
      etiqueta: 'Salón de uñas en Guadalajara',
      titulo: 'Un diseño para cada',
      tituloEnfasis: 'versión de ti',
      texto:
        'Del nude más limpio al detalle que todas notan. Encuentra inspiración en trabajos reales y elige el estilo que va contigo.',
    },
    catalogo: {
      titulo: 'Catálogo de diseños',
      texto:
        'Trabajos reales de Ivonne. Toca una foto para verla en grande, o “3D” para girar las uñas.',
      textoElegir: 'Con “Elegir” la agregas a tu cita.',
    },
    experiencia: {
      titulo: 'Cada detalle,',
      tituloEnfasis: 'pensado para ti',
      texto: 'Desde la forma hasta el último detalle, el diseño se adapta a ti.',
      puntos: [
        {
          titulo: 'Tu idea es el punto de partida',
          texto: 'Trae una referencia o elige del catálogo. Lo platicamos y lo adaptamos a ti.',
        },
        {
          titulo: 'Detalle que se nota de cerca',
          texto: 'Líneas finas, relieves, brillo o un acabado limpio, cuidados uña por uña.',
        },
        {
          titulo: 'Un rato para ti',
          texto: 'Una cita tranquila, a tu ritmo, para salir sintiéndote tú.',
        },
      ],
    },
    agenda: {
      titulo: 'Agenda',
      tituloEnfasis: 'tu cita',
      texto: 'Elige día y hora. Tu horario queda apartado e Ivonne te confirma por WhatsApp.',
      aviso: '¿Necesitas cambiarla después? Escríbele a Ivonne.',
      textoWhatsapp:
        'Elige día y hora, y se arma un mensaje de WhatsApp para Ivonne con todo listo.',
      avisoWhatsapp:
        'Es una solicitud: Ivonne te responde por WhatsApp para confirmar si el horario está libre.',
    },
    contacto: {
      titulo: 'Tu próximo diseño',
      tituloEnfasis: 'empieza aquí',
      texto:
        '¿Tienes una idea especial o alguna duda? Escríbele directo a Ivonne. Si ya sabes qué día te acomoda, usa la agenda.',
      textoSinWhatsapp:
        'Explora el catálogo, guarda los diseños que más te gusten y compártelos al consultar tu cita.',
    },
    whatsapp: {
      consulta: 'Hola, Ivonne. Me gustaría consultar disponibilidad para una cita de uñas.',
      diseno:
        'Hola, Ivonne. Vi el diseño “{titulo}” ({id}) en tu página y me gustaría algo similar. ¿Me compartes información para una cita?\n{url}',
    },
  },
};
