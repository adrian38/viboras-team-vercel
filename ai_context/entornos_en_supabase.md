# Prod y dev en Supabase

Desde el 2026-12-10 las dos bases son proyectos de Supabase en el plan
gratuito. Hasta ese día eran ramas de Neon ([[neon_en_produccion]],
[[entorno_dev_y_clon_neon]]); el porqué del cambio está en
[[conexion_postgres_sin_neon]].

| Uso | Git | Vercel | Proyecto Supabase | Región | Pooler (transacción) |
| --- | --- | --- | --- | --- | --- |
| Grupo real | `viboras` | Production | `viboras-prod` (`urwtxlnaratkggdjoqgk`) | eu-central-2, Zúrich | `aws-0-eu-central-2.pooler.supabase.com:6543` |
| Pruebas | `dev` | Preview (`dev`) | `viboras-dev` (`qlqnezckszhyjkhaiopi`) | eu-west-1, Irlanda | `aws-1-eu-west-1.pooler.supabase.com:6543` |

Son **dos proyectos independientes**, no un clon: no comparten nada y no hay
copy-on-write. Lo que separa una de otra es el *ref* del proyecto, que va en el
usuario de la cadena (`postgres.<ref>`). Comprobarlo antes de escribir es lo
que hace `case` en los comandos de `CLAUDE.md`.

## Las cadenas

- Están en `.env.supabase` (ignorado por `.env*`): `SUPABASE_PROD_URL` y
  `SUPABASE_DEV_URL`, las dos del **Transaction pooler**.
- La conexión directa (`db.<ref>.supabase.co:5432`) sólo va por IPv6 en el plan
  gratuito: Vercel no la alcanza. Es la que el panel enseña primero, en
  Connect → Direct, y las dos veces que se copió fue la equivocada.
- El número del host (`aws-0` o `aws-1`) **cambia de un proyecto a otro**. Se
  sabe probando: el equivocado contesta `tenant/user ... not found`.
- Para `pg_dump` o una carga con `psql` se usa el mismo host en el puerto
  **5432**, que es el pooler en modo sesión. El modo transacción reparte los
  `SET` de sesión entre clientes y no vale para eso.
- Supabase va en Postgres 17: el `pg_dump` del contenedor local sirve
  (comprobado el 2026-12-10 contra dev, 24 tablas).

## Vercel

- **Production** tiene `POSTGRES_URL` propia, sólo de Production, con la cadena
  de `viboras-prod`. Es lo único que lee la app ([[conexion_postgres_sin_neon]]).
- **Preview (dev)** tiene `POSTGRES_URL` y `DATABASE_URL` con la de
  `viboras-dev`. Las otras trece variables de base de esa rama (`PGHOST`,
  `POSTGRES_URL_NON_POOLING`…) son restos de Neon que la app ya no lee.
- **Los Preview de otras ramas no tienen base**: la integración de Neon, que
  daba variables a todos los entornos a la vez, se desconectó del proyecto el
  2026-12-10. Un Preview de otra rama fallaría con `Falta POSTGRES_URL` (no se ha
  probado) en vez de escribir en ninguna parte, que es lo que se quiere.
- Las variables son `Secret`: Vercel no las vuelve a enseñar. Ante la duda, se
  reescriben desde `.env.supabase` con `vercel env add ... --force` y se
  redespliega.
- Las funciones corren en **`fra1`** (`regions` de `vercel.json`), la región de
  Vercel más cercana a Zúrich. Supabase no dejó elegir región al crear los
  proyectos (sólo «Europe»), y Vercel no tiene Zúrich. Dev, en Irlanda, queda
  más lejos de sus funciones: sólo es para pruebas.

## Qué hay en cada base

- **Prod**: copia completa de Neon `main` sacada a las 12:53 del 2026-12-10
  (`backups/prod-20261210-1253.sql`). Comparada con Neon después del cambio:
  las 24 tablas idénticas, contenido incluido.
- **Dev**: la copia de prod del 2026-11-21 (`backups/prod-20261121-1808.sql`).
  Igual que el `dev` de Neon, sólo están activos los administradores (seis:
  Guillermo P se hizo administrador aquí a petición de Adrián; en prod es
  miembro), los 36 miembros están `blocked` y sus sesiones borradas, y no hay
  ninguna suscripción push. **Recargarla desde una copia de prod deshace todo
  eso** y hay que repetirlo.

Desde el 2026-12-29 `viboras-dev` tiene también el rol `panel_reservas` y dos
cuentas con `booking_role` (usuarios 1 y 3), para la copia de pruebas de la app
de reservas ([[app_hermana_de_reservas]]). Recargar `dev` desde prod quita los
accesos y los permisos: se vuelve a pasar `acceso.sql` del otro repositorio.

## Diferencias con Neon que se notan

- **Puede publicar `public` por HTTP** (la Data API, apagada en prod) y da
  permisos por defecto a `anon`. La app se los quita: [[data_api_de_supabase_cerrada]].
- **Sin copias de seguridad.** El plan gratuito no las hace. Supabase recomienda
  `supabase db dump` (o `pg_dump`) y guardarlas fuera. Las hace el servicio
  `backup` del Docker local ([[copia_diaria_de_produccion]]).
- **No cobra por horas encendida**, que es lo que tumbó Neon: el cron cada cinco
  minutos ya no cuesta nada. A cambio, un proyecto sin actividad en una semana
  se pausa; lo evitan las consultas del lanzador en los dos
  ([[lanzador_del_cron]]).
- **Dos proyectos gratuitos activos como mucho**: prod y dev los ocupan.
- **`extra_float_digits = 0`**: los `double precision` (rating, RD) salen con
  15 cifras en vez de las 17 de Neon. Lo guardado es idéntico; lo leído difiere
  en la cifra quince.
- **El primer cron tras la caída mandó los avisos atrasados**: la pasada de las
  13:05 del 2026-12-10 resolvió siete, mandó cuatro y dio por caducados tres
  ([[recordatorios_y_cron]]).

## Lo que sigue apuntando a Neon

- `.env.local` sigue teniendo las URLs de Neon `main`. Nada del código lo lee
  ya para hablar con la base.
- `exportar-encuestas` y `tools/notificarme-dev.mjs` se pasaron a Supabase el
  mismo día: leen `SUPABASE_PROD_URL` y `SUPABASE_DEV_URL` de `.env.supabase`
  ([[exportar_encuestas_desde_el_escritorio]], [[avisos_push]]).
