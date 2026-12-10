# Neon en producción: variables, región y restauración

> **Histórico.** Desde el 2026-12-10 prod y dev están en Supabase y Neon ya no
> está conectado al proyecto: [[entornos_en_supabase]]. Lo de abajo describe la
> etapa Neon; sirve para entender lo que quedó de ella (variables de Preview,
> `.env.local`, copias en `backups/`), no como instrucciones.

La base de producción es **Neon Postgres** creada desde el marketplace de Vercel
(recurso `neon-rose-bridge`, región **Frankfurt / fra1**), conectada al proyecto
`viboras-team-vercel`. Migrada desde el Postgres local el 2026-10-08.

## Ya no tiene que ser Neon

Hasta el 2026-12-10 la app usaba `@vercel/postgres`, que sólo habla con Neon.
Desde entonces habla Postgres normal por `api/_sql.js`, así que vale cualquier
Postgres gestionado ([[conexion_postgres_sin_neon]]).

## El prefijo de las variables tiene que ir vacío

Al conectar la integración, Vercel ofrece un «Custom Prefix». Si se rellena, las
variables se llaman `<PREFIJO>_URL` y la app arranca con
`missing_connection_string`, porque `@vercel/postgres` busca el nombre exacto
**`POSTGRES_URL`**. Dejarlo vacío.

Variables que inyecta la integración (no se crean a mano):
`POSTGRES_URL` (pooled, la que usa la app), `POSTGRES_URL_NON_POOLING`
(directa), `DATABASE_URL`, `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`.

Tampoco se marcan las casillas «Create database branch for deployment»: crean
una rama de Neon distinta por despliegue. Producción vive en `main`; el Preview
de la rama Git `dev` usa el clon persistente y administrado `viboras_dev`, con
overrides propios para las 15 variantes de conexión. Detalle y puerta de
seguridad: [[entorno_dev_y_clon_neon]].

## La región de la base y la de las funciones tienen que coincidir

Cada petición al API hace varias consultas SQL, y cada una es un viaje de ida y
vuelta. `vercel.json` no fija `regions`, así que las funciones corren en la
región por defecto del proyecto. Con la base en Frankfurt y las funciones en
Washington, cada consulta cruza el Atlántico.

Se ajusta en **Settings → Functions → Function Region**, o fijándolo en el repo
con `"regions": ["fra1"]` en `vercel.json`.

## Restaurar un volcado en Neon

Con la URL **directa** (`POSTGRES_URL_NON_POOLING`, sin `-pooler`), no la
pooled. El host no tiene `psql`; se usa el del contenedor:

```bash
docker compose exec -T -e NEON="$NEON" postgres \
  sh -c 'psql "$NEON" -v ON_ERROR_STOP=1 -q -f /backups/<fichero>.sql'
```

`backups/` está montado como `/backups:ro` dentro del contenedor.

Dos cosas que hacen fallar la restauración:

- El volcado trae `CREATE SCHEMA public;` y en Neon ya existe: hay que
  comentarlo o `ON_ERROR_STOP` aborta en la línea 26.
- El proxy `local-neon-http-proxy`, que hubo en local hasta el 2026-12-10,
  creó un esquema `neon_control_plane` en el Postgres local, y un volumen
  `pgdata` de entonces lo conserva. Volcar con `-n public` para no arrastrarlo.

Verificación que de verdad prueba algo: comparar md5 de los datos, no sólo
contar filas.

```sql
SELECT md5(string_agg(x,'|' ORDER BY x)) FROM (SELECT md5(matches::text) x FROM matches) s;
```

## Credenciales

`.env.local` guarda las cadenas de conexión y está en `.gitignore` (`.env*`).
`backups/` también está ignorado: contiene nombres de personas.

Relacionado: [[rama_viboras_es_produccion]], [[entorno_dev_y_clon_neon]],
[[esquema_duplicado_y_desfasado]].
