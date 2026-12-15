# La Data API de Supabase, cerrada a `anon`

Supabase publica el esquema `public` por HTTP (PostgREST, la «Data API») y da
**por defecto todos los permisos** a los roles `anon` y `authenticated` sobre
cada tabla, vista, secuencia y función que se crea ahí. Lo que se espera que
proteja las filas es el RLS, y aquí no lo hay en ninguna tabla.

El 2026-12-15 se vio por catálogo que las dos bases estaban así desde que se
crearon (2026-12-10). En `viboras-dev`, con `SET ROLE anon`, se contaban las 42
cuentas de `users` y `authenticated` leía `sessions`. En prod, los mismos
permisos en sus 24 tablas y la vista, borrar incluido (ahí sólo se miró el
catálogo).

Para usarlo hacía falta la clave `anon` del proyecto. La app no la usa ni está
en el repositorio, pero no es un secreto: Supabase la da para ponerla en el
navegador. **No se sabe si alguien la usó**; lo diría el registro de la API del
panel, que guarda poco tiempo.

## Qué lo cierra

`cerrarDataApi()` (`api/_permisos.js`), en cada pasada de `cron-partidos`:

- quita a los dos roles, y a `PUBLIC`, todo lo que haya en `public`;
- quita los permisos por defecto, así que **una tabla nueva nace cerrada**;
- comprueba el resultado. Si algo sigue abierto, la respuesta lleva
  `"permisos":null` y el lanzador sale `unhealthy` ([[lanzador_del_cron]]).

Si ya está cerrado sólo lee. La app no nota nada: entra como `postgres`, el
dueño de las tablas. En el Postgres local esos roles no existen y no hace nada.

Va en el cron y no en un `ensure*Schema` porque no hace falta en cada arranque
en frío, y un fallo ahí dejaría a la gente sin entrar.

## Lo que no hace

- **No toca `service_role`**, que conserva todo y además se salta el RLS. Su
  clave sí es secreta; aquí no la usa nadie.
- **No cambia los permisos por defecto de `supabase_admin`**: `postgres` no
  puede. Sólo afectan a lo que cree ese rol, que hoy no es nada.
- **No apaga la Data API.** Eso es un ajuste del panel de cada proyecto, y
  apagarla es lo recomendable: no la usa nada. Esto es la segunda barrera, la
  que sigue ahí si alguien la enciende.

Si un día se quiere usar `supabase-js` desde el navegador, no basta con volver
a dar permisos: la pasada siguiente los quita. Habría que poner RLS en esas
tablas y sacarlas de `cerrarDataApi`.

## Comprobarlo

Aplicado en `viboras-dev` el 2026-12-15: 0 de 32 tablas y vistas y 0 de 18
secuencias abiertas, `permission denied` con los dos roles, y la app
desplegada seguía contestando. En prod llega con el despliegue de `viboras`,
en la primera pasada del cron. Con la cadena de `CLAUDE.md`:

```sql
SELECT count(*) AS abiertas FROM pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'v')
  AND has_table_privilege('anon', oid, 'SELECT, INSERT, UPDATE, DELETE');
```
