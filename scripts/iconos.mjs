// Genera los íconos en PNG, el favicon.ico y la imagen para compartir desde los SVG de public/brand:
//
//   app/nb-*.png, app/nb-maskable-512.png        app del sitio (el logo sobre blanco)
//   app/panel-nb-*.png, app/panel-nb-maskable-*  app del panel (el logo sobre rosa; 180 es su ícono de iPhone)
//   app/insignia-nb-96.png                       "NB" en blanco para la barra de notificaciones de Android
//   apple-touch-icon.png, ../favicon.ico         ícono del sitio en iPhone y en la pestaña del navegador
//   og-nails-by-ivonne.jpg                       lo que se ve al compartir la página (WhatsApp, Facebook…)
//
// "maskable" lleva el dibujo más chico y centrado: Android recorta el ícono con su forma.
// Uso: npm run iconos
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const MARCA = 'public/brand';

/** El SVG se rasteriza ya al tamaño pedido (el viewBox mide 512 y la densidad base es 72). */
const png = (svg, lado) =>
  sharp(`${MARCA}/${svg}`, { density: Math.max(72, (72 * lado) / 512) })
    .resize(lado, lado)
    .png({ compressionLevel: 9 });

const guardar = async (svg, lado, destino) => {
  await png(svg, lado).toFile(destino);
  console.log(`  ✓ ${destino}`);
};

for (const [nombre, lado] of [
  ['nb', 192],
  ['nb', 512],
  ['nb-maskable', 512],
  ['panel-nb', 192],
  ['panel-nb', 512],
  ['panel-nb-maskable', 512],
  ['insignia-nb', 96],
]) {
  await guardar(`app/${nombre}.svg`, lado, `${MARCA}/app/${nombre}-${lado}.png`);
}

// iPhone redondea las esquinas solo: se usan los cuadros completos (los "maskable"), más cerca.
for (const [svg, destino] of [
  ['app/nb-maskable.svg', `${MARCA}/apple-touch-icon.png`],
  ['app/panel-nb-maskable.svg', `${MARCA}/app/panel-nb-180.png`],
]) {
  const recorte = { left: 13, top: 13, width: 180, height: 180 };
  await sharp(await png(svg, 206).toBuffer())
    .extract(recorte)
    .flatten({ background: '#ffffff' })
    .png({ compressionLevel: 9 })
    .toFile(destino);
  console.log(`  ✓ ${destino}`);
}

// favicon.ico: un contenedor con tres PNG adentro.
const lados = [16, 32, 48];
const imagenes = await Promise.all(lados.map((l) => png('favicon.svg', l).toBuffer()));
const cabecera = Buffer.alloc(6 + 16 * lados.length);
cabecera.writeUInt16LE(1, 2);
cabecera.writeUInt16LE(lados.length, 4);
let desde = cabecera.length;
lados.forEach((l, i) => {
  const d = 6 + 16 * i;
  cabecera.writeUInt8(l, d);
  cabecera.writeUInt8(l, d + 1);
  cabecera.writeUInt16LE(1, d + 4);
  cabecera.writeUInt16LE(32, d + 6);
  cabecera.writeUInt32LE(imagenes[i].length, d + 8);
  cabecera.writeUInt32LE(desde, d + 12);
  desde += imagenes[i].length;
});
writeFileSync('public/favicon.ico', Buffer.concat([cabecera, ...imagenes]));
console.log('  ✓ public/favicon.ico');

// Imagen para compartir (1200×630): el logo y una foto real en su arco, como en la portada.
const FOTO = 'public/images/trabajos/web/ni-16-1440.webp';
const dibujo = (ancho, alto, dentro) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">${dentro}</svg>`,
  );
const pinceladas = readFileSync(`${MARCA}/mancha.svg`, 'utf8').match(/<path[^>]*>/)[0];
const fondo = dibujo(
  1200,
  630,
  `<defs><radialGradient id="g"><stop offset="0" stop-color="#fde7ed"/><stop offset="1" stop-color="#fde7ed" stop-opacity="0"/></radialGradient></defs>
  <rect width="1200" height="630" fill="#ffffff"/>
  <circle cx="60" cy="40" r="420" fill="url(#g)"/><circle cx="1180" cy="600" r="460" fill="url(#g)"/>
  <g transform="translate(622 210) rotate(-5) scale(0.78 0.6)">${pinceladas}</g>`,
);
// Los tres destellos negros de sus historias destacadas (los mismos de la portada)
const destellos = dibujo(
  120,
  144,
  `<g transform="scale(1.2)" fill="#141113">
    <path d="M38 22c2 17 14 29 31 31-17 2-29 14-31 31-2-17-14-29-31-31 17-2 29-14 31-31z"/>
    <path d="M80 2c1 9 7 15 16 16-9 1-15 7-16 16-1-9-7-15-16-16 9-1 15-7 16-16z"/>
    <path d="M84 86c1 7 6 12 13 13-7 1-12 6-13 13-1-7-6-12-13-13 7-1 12-6 13-13z"/>
  </g>`,
);
const [anchoArco, altoArco] = [408, 544];
const arco = dibujo(
  anchoArco,
  altoArco,
  `<path d="M0 204A204 204 0 0 1 408 204V516Q408 544 380 544H28Q0 544 0 516Z" fill="#ffffff"/>`,
);
const foto = await sharp(FOTO)
  .resize(anchoArco, altoArco, { fit: 'cover' })
  .composite([{ input: arco, blend: 'dest-in' }])
  .png()
  .toBuffer();
await sharp(fondo)
  .composite([
    { input: foto, left: 734, top: 43 },
    { input: destellos, left: 612, top: 46 },
    {
      input: await sharp(`${MARCA}/logo-nails-by-ivonne.svg`, { density: 144 })
        .resize({ width: 520 })
        .png()
        .toBuffer(),
      left: 64,
      top: 150,
    },
  ])
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(`${MARCA}/og-nails-by-ivonne.jpg`);
console.log(`  ✓ ${MARCA}/og-nails-by-ivonne.jpg`);
