# Nails by Ivonne

Sitio web de Nails by Ivonne (salón de uñas en Guadalajara) hecho con Angular 22 y **prerenderizado (SSG)**: la página se
genera como HTML estático con su SEO incluido.

Está publicado en **https://nails-ivonne.vercel.app** (Vercel, plan gratis). La API son funciones
de Vercel en TypeScript ([`api/`](api/)) con una base **Postgres en Neon** y las fotos del panel en
**Vercel Blob**: el catálogo, las citas y la cuenta de Ivonne viven en la base y el sitio los lee de
`/api` (ver [Catálogo](#catálogo)). No hace falta comprar dominio ni hosting.

## Requisitos

- Node.js 24 LTS (`nvm use` toma la versión de `.nvmrc`)

## Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Servidor de desarrollo en http://localhost:4200; `/api` va a la API local |
| `npm run api` | API local en el puerto 8765, con su propia base (no toca producción) |
| `npm run build` | Descarga el catálogo y genera el sitio en `dist/nails-ivonne/browser` |
| `npx ng test` | Pruebas del sitio |
| `npm run test:api` | Pruebas de la API (con un Postgres en memoria) |
| `npm run db -- <acción>` | Administra la base de producción (ver [Base de datos](#base-de-datos)) |
| `npm run iconos` | Vuelve a generar los íconos (apps, iPhone, pestaña) y la imagen para compartir desde los SVG de `public/brand` |
| `npm run fotos -- "<archivo>" ni-37` | Genera las copias WebP y la vista previa JPEG de una foto nueva (macOS) |

## Datos del negocio y textos

Todo está en **`src/app/core/site.config.ts`**:

- `contacto.whatsapp`: número internacional, solo dígitos (EE. UU.: `1` + 10 dígitos; México: `52` + 10 dígitos).
  Mientras esté vacío no se muestra ningún enlace de WhatsApp.
- `contacto.instagram` y `contacto.tiktok`: usuario sin `@`.
- `contacto.direccion`, `contacto.mapsUrl`, `contacto.horarios`: se muestran solo si se llenan.
- `agenda`: zona horaria del estudio (`America/Mexico_City`, Guadalajara), horas de inicio de
  cita por día (`0` domingo … `6` sábado; un día sin horas no se atiende), semanas visibles y
  anticipación mínima para el mismo día. "Hoy" se calcula con la hora de Guadalajara, no con la
  del celular de la clienta.
- `textos`: titulares y textos de cada sección y los mensajes de WhatsApp.
- `url`: dominio definitivo (también en `public/robots.txt`; `public/sitemap.xml` se genera
  al compilar). Los enlaces que llegan por WhatsApp usan este dominio.

## Agenda y selección de diseños

- En el catálogo, el visor y la página de cada diseño hay un botón **+ / Elegir para mi
  cita**. Lo elegido se guarda en el navegador de la clienta y aparece en la sección **Agenda**.
- La agenda pide a la API los horarios libres (`/api/agenda/disponibilidad`): no ofrece las horas
  ya apartadas ni las que Ivonne bloqueó, y "hoy" se calcula con la hora de Guadalajara.
- **Cada cita dura 2 horas** (`duracionMinutos`). Una cita a las 3:00 también quita de la página
  las 2:00 y las 4:00, porque se encimarían.
- **Un mismo WhatsApp puede tener hasta 2 citas por venir** (`MAX_CITAS_POR_WHATSAPP` en
  `api/_lib/rutas/publico.ts`). Las que agrega Ivonne desde el panel no tienen ese límite.
- La clienta elige día y hora, escribe su nombre y su WhatsApp y toca **Apartar mi cita**: la cita
  se guarda como *pendiente* y ese horario deja de ofrecerse. En la confirmación puede avisarle a
  Ivonne por WhatsApp con un mensaje ya armado (incluye el número de solicitud y los diseños).
  Su nombre y WhatsApp se recuerdan en ese navegador para la siguiente vez. También puede tocar
  **Agregar a mi calendario**: en iPhone y Mac es un archivo `.ics` de la API
  (`/api/agenda/cita.ics`) y en los demás, Google Calendar.
- Un WhatsApp de 10 dígitos se toma como de México (+52); para otro país se escribe con `+`.
- **Si la API no responde**, la agenda funciona como antes: arma un WhatsApp para Ivonne y no
  aparta nada.
- WhatsApp no permite adjuntar fotos desde un enlace, así que los mensajes incluyen la dirección
  de cada diseño (`/disenos/ni-25`). WhatsApp muestra la foto como vista previa del enlace.
- Si `contacto.whatsapp` queda vacío, la agenda y los botones de elegir se ocultan.

## Catálogo

Los diseños están en Postgres (tabla `trabajos`) y la API los entrega en `GET /api/catalogo`.

- **Al compilar**, `scripts/catalogo.ts` guarda el catálogo en `src/app/data/catalogo.json`
  (se sube a git). Con esa copia se prerenderiza una página por diseño, con su SEO y su vista
  previa para WhatsApp, y es lo primero que ve la clienta.
  - En Vercel lo lee directo de la base. Si no puede, el build falla en lugar de salir con un
    catálogo viejo.
  - En tu computadora lo pide a la API local (`npm run api`, o la que diga `API_URL`). Si no
    responde se usa la copia guardada.
- **En el navegador**, `CatalogoService` pide el catálogo fresco a `/api/catalogo` después
  del primer render. Lo que se agregue u oculte en la base aparece **sin volver a compilar**.
- **Un diseño nuevo** no tiene página prerenderizada. `vercel.json` manda `/disenos/ni-37` a la
  API, que devuelve el sitio con el título y la foto del diseño en las meta tags (WhatsApp y
  Google no ejecutan JavaScript). Lo mismo con `/sitemap.xml`, que incluye todos los diseños
  visibles.
- **Las fotos que sube Ivonne** se guardan en Vercel Blob (`trabajos/web/` y `trabajos/og/`):
  su `imagen.base` es una URL completa. Las del repositorio siguen en `/images/trabajos`.
- **Un diseño oculto** que todavía tiene página prerenderizada pasa a la página 404 en cuanto
  llega el catálogo fresco. Desaparece del todo con el siguiente build.

La portada y la foto de "Experiencia" se eligen por código en `SITE.fotos`
(`site.config.ts`). Si alguno se oculta, se usa otro diseño.

## Panel de Ivonne (`/admin`)

Desde el celular o la computadora, Ivonne:

- **ve su agenda por semana** (pestaña *Agenda*, la primera): las citas de cada día con el
  WhatsApp de la clienta, los diseños que eligió y su comentario. La pestaña muestra cuántas hay
  por confirmar;
- **confirma o cancela** cada cita y le avisa a la clienta por WhatsApp con el mensaje ya escrito;
- **cambia una cita de día u hora** sin perder los diseños, las fotos ni los comentarios. Si
  estaba cancelada, queda confirmada;
- **les recuerda su cita a las clientas**: arriba de la agenda salen las confirmadas de mañana
  (el sábado, las del lunes) con el WhatsApp ya escrito, y el panel anota a quién ya le escribió;
- **agrega citas** que le llegaron por otro lado (a cualquier hora) y **bloquea** un día o una
  hora: deja de ofrecerse en la página, sin cancelar lo que ya estaba. Si una cita se encima con
  otra o cae en algo bloqueado, el panel pregunta antes de guardarla (a la misma hora nunca se puede);
- **agrega diseños** con una foto de la galería o la cámara. El navegador la reduce antes de
  subirla y el servidor genera las WebP y la vista previa para WhatsApp. El diseño nuevo recibe
  el siguiente código (`NI-37`) y aparece primero;
- **muestra u oculta** cada diseño, lo marca como **destacado** y **cambia el orden**;
- **edita** título, descripción y categoría, o **borra** un diseño. Si está en alguna cita no se
  borra: solo se oculta del sitio, para no perder qué eligió la clienta.

Los cambios se ven en el sitio al recargar, sin compilar.

- La cuenta se crea con `npm run db -- usuario <correo> "<nombre>"`; la contraseña se pide sin
  mostrarse. El mismo comando cambia la contraseña de una cuenta que ya existe.
- La sesión dura 30 días sin actividad. Después de 5 intentos fallidos hay que esperar 15 minutos.
- El panel no se prerenderiza, no se indexa (`noindex` y `robots.txt`) y su código solo lo
  descarga quien entra a `/admin`.

`npm run fotos` sigue sirviendo para preparar fotos a mano, pero el camino normal es el panel.

## App instalable y avisos

El sitio compilado es una **PWA** (service worker de Angular, `ngsw-config.json`). Con
`npm start` no hay service worker: se prueba con `npm run build` y un servidor.

- **Dos apps.** Desde el sitio se instala *Nails by Ivonne* (`manifest.webmanifest`, abre la
  página). Dentro de `/admin`, el panel cambia el manifest, el ícono de iPhone y el color, así
  que desde ahí se instala *Panel Ivonne* (`panel.webmanifest`, abre en la agenda, ícono rosa).
  En Chrome, Edge y Android el panel muestra un botón **Instalar** en *Avisos*. En iPhone se instala
  desde Safari: *Compartir → Agregar a inicio*.
- **Sin internet** se siguen viendo las páginas visitadas y el catálogo guardado. Las navegaciones
  piden primero la red (`freshness`) y, sin conexión, usan `index.csr.html`.
- **Versiones nuevas.** Se descargan en segundo plano y se aplican en la siguiente navegación con
  una recarga completa, para no mezclar archivos de dos versiones.
- **Avisos (Web Push)** en la pestaña *Avisos* del panel: *Nueva cita por confirmar* cada vez que
  alguien aparta (al tocarlo abre la semana de la cita), un **recordatorio antes de cada cita**
  (Ivonne elige con cuánta anticipación, o lo apaga) y un resumen del día cada mañana a las 8:00,
  que también dice cuántos recordatorios faltan por mandar a las clientas.
  Los dos últimos los corre **Vercel Schedules** (`schedules` en `vercel.json`, funciones de
  `api/cron/`). En el plan gratis la tarea corre cada 15 minutos con hasta 15 de retraso, así que
  el recordatorio llega entre la anticipación elegida y media hora antes (dice cuánto falta). A las
  clientas que lo piden también les llegan (ver abajo); a las demás Ivonne les escribe por WhatsApp
  desde el panel. Se activan
  en cada dispositivo. **En iPhone y iPad solo funcionan con el panel instalado en la pantalla de
  inicio** (iOS 16.4 o más reciente): es una regla de Apple. El panel lo explica paso a paso.
- **Avisos a las clientas.** Al apartar pueden tocar **Recibir avisos de mi cita**: les llega una
  notificación cuando Ivonne la confirma, la cambia o la cancela, un día antes y dos horas antes
  (tabla `avisos_clientas`; los recordatorios, solo si está confirmada). Funciona en Android y en
  computadora. En iPhone el botón solo sale si abrió la página desde la pantalla de inicio; para las
  demás está el calendario, que trae sus propios avisos.
- Íconos en `public/brand/app/`: el dibujo de los *maskable* va más chico porque Android lo
  recorta. Se generan con `npm run iconos`.

## Identidad visual

Es la de su Instagram y TikTok (**@nails_byivonne**): las letras **NB** en rosa pastel, la firma
**Ivonne Rincon** a mano encima y "SALÓN DE UÑAS" abajo; pinceladas rosas y destellos negros como
en las portadas de sus historias. Los destellos dorados que flotan son del sitio.

Instagram solo entrega el logo en 150 px, así que está **redibujado en vectores** a partir de esa
imagen. Si Ivonne tiene el archivo original, se puede poner en su lugar con los mismos nombres.
En `public/brand/`, en SVG con las letras convertidas a trazos (no dependen de fuentes instaladas):

| Archivo | Uso |
|---|---|
| `logo-nails-by-ivonne.svg` | Logo completo, sobre blanco |
| `logo-nails-by-ivonne-corto.svg` | Sin "SALÓN DE UÑAS": encabezado y panel, donde va chico |
| `logo-nails-by-ivonne-rosa.svg` | Con las letras NB en blanco, para fondos rosas |
| `monograma-nb.svg` | Solo las letras NB (de fondo en la portada y en el chat) |
| `avatar-logo.svg`, `avatar-nb.svg` | Redondos, para el chat |
| `pincelada.svg`, `mancha.svg` | Una pasada de pincel (detrás de las palabras a mano) y un bloque |
| `favicon.svg`, `apple-touch-icon.png`, `/favicon.ico` | Íconos del sitio |
| `og-nails-by-ivonne.jpg` | Imagen para compartir en redes (1200×630) |

La firma que "se escribe sola" en la portada es el componente `src/app/shared/firma.ts`.

Tipografías (licencia OFL, autoalojadas con Fontsource): **Prata** para títulos, **Ms Madi** para las
palabras escritas a mano (`<em>` en los títulos de sección o la clase `a-mano`) y **Poppins** para
textos (400, 500 y 700, la de "SALÓN DE UÑAS"). Colores en `src/styles.scss`: `--rosa-tenue`,
`--rosa-claro`, `--rosa-logo`, `--rosa`, `--tinta` (casi negro), `--dorado` (solo adorno: no tiene
contraste para texto) y `--error`.

## Estructura

```
src/app/
  core/          configuración, enlaces de contacto y SEO
  data/          catálogo de trabajos
  layout/        encabezado (con menú móvil) y pie de página
  sections/      portada, destacados, catálogo, agenda, experiencia, contacto
  shared/        imagen responsiva, aparición al hacer scroll, visor de fotos
  pages/         inicio, página de cada diseño y 404
```

## Desarrollo local

1. `npm run api`: la API local con una base Postgres propia (PGlite en `.dev/db`) y las fotos
   en `.dev/fotos`. La primera vez carga el catálogo y crea la cuenta del panel
   `demo@nailsivonne.mx` / `demo-ivonne-123`. Nunca toca la base de producción.
2. En otra terminal, `npm start`. El proxy (`proxy.conf.json`) manda `/api/*` a la API.

Sin la API el sitio también funciona: muestra la copia de `catalogo.json`.

## Base de datos

Neon (Postgres) y Vercel Blob se crearon desde el Marketplace de Vercel y ya están conectados al
proyecto: sus variables (`DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`) las pone Vercel. Además el
proyecto tiene `SESSION_SECRET` (firma la sesión del panel) y `PUSH_PUBLIC_KEY`,
`PUSH_PRIVATE_KEY` y `PUSH_SUBJECT` (avisos). Si cambian las claves de push, cada dispositivo
tiene que volver a activar los avisos.

Para administrar la base desde tu computadora, primero `vercel env pull` (crea `.env.local`):

```
npm run db -- migrar                         # crea las tablas que falten (api/_lib/esquema.sql)
npm run db -- sembrar                        # catálogo inicial y horario; no toca lo que ya existe
npm run db -- usuario <correo> "<nombre>"    # crea la cuenta del panel o cambia su contraseña
```

## Despliegue

- **Vercel:** `vercel deploy --prod` (o un push a `main` si el repositorio está conectado).
  `vercel.json` sirve las páginas prerenderizadas, manda `/api/*`, `/sitemap.xml` y los diseños
  nuevos a la función `api/index.ts`, y `/admin` al HTML del panel.
- **Dominio propio (opcional):** si algún día se compra, se agrega en Vercel → *Domains* y se
  cambia `SITE.url` en `site.config.ts` (y `public/robots.txt`). Mientras tanto todo funciona en
  `nails-ivonne.vercel.app`.
- **SSR más adelante:** cambia `"outputMode"` a `"server"` en `angular.json` y define
  `RenderMode.Server` en `src/app/app.routes.server.ts` (necesita un hosting con Node.js).
