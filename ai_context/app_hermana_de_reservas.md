# La aplicación hermana: el panel de reservas

El panel de reservas de Bilbao Kirolak (repositorio `Scraping`, en
`https://ringaping.ddns.net/padel/`) deja entrar con las cuentas de esta
aplicación desde el 2026-12-29. **Lee la base de producción directamente**, no
llama a `api/`: por eso buscando en este código no se ve que alguien la use.

## Lo que hay en la base por ella

- **`users.booking_role`** (`TEXT`): `NULL` no entra allí, `member` ve sólo lo
  suyo, `admin` lo ve todo. No tiene que ver con `users.role`. Nada de este
  repositorio lo lee ni lo escribe, y no está en `crearTablas`: una base nueva
  no lo tiene y aquí no pasa nada. Se cambia a mano, con SQL.
- **El usuario de Postgres `panel_reservas`**, con permiso para leer lo justo y
  escribir sólo `failed_attempts` y `locked_until`. `cerrarDataApi`
  ([[data_api_de_supabase_cerrada]]) no lo toca: sólo quita permisos a `anon`,
  `authenticated` y `PUBLIC`.

Los dos los crea `src/panel/viboras/acceso.sql` del otro repositorio, que se
puede repetir. Hay que repetirlo tras restaurar un volcado: las copias van sin
permisos ([[copia_diaria_de_produccion]]).

## Qué la rompe

Lleva una copia de `api/_sql.js`, `api/_google.js` y de parte de
`api/_auth.js`. Antes de cambiar esto, avisar o copiarlo también allí
(`src/panel/viboras/`):

- el formato de `password_hash` o los límites del bloqueo;
- `users`: `id`, `email`, `password_hash`, `player_id`, `status`,
  `failed_attempts`, `locked_until`, `booking_role`;
- `players`: `id`, `name`; `identities`: `user_id`, `provider`, `subject`;
- los `id` de `users`: allí las cuentas de reserva apuntan a ellos;
- `GOOGLE_CLIENT_ID`: usa el mismo cliente, con su origen autorizado.

El bloqueo por contraseñas malas es común: fallar allí cuenta aquí.

Las sesiones no se comparten: cerrar la sesión aquí no la cierra allí.
Bloquear una cuenta sí la echa, en cinco minutos como mucho.
