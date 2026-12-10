# La conexión a Postgres: `api/_sql.js`, no `@vercel/postgres`

Desde el 2026-12-10 todo `api/` importa `sql` de `api/_sql.js`, que usa
node-postgres (`pg`). Antes era `@vercel/postgres`, que sólo habla el protocolo
de Neon (HTTP y WebSocket) y no puede conectarse a otro Postgres.

## Por qué se cambió

El 2026-12-10 prod y dev cayeron a la vez: Neon (plan gratuito, 100 CU-h al
mes por proyecto) cortó el proyecto con `HTTP 402 exceeded the quota`. El reloj
de cron-job.org llama cada cinco minutos ([[recordatorios_y_cron]]) y Neon sólo
suspende la base tras cinco minutos sin uso, así que **ninguna rama se dormía**:
cada una sumaba 0,25 CU las 24 horas, unas 186 CU-h al mes. El plan gratuito no
aguanta esa cadencia. En la pantalla parecía un fallo de login: `me` y `config`
fallan en `ensureSchema()`, la cuenta sale vacía y sin botón de Google. Las
sesiones no se pierden: el cliente no borra la cookie ante un 500.

Cambiar el driver permite mover la base a cualquier Postgres (Supabase era el
candidato) sin tocar ni una consulta.

## Qué ofrece

La misma forma que usaban los ficheros:

```js
const { rows, rowCount } = await sql`SELECT ... WHERE id = ${id}`;
const { rows } = await sql.query('SELECT ... WHERE id = $1', [id]);
```

- Cada `${}` es un parámetro (`$1`, `$2`…), nunca texto pegado. Como antes, el
  tag **no compone fragmentos**: un `${sql`...`}` dentro de otro no funciona.
- Los tipos son los mismos: los dos drivers usan `pg-types`, así que un
  `count(*)` sigue llegando como texto (`"47"`). Comprobado contra `/health`.
- Un pool por instancia de función, de **3** conexiones como mucho.

## La cadena y el TLS

- Sale de `POSTGRES_URL` (o `DATABASE_URL`).
- **Supabase**: la del *Transaction pooler*, puerto 6543. La conexión directa
  (`db.<ref>.supabase.co:5432`) sólo va por IPv6 en el plan gratuito, y las
  funciones de Vercel no salen por IPv6.
- El TLS lo decide `_sql.js`, no la URL: node-postgres deja que un `sslmode`
  de la cadena pise la opción `ssl`, así que se quita de la URL. Host local de
  Docker: sin TLS. Fuera: cifrado siempre, y **con verificación del certificado
  sólo si `POSTGRES_CA_CERT` trae la CA del proveedor**. Sin ella cifra pero no
  verifica.
- La CA es «Supabase Root 2021 CA» (`prod-ca-2021.crt`, del panel: Database
  Settings → SSL Configuration; la misma para los dos proyectos, caduca el
  2031-04-26). Se guarda en Vercel **en una sola línea con `\n` escritos**:
  `_sql.js` los convierte en saltos. Probado el 2026-12-10 desde el escritorio
  con `_sql.js`: dev y prod conectan con ella y una CA falsa se rechaza con
  `SELF_SIGNED_CERT_IN_CHAIN`.
- Estado el 2026-12-10: puesta en Preview (`dev`) y en Production, los dos
  redesplegados y respondiendo con la base. Sin la variable la app sigue
  conectando, así que un 200 no prueba que se verifique: eso sólo lo prueba
  una CA falsa que haga fallar el despliegue.
- `pg_stat_ssl` mide el tramo del pooler a Postgres, no el de la función al
  pooler: sin «Enforce SSL» dice `ssl = false` aunque el cliente vaya cifrado.
- «Enforce SSL on incoming connections» (mismo panel) activo en `viboras-dev`
  y en `viboras-prod` desde el 2026-12-10: una conexión sin TLS se rechaza en
  6543 y en 5432 con `ESSLREQUIRED`, y la app, el `psql` y el `pg_dump` del
  contenedor siguen funcionando (`sslmode=prefer` negocia TLS). Un cliente
  nuevo que hable con Supabase tiene que cifrar o no entra.

## Lo que quedaba atado a Neon

- `@vercel/postgres` salió de `package.json` el mismo día: no lo importaba
  nadie. El exportador de encuestas nunca lo usó (hablaba HTTP con `fetch`) y
  ahora habla el protocolo de Postgres a mano
  ([[exportar_encuestas_desde_el_escritorio]]).
- `tools/notificarme-dev.mjs` lee `SUPABASE_DEV_URL` de `.env.supabase`.
- Prod y dev se migraron a Supabase el mismo 2026-12-10
  ([[entornos_en_supabase]]); las notas [[neon_en_produccion]] y
  [[entorno_dev_y_clon_neon]] quedan como histórico.
