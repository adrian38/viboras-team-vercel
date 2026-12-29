# La aplicación hermana: el panel de reservas

El panel de reservas de Bilbao Kirolak (repositorio `Scraping`, en
`https://ringaping.ddns.net/padel/`) deja entrar con las cuentas de esta
aplicación desde el 2026-12-29. **Lee la base de producción directamente**, no
llama a `api/`: por eso buscando en este código no se ve que alguien la use.

## Lo que hay en la base por ella

- **`users.booking_role`** (`TEXT`): `NULL` no entra allí, `member` ve sólo lo
  suyo, `admin` lo ve todo. No tiene que ver con `users.role`. Desde el
  2026-12-29 también lo crea `accesoAReservas` (`api/_auth.js`), para que
  exista en dev, en local y en una base nueva.
- **El usuario de Postgres `panel_reservas`**, con permiso para leer lo justo y
  escribir sólo `failed_attempts` y `locked_until`. `cerrarDataApi`
  ([[data_api_de_supabase_cerrada]]) no lo toca: sólo quita permisos a `anon`,
  `authenticated` y `PUBLIC`.

En producción los dos los creó `src/panel/viboras/acceso.sql` del otro repositorio, que se
puede repetir. Hay que repetirlo tras restaurar un volcado: las copias van sin
permisos ([[copia_diaria_de_produccion]]).

- **Las tablas y vistas `reservas_*`**, el buzón para pedir la pista desde un
  partido: [[reservar_pista_desde_un_partido]]. Su panel las lee y escribe desde el
  2026-12-29; en producción, cuando se actualice allí.

## Dar y quitar el acceso: `/administracion?vista=reservas`

Desde el 2026-12-29 (lo pidió Adrián; antes era SQL a mano). La lista sale de
`exportPlayers`, que lleva `bookingRole`; se guarda con
`/api/write?action=accesoReservas` (`api/_reservas.js`), sólo de
administradores.

- **Sólo pone y quita `member`.** El `admin` de allí ve las cuentas y las
  reservas de todos, y varios administradores de aquí allí son uno más: con un
  botón, cualquiera se lo daría a sí mismo. La pantalla lo enseña con su
  etiqueta y sin botón, el servidor responde 403, y se cambia con SQL.
- Se ofrece a cuentas en estado «Activo». El servidor lo exige en el propio
  `UPDATE`: cuenta `active` y jugador que no esté de baja.
- **Bloquear, devolver a pendiente o dar de baja no borra `booking_role`.** A
  las dos primeras aquella app no las deja entrar, pero si la cuenta se
  reactiva vuelve a tener acceso. Al dado de baja sí lo deja entrar: sólo mira
  la cuenta. La lista dice las tres cosas y permite quitarlo.
- Quitarlo tarda allí hasta cinco minutos y no anula sus reservas: su
  planificador no mira de quién son.
- No avisa a la persona: hay que decirle que ya puede entrar.
- **En dev no abre nada**: aquella app sólo lee producción.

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
