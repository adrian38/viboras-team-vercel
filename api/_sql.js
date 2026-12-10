// La conexion a Postgres de toda la app.
//
// Sustituye a `@vercel/postgres`, que solo habla el protocolo de Neon (HTTP y
// WebSocket) y no puede conectarse a un Postgres normal. Este modulo ofrece
// la misma forma que usaban los ficheros de api/:
//
//   const { rows, rowCount } = await sql`SELECT ... WHERE id = ${id}`;
//   const { rows } = await sql.query('SELECT ... WHERE id = $1', [id]);
//
// El tag convierte cada `${}` en un parametro ($1, $2...), nunca en texto
// pegado. El resultado es el de node-postgres, que tiene la misma forma
// (`rows`, `rowCount`, `fields`) y los mismos tipos que el driver de Neon:
// los dos usan pg-types, asi que un count(*) sigue llegando como texto.
//
// La cadena sale de POSTGRES_URL. Con Supabase es la del "Transaction pooler"
// (puerto 6543): la conexion directa solo va por IPv6 en el plan gratuito y
// las funciones de Vercel no salen por IPv6.
import pg from 'pg';

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);

let pool = null;

// El TLS lo decide este modulo, no la cadena: node-postgres deja que un
// `sslmode` de la URL pise la opcion `ssl`, asi que se quita de la URL. En la
// red de Docker no hay TLS. Fuera, se cifra siempre; se verifica el
// certificado si POSTGRES_CA_CERT trae la CA del proveedor (Supabase firma con
// la suya, que no esta en el almacen de Node).
function configuracion() {
  const cadena = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
  if (!cadena) throw new Error('Falta POSTGRES_URL');
  const url = new URL(cadena);
  for (const clave of ['sslmode', 'ssl', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(clave);
  const ca = String(process.env.POSTGRES_CA_CERT || '').replace(/\\n/g, '\n').trim();
  let ssl = ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  if (HOSTS_LOCALES.has(url.hostname)) ssl = false;
  return {
    connectionString: url.toString(),
    ssl,
    // Pocas: cada instancia de funcion tiene su pool, y el pooler de
    // Supabase reparte 15 conexiones reales entre todas.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000
  };
}

function obtenerPool() {
  if (pool) return pool;
  pool = new pg.Pool(configuracion());
  // Una conexion ociosa que el servidor cierra emite 'error' en el pool; sin
  // este manejador, ese evento tumba el proceso entero.
  pool.on('error', (err) => console.error('db: conexion ociosa cerrada', err?.message || err));
  return pool;
}

export function sql(strings, ...valores) {
  let texto = strings[0];
  for (let i = 1; i < strings.length; i += 1) texto += `$${i}${strings[i]}`;
  return obtenerPool().query(texto, valores);
}

sql.query = (texto, valores = []) => obtenerPool().query(texto, valores);
