import 'dotenv/config';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { InitialSchema1781228207360 } from '../../src/migrations/1781228207360-InitialSchema';
import { AddSequences1781230143161 } from '../../src/migrations/1781230143161-AddSequences';
import { AddUsuarios1781232962762 } from '../../src/migrations/1781232962762-AddUsuarios';
import { AddImagenExt1781264800698 } from '../../src/migrations/1781264800698-AddImagenExt';
import { AddRechazo1781268064383 } from '../../src/migrations/1781268064383-AddRechazo';
import { AddAuditoria1781304983552 } from '../../src/migrations/1781304983552-AddAuditoria';
import { DomainConsistency1781353676977 } from '../../src/migrations/1781353676977-DomainConsistency';
import { AlturaValeNullable1781371822097 } from '../../src/migrations/1781371822097-AlturaValeNullable';
import { AddReferenciaImagenes1782950400000 } from '../../src/migrations/1782950400000-AddReferenciaImagenes';
import { AddTokenVersion1783150000000 } from '../../src/migrations/1783150000000-AddTokenVersion';
import { AddEstadoAsignado1783250000000 } from '../../src/migrations/1783250000000-AddEstadoAsignado';
import { AddAdministrativos1783300000000 } from '../../src/migrations/1783300000000-AddAdministrativos';
import { AddValeCreadoEn1783350000000 } from '../../src/migrations/1783350000000-AddValeCreadoEn';
import { AddPasswordTemporal1783400000000 } from '../../src/migrations/1783400000000-AddPasswordTemporal';
import { AddUsuarioNombre1783450000000 } from '../../src/migrations/1783450000000-AddUsuarioNombre';
import { AddMaterialTipo1783500000000 } from '../../src/migrations/1783500000000-AddMaterialTipo';
import { AddValeEstadoAnulacion1783550000000 } from '../../src/migrations/1783550000000-AddValeEstadoAnulacion';
import { AddRemisiones1783600000000 } from '../../src/migrations/1783600000000-AddRemisiones';
import { AddAnulacionVentasRemisiones1783650000000 } from '../../src/migrations/1783650000000-AddAnulacionVentasRemisiones';
import { AddAbonos1783700000000 } from '../../src/migrations/1783700000000-AddAbonos';
import { AddClientes1783800000000 } from '../../src/migrations/1783800000000-AddClientes';
import { AddFechaProduccion1784000000000 } from '../../src/migrations/1784000000000-AddFechaProduccion';
import { AddOperarioActivo1784100000000 } from '../../src/migrations/1784100000000-AddOperarioActivo';

/** Base de datos dedicada para e2e — nunca la de desarrollo. */
export const TEST_DB = 'control_produccion_test';

/**
 * Migraciones en el orden en que deben correr.
 *
 * Se importan una por una porque TypeORM no puede resolver globs de `.ts` bajo
 * jest: solo lo que pasa por el registro de módulos de jest se transpila.
 */
const MIGRACIONES = [
  InitialSchema1781228207360,
  AddSequences1781230143161,
  AddUsuarios1781232962762,
  AddImagenExt1781264800698,
  AddRechazo1781268064383,
  AddAuditoria1781304983552,
  DomainConsistency1781353676977,
  AlturaValeNullable1781371822097,
  AddReferenciaImagenes1782950400000,
  AddTokenVersion1783150000000,
  AddEstadoAsignado1783250000000,
  AddAdministrativos1783300000000,
  AddValeCreadoEn1783350000000,
  AddPasswordTemporal1783400000000,
  AddUsuarioNombre1783450000000,
  AddMaterialTipo1783500000000,
  AddValeEstadoAnulacion1783550000000,
  AddRemisiones1783600000000,
  AddAnulacionVentasRemisiones1783650000000,
  AddAbonos1783700000000,
  AddClientes1783800000000,
  AddFechaProduccion1784000000000,
  AddOperarioActivo1784100000000,
];

/**
 * Compara la lista de arriba contra los archivos de `src/migrations`.
 *
 * Esta lista ya se desincronizó una vez: quedó cinco migraciones atrás
 * (remisiones, anulaciones, abonos, clientes y fecha de producción) y los e2e
 * siguieron corriendo contra un esquema viejo sin avisar. Un olvido no puede
 * costar una suite que miente: si falta una, esto revienta con el nombre.
 */
export function verificarListaDeMigraciones(): void {
  const dir = join(__dirname, '..', '..', 'src', 'migrations');
  const enDisco = readdirSync(dir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => f.replace(/\.ts$/, ''))
    // `1783600000000-AddRemisiones` -> `AddRemisiones1783600000000`
    .map((f) => {
      const [ts, ...resto] = f.split('-');
      return `${resto.join('-')}${ts}`;
    })
    .sort();

  const enLista = MIGRACIONES.map((m) => m.name).sort();

  const faltantes = enDisco.filter((n) => !enLista.includes(n));
  const sobrantes = enLista.filter((n) => !enDisco.includes(n));

  if (faltantes.length > 0 || sobrantes.length > 0) {
    throw new Error(
      'La lista MIGRACIONES de test/utils/test-db.ts no coincide con src/migrations.\n' +
        (faltantes.length
          ? `  Faltan en la lista: ${faltantes.join(', ')}\n`
          : '') +
        (sobrantes.length
          ? `  Están en la lista pero no en disco: ${sobrantes.join(', ')}\n`
          : '') +
        'Agregá el import y la entrada en MIGRACIONES, en orden de timestamp.',
    );
  }
}

/** Los únicos hosts contra los que este módulo acepta trabajar. */
const HOSTS_LOCALES = ['localhost', '127.0.0.1', '::1', 'db'];

type Credenciales = {
  host: string;
  port: number;
  username: string;
  password: string;
};

/**
 * De dónde salen las credenciales del postgres local.
 *
 * Acepta las variables sueltas (`DATABASE_HOST`, …) y, si no están, cae a
 * `DATABASE_URL`, porque hay entornos donde el `.env` trae solo la cadena de
 * conexión y sin este fallback la suite no arranca.
 *
 * Y acá va el candado: este módulo hace `DROP SCHEMA public CASCADE`. Si el
 * host no es local, aborta antes de abrir la conexión. No existe un `.env` mal
 * puesto que pueda convertir `npm run test:e2e` en un borrado de producción.
 */
function credencialesLocales(): Credenciales {
  const sueltas = process.env.DATABASE_HOST;
  let host: string;
  let port: number;
  let username: string;
  let password: string;

  if (sueltas) {
    host = sueltas;
    port = Number(process.env.DATABASE_PORT ?? 5432);
    username = process.env.DATABASE_USERNAME ?? '';
    password = process.env.DATABASE_PASSWORD ?? '';
  } else if (process.env.DATABASE_URL) {
    const u = new URL(process.env.DATABASE_URL);
    host = u.hostname;
    port = Number(u.port || 5432);
    username = decodeURIComponent(u.username);
    password = decodeURIComponent(u.password);
  } else {
    throw new Error(
      'Los e2e necesitan un postgres local: definí DATABASE_HOST/PORT/USERNAME/PASSWORD ' +
        'o un DATABASE_URL apuntando a localhost en el .env.',
    );
  }

  if (!HOSTS_LOCALES.includes(host)) {
    throw new Error(
      `Los e2e recrean el esquema con DROP SCHEMA y el host configurado es "${host}", ` +
        `que no es local (${HOSTS_LOCALES.join(', ')}).\n` +
        'Abortado antes de conectar. Apuntá el .env a tu postgres local para correr la suite.',
    );
  }

  return { host, port, username, password };
}

/**
 * URL de la BD de test. El e2e la fuerza en DATABASE_URL para que la app bajo
 * prueba JAMÁS use una URL del entorno (que podría apuntar a producción).
 */
export function urlBaseDeDatosDeTest(): string {
  const { host, port, username, password } = credencialesLocales();
  const user = encodeURIComponent(username);
  const pass = encodeURIComponent(password);
  return `postgresql://${user}:${pass}@${host}:${port}/${TEST_DB}`;
}

/**
 * Deja la BD de test lista y repetible:
 * 1. Verifica que no falte ninguna migración en la lista.
 * 2. La crea si no existe (conexión administrativa a la BD 'postgres').
 * 3. Recrea el esquema desde cero.
 * 4. Corre todas las migraciones.
 */
export async function prepararBaseDeDatosDeTest(): Promise<void> {
  verificarListaDeMigraciones();

  const conexionBase = { type: 'postgres' as const, ...credencialesLocales() };

  const admin = new DataSource({ ...conexionBase, database: 'postgres' });
  await admin.initialize();
  const existe: unknown[] = await admin.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [TEST_DB],
  );
  if (existe.length === 0) {
    // TEST_DB es una constante del código, no input externo
    await admin.query(`CREATE DATABASE ${TEST_DB}`);
  }
  await admin.destroy();

  const ds = new DataSource({
    ...conexionBase,
    database: TEST_DB,
    migrations: MIGRACIONES,
  });
  await ds.initialize();
  await ds.query('DROP SCHEMA public CASCADE');
  await ds.query('CREATE SCHEMA public');
  await ds.runMigrations();
  await ds.destroy();
}
