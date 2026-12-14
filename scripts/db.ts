// Administración de la base de datos de producción (Neon). Toma DATABASE_URL de .env.local
// (`vercel env pull`):
//
//   npm run db -- migrar                          crea las tablas que falten
//   npm run db -- sembrar                         catálogo inicial y horario (no toca lo que ya existe)
//   npm run db -- usuario <correo> "<nombre>"     crea la cuenta del panel o cambia su contraseña
//
// La contraseña se pide sin mostrarse (o se toma de la variable NUEVA_CLAVE).
import { createInterface } from 'node:readline';
import { db } from '../api/_lib/db';
import { guardarUsuario, migrar, sembrar } from '../api/_lib/sembrar';

function pedirClave(pregunta: string): Promise<string> {
  if (process.env['NUEVA_CLAVE']) return Promise.resolve(process.env['NUEVA_CLAVE']);
  return new Promise((listo) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const escribir = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput.bind(rl);
    let preguntado = false;
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (!preguntado) {
        escribir(s);
        preguntado = true;
      }
    };
    rl.question(pregunta, (clave) => {
      rl.close();
      process.stdout.write('\n');
      listo(clave);
    });
  });
}

async function main() {
  const [accion, ...args] = process.argv.slice(2);
  const base = db();
  if (accion === 'migrar') {
    await migrar(base);
    console.log('Tablas listas.');
  } else if (accion === 'sembrar') {
    const r = await sembrar(base);
    console.log(`Categorías nuevas: ${r.categorias} · diseños nuevos: ${r.trabajos}`);
  } else if (accion === 'usuario' && args[0] && args[1]) {
    const clave = await pedirClave('Contraseña (mínimo 10 caracteres): ');
    console.log(`Cuenta ${await guardarUsuario(base, args[0], args[1], clave)}: ${args[0].toLowerCase()}`);
  } else {
    console.log('Uso: npm run db -- migrar | sembrar | usuario <correo> "<nombre>"');
    process.exitCode = 1;
  }
  process.exit();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
