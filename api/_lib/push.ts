import webpush from 'web-push';
import type { Db } from './db';

/**
 * Manda notificaciones (Web Push) a los dispositivos donde Ivonne activó los avisos.
 *
 * El contenido usa el formato que entiende el service worker de Angular (ngsw): al tocar
 * la notificación abre (o enfoca) el panel en la URL indicada.
 *
 * Nunca lanza excepciones: un aviso que no sale no debe impedir, por ejemplo, que una
 * clienta aparte su cita. Los errores quedan en el log.
 */
export interface Notificacion {
  notification: {
    title: string;
    body: string;
    icon: string;
    badge: string;
    tag: string;
    renotify: boolean;
    lang: string;
    data: { onActionClick: { default: { operation: string; url: string } } };
  };
}

export interface Resultado {
  enviadas: number;
  fallidas: number;
  borradas: number;
}

interface Suscripcion {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Envía un aviso; responde el código HTTP del servicio de push. Se reemplaza en las pruebas. */
export type Enviar = (s: Suscripcion, payload: string) => Promise<number>;

export function clavesPush(): { publica: string; privada: string; sujeto: string } | null {
  const publica = process.env['PUSH_PUBLIC_KEY'];
  const privada = process.env['PUSH_PRIVATE_KEY'];
  if (!publica || !privada) return null;
  return { publica, privada, sujeto: process.env['PUSH_SUBJECT'] || 'https://nails-ivonne.vercel.app' };
}

const enviarWebPush: Enviar = async (s, payload) => {
  const claves = clavesPush();
  if (!claves) throw new Error('Sin claves VAPID');
  try {
    const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
      TTL: 60 * 60 * 24,
      urgency: 'high',
      timeout: 5000,
      vapidDetails: { subject: claves.sujeto, publicKey: claves.publica, privateKey: claves.privada },
    });
    return r.statusCode;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status) return status;
    throw e;
  }
};

let enviar: Enviar = enviarWebPush;
let configuradoEnPruebas: boolean | null = null;

/** Para pruebas. */
export function usarEnvio(e: Enviar | null): void {
  enviar = e ?? enviarWebPush;
  configuradoEnPruebas = e ? true : null;
}

export function pushConfigurado(): boolean {
  return configuradoEnPruebas ?? clavesPush() !== null;
}

export function notificacion(titulo: string, cuerpo: string, url: string, etiqueta: string): Notificacion {
  return {
    notification: {
      title: titulo,
      body: cuerpo,
      icon: '/brand/app/panel-192.png',
      badge: '/brand/app/insignia-96.png',
      tag: etiqueta,
      renotify: true,
      lang: 'es-MX',
      data: { onActionClick: { default: { operation: 'navigateLastFocusedOrOpen', url } } },
    },
  };
}

/** A todos los dispositivos de todas las cuentas del panel. */
export async function avisarATodos(db: Db, n: Notificacion): Promise<Resultado> {
  return mandar(db, await db.query<Suscripcion>('select endpoint, p256dh, auth from push_suscripciones'), n);
}

export async function avisarAUsuario(db: Db, usuarioId: number, n: Notificacion): Promise<Resultado> {
  return mandar(
    db,
    await db.query<Suscripcion>('select endpoint, p256dh, auth from push_suscripciones where usuario_id = $1', [
      usuarioId,
    ]),
    n,
  );
}

/**
 * Los dispositivos que el servicio de push da por perdidos (404/410: desinstalaron la app,
 * quitaron el permiso) se borran para no seguir intentando.
 */
async function mandar(db: Db, destinos: Suscripcion[], n: Notificacion): Promise<Resultado> {
  const r: Resultado = { enviadas: 0, fallidas: 0, borradas: 0 };
  if (!pushConfigurado() || destinos.length === 0) return r;
  const payload = JSON.stringify(n);

  await Promise.all(
    destinos.map(async (s) => {
      try {
        const status = await enviar(s, payload);
        if (status >= 200 && status < 300) {
          r.enviadas++;
          return;
        }
        r.fallidas++;
        if (status === 404 || status === 410) {
          const borradas = await db.query('delete from push_suscripciones where endpoint = $1 returning id', [
            s.endpoint,
          ]);
          r.borradas += borradas.length;
        } else {
          console.warn(`Push: no se entregó un aviso (HTTP ${status}).`);
        }
      } catch (e) {
        r.fallidas++;
        console.error('Push: error al enviar:', e instanceof Error ? e.message : e);
      }
    }),
  );
  return r;
}
