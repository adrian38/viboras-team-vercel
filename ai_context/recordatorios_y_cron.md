# Recordatorios de partido, y el primer cron del proyecto

Un partido convocado en `/partidos` manda hasta seis recordatorios a quienes
están apuntados. Existen por una razón concreta: en los polideportivos de
Bilbao Kirolak **la pista se reserva por franja horaria y cada franja se abre
48 horas antes de su propia hora**, así que el momento de reservar es un
instante exacto que es fácil perder.

| Clave | Cuándo (hora peninsular) |
| --- | --- |
| `48h` | 10:00 del día en que se abre la reserva; **si el partido es a las 10:00 o antes, el día antes a las 18:00** |
| `reserva:1` | 30 min antes de abrirse la franja de la primera hora |
| `reserva:2` | sólo en los de 2 h: 30 min antes de la segunda franja |
| `dia` | 10:00 del día del partido; **si el partido es a las 10:00 o antes, el día antes a las 18:00** |
| `2h` | 2 h antes de empezar |
| `resultado` | 10:00 del día siguiente, si nadie lo ha cerrado y no es amistoso |

Los amistosos nuevos (tablas propias desde el 2026-12-10) tienen los mismos
seis instantes y textos, en una pasada aparte que llama el mismo cron
(`api/_amistosos-cron.js`, [[amistosos]]).

`reserva` se duplica en los partidos de dos horas porque son **dos franjas que
reservar**: uno de 19:00 a 21:00 exige la franja de las 19:00 y la de las
20:00, que se abren a las 19:00 y a las 20:00 de dos días antes.

## El `48h` llega siempre antes de que se abra la reserva

Para un partido a las 11:00 o más tarde, el `48h` sale a las 10:00 del día en
que se abre la reserva, que es antes de que se abra la primera franja y antes
del `reserva:1`. Para uno a las 10:00 o antes, esas 10:00 caerían con la
franja ya abierta, así que sale **el día antes a las 18:00**, la misma regla
que el `dia`:

| Partido | `48h` | `reserva:1` |
| --- | --- | --- |
| sáb 10:00 | **mié 18:00**, «Mañana a las 10:00 se abre la reserva…» | jue 09:30 |
| jue 08:00 | **lun 18:00**, «Mañana a las 08:00 se abre la reserva…» | mar 07:30 |
| jue 11:00 | mar 10:00, «Hoy a las 11:00 se abre la reserva…» | mar 10:30 |

Hasta el 2026-11-30 el `48h` salía a las 10:00 **sin excepción**, y con un
partido temprano llegaba después del `reserva:1` y con la reserva abierta;
por eso su texto preguntaba «¿ya la tenéis?». Adrián lo cambió ese día: el
aviso de que se abre la reserva tiene que llegar antes. Ahora dice la hora de
apertura y no pregunta nada.

La hora del texto es la de 48 horas exactas antes del partido, la misma que
usa el `reserva:1`. El fin de semana del cambio de hora no coincide con la
hora de empezar: un partido el lunes 30/03/2026 a las 10:00 dice «a las
09:00».

Las 10:00 en punto **entran** en la regla de las 18:00, en el `48h` y en el
`dia`. Hasta el 2026-11-30 la condición del `dia` era «antes de las 10:00» y
un partido a las 10:00 tenía el `dia` a las 10:00, la misma hora de empezar;
el cron sólo manda los avisos previos de un partido que **aún no ha
empezado**, así que ese aviso no salía nunca. La prueba de los casos límite
incluía las 10:00 y no lo cazó, porque imprimía los instantes y no miraba si
alguno caía en el inicio.

## La zona horaria se resuelve en la consulta

Los crons de Vercel se programan en UTC y el servidor corre en UTC. Las 10:00 y
las 18:00 locales salen de `AT TIME ZONE 'Europe/Madrid'` **dentro del SQL**,
donde Postgres conoce el cambio de hora. El cron no decide *qué* se manda, sólo
*cuándo se mira*.

Comprobado con los seis casos límite —8:00, 10:00, 23:00, uno de 2 h, en
invierno y en verano— imprimiendo los 32 instantes en hora peninsular. El
fichero de la consulta no está en el repositorio: es la expresión
`INSTANTES` de `api/_partidos-cron.js` sobre un `VALUES`, y se puede rehacer en
un minuto.

## Las tres reglas que evitan el desastre

Un endpoint que manda pushes a todo un grupo falla caro. Tres cosas lo atan:

1. **Marcar es el candado.** Se inserta la fila en `partido_avisos` **antes** de
   avisar, con `ON CONFLICT DO NOTHING`: cero filas significa que otra pasada se
   adelantó y no se manda nada. Dos ejecuciones simultáneas no duplican ni un
   push. El precio es que un fallo de `web-push` pierde ese aviso, y aquí eso es
   lo correcto: mejor perder uno que mandar veinte.
2. **Colapso por pasada.** Si a un mismo partido le vencen dos avisos a la vez
   se manda **sólo el de instante más tardío** —el más inminente, y el que
   contiene al anterior— y los otros se marcan `omitido`. Dos pushes del mismo
   partido en el mismo minuto son ruido.
3. **Ventana de 6 horas.** Un instante más viejo que eso se marca y **no se
   manda**. Un cron parado medio día, un despliegue tras una caída o una base
   restaurada de un volcado no pueden vomitar avisos viejos.

## No hay aviso de recuperación

Al crear o al mover un partido, todo aviso cuyo instante ya pasó nace con su
fila y `omitido = TRUE` (`sellarVencidos`). Decir «hoy se abre la reserva»
cuando se abrió hace dos días sería mentir.

Y **no es un caso raro, es el normal**: todo partido convocado con menos de
48 h 30 min de antelación nace sin los avisos de reserva. Por eso
`/partido-nuevo` lo dice en pantalla antes de crearlo, y por eso el booleano
existe: separa «mandado» de «no se mandará» y se puede responder con un
`SELECT` a quien pregunte por qué no le llegó nada.

Al **editar** se borran las claves `omitido` para que se recalculen con la hora
nueva, y se dejan las que ya se mandaron: un aviso enviado no se desenvía.
Bajar de dos horas a una se lleva por delante `reserva:2`.

`?solo=reservas` hace sólo el repaso de las pistas: es la llamada de la app de
reservas, no la del reloj.

Desde el 2026-12-29 también quedan omitidos `48h`, `reserva:1` y `reserva:2`
cuando alguien ya reserva esas horas desde el partido
([[reservar_pista_desde_un_partido]]).

## Los destinatarios, y la marca por partido

La lista se calcula **en el instante del envío**, leyéndola de
`partido_plazas`. Quien se apunta tarde entra en los avisos que aún no han
salido; quien se borra entre dos simplemente no está en el `SELECT` del
siguiente.

**La marca es por partido, no por jugador.** Consecuencia aceptada: quien se
apunte después de que saliera el `48h` no lo recibirá nunca. La alternativa
—una marca por jugador— obligaría a una tabla cuatro veces mayor y, peor, haría
llegar «hoy se abre la reserva» tres horas tarde a quien acaba de apuntarse,
que es menos útil que no recibir nada.

Si al llegar el instante no queda **nadie** apuntado, se marca consumido y no
se manda nada. El `resultado` además exige los cuatro: un partido que se quedó
a tres no se jugó y no se pregunta por él. Y que no sea amistoso: de esos no
se sube el resultado (Adrián, 2026-12-01), así que su marca se pone igual y
no sale nada.

## Cuando se cancela un partido

El cron descarta los cancelados al buscar vencidos, vuelve a comprobar al
marcar la clave y solo inserta el recordatorio si la convocatoria sigue
vigente. Con `avisos.recordatorio_partido_id`, la campanita oculta los
recordatorios identificados cuando la convocatoria se cancela o se cierra.
El envío de push también comprueba la vigencia antes de llamar al proveedor.

Los recordatorios caducan en cinco minutos. Comparten con el aviso de
cancelación un `Topic` Web Push por partido, para reemplazar un mensaje que
esté en cola, y un `tag` en la bandeja del móvil. Si un recordatorio llega
tarde y el worker puede confirmar que el partido está cancelado, muestra
la cancelación con esa etiqueta, sin volver a alertar. El navegador exige
un aviso visible al recibir un push. Los avisos ya enviados antes de este
cambio carecen de esos identificadores.

## El endpoint

`api/cron-partidos.js` es **la única función del proyecto que no exige sesión**
y la única que no se alcanza desde ninguna pantalla. Se protege con
`CRON_SECRET` en la cabecera `Authorization: Bearer`, comparado con
`timingSafeEqual` (un `===` filtra el secreto por el tiempo que tarda en
fallar).

**Sin `CRON_SECRET` en el entorno responde 503 y no hace nada.** Es a propósito:
un endpoint que manda pushes a todo el grupo no puede quedarse abierto porque
alguien olvidara una variable. En `docker-compose.yml` la variable existe
vacía; para probarlo en local, `CRON_SECRET=loquesea docker compose up -d app`.

## El reloj es el lanzador, con cron-job.org cada hora de respaldo

Desde el 2026-12-15 quien mira cada cinco minutos es el servicio `lanzador` de
Docker, en el servidor de Adrián: lee en la base la vista `cron_pendientes` y
llama al endpoint sólo si hay algo. El porqué
(la CPU de Vercel Hobby), la vista y cómo se maneja: [[lanzador_del_cron]].

**cron-job.org sigue, pero cada hora y sólo en prod**, por si el servidor se
cae y para lo que la vista no ve (un resultado borrado, el cambio de día). **No
borrar ese trabajo**: el lanzador no lo sustituye en eso. Ese cambio
lo hace Adrián en su panel cuando vea el lanzador en marcha; hasta entonces
sigue cada cinco minutos. Con el servidor caído, los avisos pueden llegar hasta una hora tarde: `reserva:1` y
`reserva:2`, con la franja ya abierta.

El trabajo «Viboras dev» está **parado a propósito** desde el 2026-12-15: lo paró
Adrián para no gastar CPU de Vercel. A `dev` lo atiende sólo el lanzador, sin
respaldo, y eso es también lo que evita que Supabase pause `viboras-dev` por una
semana sin actividad.

**`vercel.json` no tiene ni tendrá una entrada `crons`.** La cuenta está en el
plan **Hobby** —comprobado el 2026-11-21 con `npx vercel@latest teams ls`:
`adrian38s-projects · hobby`— y ahí un cron corre **como mucho una vez al
día**. Y no es que vaya lento: **una expresión más frecuente que diaria hace
fallar el despliegue**, no se queda atrasada.

Los avisos `reserva:1`, `reserva:2` y `2h` necesitan cadencia de minutos, así
que el reloj vive fuera. Del 2026-11-30 a la llegada del lanzador fue sólo
**cron-job.org**: un trabajo que llama a `GET /api/cron-partidos` con la
cabecera `Authorization: Bearer <CRON_SECRET del entorno>`. Es gratis y puntual
al minuto.

El trabajo vive en la cuenta de Adrián, no en el repositorio: **nada de aquí
dice si existe ni si funciona**. Se comprueba en su panel (historial de
ejecuciones, con las respuestas guardadas) o en `partido_avisos.resuelto_at`,
que tiene que caer a pocos minutos del instante debido. Si un día no llegan
avisos, mirar primero `docker compose logs lanzador` en el servidor, después
ese panel y después el código.

**Se descartó Vercel Schedules** (el sucesor de los Cron Jobs, que sí admite
Preview): en Hobby corre como mucho cada 15 minutos **y además** con 15 de
jitter, así que el aviso de «30 min antes de la reserva» podía llegar con la
franja ya abierta.

### GitHub Actions, que fue el reloj y se quitó

Del 2026-11-21 al 2026-11-30 el reloj fue un workflow de GitHub,
`.github/workflows/recordatorios-de-partido.yml`, con `schedule` cada cinco
minutos. Falló dos veces, las dos en silencio:

- **Sólo corre desde la rama por defecto.** Del 21 al 27 el workflow vivía en
  `dev` y no se disparó ni una vez, sin nada en rojo.
- **No cumple el «cada cinco minutos».** Ya en `viboras`, del 27 al 30 corrió
  **11 veces en 3,5 días**, una cada 5 a 10 horas, todas en verde.

Lo que eso hizo con los partidos, contrastado contra `partido_avisos`,
`avisos` y `push_delivery_tests`:

- Avisos que llegaron **horas tarde**: el `48h` del partido del lunes 30 a las
  19:00 salió a las 14:42 en vez de a las 10:00, y su `reserva:1` a las 22:21
  en vez de a las 18:30.
- Avisos **perdidos en silencio**: el partido del lunes 30 a las 8:00 no
  mandó ni `reserva:1` (07:30), ni `reserva:2` (08:30), ni `2h` (06:00). La
  pasada siguiente cayó fuera de la ventana de seis horas, o con el partido ya
  empezado, y esos avisos **no quedan ni marcados** en `partido_avisos`.
- Avisos **comidos por el colapso**: si una sola pasada ve vencidos el
  `reserva:1` y el `48h`, manda sólo el `48h`. Con un reloj de cinco minutos
  no coinciden casi nunca; con uno de ocho horas, siempre.

El 2026-11-30 se dejó cron-job.org solo: el workflow se desactivó con
`gh workflow disable`, se borró del repositorio y se borraron sus secretos
de GitHub, `CRON_SECRET` y
`CRON_SECRET_DEV` (este último nombre lo usa ahora `.env.supabase`, para el
lanzador). El trabajo tiene que tener activado el aviso por correo cuando una
ejecución falla (pestaña «Notificaciones»): el lanzador no avisa, así que es
la única alarma. Dice que el endpoint falla, **no que el lanzador esté
parado**.

### Lo que hay que crear a mano

Un secreto por entorno, con **el mismo valor** en los tres sitios, o el
endpoint contestará 401:

| Entorno | Vercel | cron-job.org | `.env.supabase` del servidor |
| --- | --- | --- | --- |
| Producción | `CRON_SECRET` en **Production** | trabajo «Viboras prod» | `CRON_SECRET_PROD` |
| `dev` | `CRON_SECRET` en **Preview (dev)** | trabajo «Viboras dev» | `CRON_SECRET_DEV` |

Los dos secretos se regeneraron el 2026-11-30. El de Production, justo antes
del merge que llevó `partidos` a `viboras`; el «Test run» del trabajo «Viboras
prod» contra `https://viboras-team-vercel.vercel.app/api/cron-partidos` dio
`200` con `{"ok":true}`.

Ese merge tenía una trampa: `viboras` tenía el workflow de GitHub y `dev` lo
había borrado, y el merge automático **lo dejaba vivo** (lo añadía un lado
después de la base común y el otro no lo tenía). Se quitó a mano en el commit
del merge. Ante un fichero que una rama borró, comprobar el árbol resultante
con `git merge-tree --write-tree` antes de dar el merge por bueno.

Ningún secreto se puede volver a leer en Vercel: si se duda de que coincidan, se genera uno nuevo, se pone en los tres
sitios y se redespliega (cambiar una variable de Vercel no afecta al
despliegue que ya está sirviendo). En Vercel se cambia con
`vercel env update`, no con `rm` + `add`: el CLI se niega a borrar una
variable sin aprobación humana. El endpoint de `dev` no está detrás de la
protección de Vercel: sin cabecera contesta el 401 de la propia función.

Si algún día la cuenta pasa a **Pro**, se puede poner
`"crons": [{ "path": "/api/cron-partidos", "schedule": "*/5 * * * *" }]` en
`vercel.json` y borrar el trabajo: Vercel añade por su cuenta la cabecera
`Authorization: Bearer $CRON_SECRET` a las rutas declaradas ahí, y el endpoint
no cambia.

### El cupo de funciones

`api/partidos.js` y `api/cron-partidos.js` dejan el proyecto en **12 funciones
serverless**. Hobby admite 12, así que está justo en el techo: a partir de
aquí no cabe ninguna más sin fusionar endpoints.

### Peligro al probar

El entorno local manda push a móviles **reales** si `push_subscriptions` tiene
filas restauradas de un volcado (`ai_context/avisos_push.md`). Antes de
ejecutar una pasada en local, vaciar esa tabla.

## `sql.query` en vez del `sql` de siempre

`api/_partidos-cron.js` fue el primer sitio del proyecto en usar
`sql.query(texto, valores)` en lugar del literal etiquetado. No es un descuido:
la lista de los seis instantes es un trozo de SQL que se usa en tres consultas
—la de sellar, la de buscar vencidos y la vista del lanzador— y el `sql` de `@vercel/postgres`
convierte cada `${}` en un parámetro, así que una constante con ese trozo
dentro no pegaría texto, pasaría una cadena como valor y rompería la consulta.
Tenerlo dos veces copiado sería peor: son los seis instantes que definen todo
lo de arriba.
