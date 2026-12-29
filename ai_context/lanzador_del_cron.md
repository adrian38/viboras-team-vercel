# El lanzador: el reloj que sólo llama si hay algo que hacer

Desde el 2026-12-15 el reloj de los recordatorios es el servicio `lanzador` de
`docker-compose.yml` (`docker/lanzador/`), pensado para un servidor siempre
encendido. Sustituye a la llamada cada cinco minutos de cron-job.org, que se
queda **cada hora** como respaldo ([[recordatorios_y_cron]]).

## Por qué

Vercel Hobby da 4 h de Active CPU en 30 días móviles y, si se pasan, **pausa
la web**. La llamada cada cinco minutos eran 288 al día a ~0,75 s de CPU, casi
siempre para no hacer nada, y desde el 2026-11-30 multiplicó el consumo por
cinco (cifras de Adrián, 2026-12-15). Mirar si hay trabajo es un `SELECT` en
Supabase, que no cobra por eso.

El endpoint no cambió: el lanzador decide **cuándo** llamarlo, nunca qué se
hace. En las bases sólo lee, y la transacción va en `READ ONLY` para que lo
haga cumplir la base.

## La vista `cron_pendientes`

Una fila por cosa pendiente (`tipo`, `id`, `clave`); vacía, no hay nada. La
crea `ensurePendientesSchema` (`api/_pendientes.js`), que llama el propio
`cron-partidos`. No tiene reglas propias, usa las de quien hace el trabajo:

| `tipo` | De dónde sale la regla |
| --- | --- |
| `avisos_partidos`, `avisos_amistosos` | `vencidosDe()`, en `api/_partidos-cron.js` |
| `convocatorias` | `CONVOCATORIAS_YA_JUGADAS`, en `api/_resultados-lote.js` |
| `reservas` | `HAY_QUE_REPASAR`, en `api/_reservas-repaso.js` |
| `rating` | `RATING_VIEJO`, en `api/_rating.js` |

**Cambiar una de esas reglas cambia la vista al primer cron tras desplegar.**
En prod es como mucho la llamada de la hora siguiente de cron-job.org. En
`dev` no hay ninguna fija: tras desplegar un cambio de reglas, o si la vista no
existe, un «Test run» del trabajo «Viboras dev». Y una vista está sujeta a sus
tablas: cambiar el tipo de una columna que use, o borrarla, falla hasta hacer
antes `DROP VIEW cron_pendientes` (se vuelve a crear sola).

### El rating viejo se sabe por `xmin`

`matches` no guarda cuándo se tocó una fila. Se compara la transacción que
escribió cada fila (`xmin`) con la del último recálculo, que escribe a todos
los jugadores a la vez. Ve:

- resultados nuevos o editados de los tipos que puntúan;
- votos de nivel: **votar no recalcula nada**, siempre lo hizo el cron;
- jugadores nuevos y el rating de partida de un alta, que tampoco recalculan.

De propina, cambiar el nombre o el lado de pista de un jugador provoca una
llamada que no hacía falta. Es una, no una cada cinco minutos.

**No ve**, y lo cubre la llamada de cada hora de cron-job.org, que es sólo de
prod (en `dev` se pone al día en la siguiente llamada, la que sea):

- **Un resultado borrado**: no deja fila que mirar. Quien borra ya recalcula;
  esto sólo importa si ese recálculo falló.
- **El cambio de día**, que envejece el RD: lo recoge la llamada de las 00.
- Un voto guardado en el mismo instante en que corre otro recálculo.

### `anon` no puede leerla

Supabase da por defecto todos los permisos a `anon` y `authenticated` sobre lo
que se crea en `public`, y una vista se salta el RLS de sus tablas. El
`REVOKE` va en el mismo bloque que el `CREATE`. Comprobado en `viboras-dev` el
2026-12-15, dentro de una transacción deshecha: recién creada, `anon` podía
leerla; con el bloque de la app, `permission denied`.

## Qué hace el servicio

- Una vuelta cada cinco minutos, a los :00, :05… más 5 segundos, para que un
  aviso de las 10:00 ya haya vencido al mirar.
- **Nunca llama sin mirar**, ni cada hora ni al arrancar (Adrián, 2026-12-15):
  existe para llamar sólo cuando hace falta. La llamada fija de prod es la de
  cron-job.org, y en `dev` no hay. Por eso un secreto equivocado no se nota al
  arrancar, sino la primera vez que hay trabajo: 401 y `unhealthy`.
- Un entorno que falla no para al otro.
- El registro sólo habla cuando llama o cuando algo falla: puede pasar días
  callado. Si está vivo lo dice `docker compose ps`, no el registro.
- `unhealthy` si la última vuelta no terminó bien, si el bucle lleva parado
  más de diez minutos o si no queda ningún entorno con secreto. **No avisa**:
  hay que mirarlo.
- Un 200 con un `null` o un `"ok":false` dentro cuenta como fallo: el endpoint
  responde así cuando le falla una de sus partes.
- Si no puede leer la vista, **no llama** en esa vuelta: llamar a ciegas
  devolvería sin avisar el consumo que esto quita.

## En producción la vista va sin amistosos

`viboras` lleva desde el 2026-12-15 todo esto **sin los amistosos nuevos**, que
el grupo aún no tiene: allí `api/_pendientes.js` no tiene el trozo
`avisos_amistosos` y la respuesta del cron no trae `amistosos`. La vista se creó
primero a mano y desde ese despliegue la mantiene el cron, como en `dev`.

Al llevar los amistosos a `viboras`, esos dos ficheros dan conflicto: vale la
versión de `dev`. Y ojo al llevar commits sueltos: un `export` que falta no lo
ve `npm run check` y tumba el cron entero. Pasó al preparar este despliegue con
`ensureLotes`; se vio importando todos los módulos de `api/` antes de subir.

Ese día el lanzador se arrancó en el PC de Adrián, para prod y dev, junto a
`backup`. Si pasan a un servidor, pararlos aquí (`docker compose stop lanzador
backup`).

## Los secretos

`CRON_SECRET_PROD` y `CRON_SECRET_DEV`, en `.env.supabase`, sin comillas, con
el mismo valor que en Vercel y en cron-job.org. Si falta uno, su entorno se
salta y lo dice al arrancar. Se leen al arrancar: después de añadir uno,
recrear el servicio.

**Ponerlos sólo en el servidor.** Con dos lanzadores en marcha no se duplica
ningún aviso (la marca es el candado), pero se llama dos veces, que es el gasto
que se quería quitar. En el PC, sin secretos, el servicio se levanta con todo
lo demás, se queda sin hacer nada y sale `unhealthy`; con una línea
`LANZADOR_ENTORNOS=` en `.env` se apaga a propósito y sale `healthy`.

## En el servidor

Hacen falta el repositorio y `.env.supabase` (si no existe al levantar, Docker
crea una carpeta con ese nombre). La web no hace falta:

```bash
docker compose up -d backup lanzador     # arrancar: levanta además postgres, y nada más
docker compose ps                        # healthy o unhealthy
docker compose logs -f lanzador          # qué ha hecho
docker compose stop lanzador             # parar sólo el lanzador
docker compose down                      # parar todo; las copias y la base se quedan
```

`postgres` es por `backup`, que ensaya ahí cada restauración. `lanzador` no
tiene `depends_on` a propósito.

Actualizar:

```bash
git pull
docker compose up -d --build --force-recreate backup lanzador
```

**`--force-recreate` no sobra.** Los guiones van montados como ficheros y un
`up -d` a secas no ve que hayan cambiado: deja el contenedor viejo con el
guion viejo, sin decir nada.

El Postgres del compose se publica en el puerto 5433 de todas las interfaces
con una contraseña que está en el repositorio, y durante el ensayo de cada
copia tiene dentro los datos de prod. En un servidor, ese puerto no puede
quedar abierto a la red.

## Probarlo en local

El entorno `local` habla con la app y la base de este mismo compose. Viene
apagado; con `LANZADOR_ENTORNOS=local` no se llama ni a prod ni a dev. Antes,
vaciar `push_subscriptions` ([[avisos_push]]).

```bash
LANZADOR_ENTORNOS=local CRON_SECRET=loquesea docker compose up -d app lanzador
docker compose exec postgres psql -U postgres -d padel -c 'SELECT * FROM cron_pendientes'
```

En una base sin la vista hay que llamar una vez a mano para que se cree:

```bash
curl -H 'Authorization: Bearer loquesea' http://localhost:3001/api/cron-partidos
```
