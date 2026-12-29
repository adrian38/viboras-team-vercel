# Reservar la pista desde un partido completo

Fecha: 2026-12-29. La pidió Adrián: con el partido completo, poder pedir la
reserva desde Viboras y que la haga el bot del repositorio `Scraping`
([[app_hermana_de_reservas]]).

**Hechas las dos partes y probadas juntas en `dev`** (2026-12-29), con cuentas
de Bilbao inventadas. Falta ver salir al bot y una reserva de verdad. En
producción no hay nada: hasta que el panel de allí escriba su latido y sus
cuentas, el botón no sale a nadie. El otro lado: `buzon_de_viboras.md`, en
`Scraping`.

| Qué | Dónde |
| --- | --- |
| Tablas, vistas, permisos y la regla de qué petición vale | `api/_reservas-tablas.js` |
| Ver cómo va, pedir y anular | `api/_reservas-pista.js`, por `getReservaPista` (`read`), `pedirPista` y `anularPista` (`write`) |
| Anular lo que ya no vale, cerrar lo que no contesta y avisar | `api/_reservas-repaso.js`, desde el cron |
| La ficha y el formulario | `front/pantallas/partido/reserva-pista.js` |

## El límite que decide el diseño

**Una cuenta de Bilbao Kirolak sólo puede tener una reserva de pádel
pendiente**, y la web lo dice después de cobrar (luego lo devuelve). Visto el
2026-12-16: `codigo_de_la_web.md` de `Scraping`. De ahí sale que:

- Una reserva es **una hora**. Un partido de dos horas son dos reservas, y
  tienen que ir con **dos cuentas**: de dos jugadores, o dos guardadas por la
  misma persona en el panel (Adrián, 2026-12-29).
- Quien ya tiene una pista sin jugar no puede pedir otra. Hay que decirlo antes
  de pedirla, no después del Bizum.
- Reservar la segunda hora con otra cuenta propia (la de la pareja, por
  ejemplo) es lo delicado de cara al polideportivo: su «una reserva por carnet»
  y el carnet «personal e intransferible» (`normas_de_bilbao_kirolak.md`, allí).
  Decidido ofrecerlo; que cada cuenta sea de quien da permiso.

## Cómo se hablan: un buzón en la base de Viboras

Viboras apunta la petición en una tabla suya. El panel, que ya lee esta base, la
recoge, crea la reserva en su MySQL y va escribiendo aquí cómo va.

| Opción | Por qué sí o no |
| --- | --- |
| **Tabla en la base de Viboras** | Elegida. El equipo de casa sigue sin abrir ninguna puerta nueva; si está apagado, la petición espera y se ve; mirar la tabla no gasta CPU de Vercel |
| Que `api/` llame al panel | Otra puerta en internet que reserva y paga, con un secreto en Vercel. Si el equipo está apagado, falla al pulsar |
| Enlace al panel con el formulario relleno | Lo más barato, pero son dos aplicaciones y Viboras nunca sabría si hay pista |

El DNI, la contraseña y el móvil **no salen del panel**. Aquí sólo llega el
nombre de la cuenta (o la cuenta tapada, si no tiene) y si está libre.

### El timbre, en los dos sentidos

Lo pidió Adrián (2026-12-29) para que los avisos salgan antes. El buzón sigue
siendo la verdad; esto sólo evita esperar a la vuelta del otro, y si se pierde
uno, el otro lo ve en la suya.

| De | A | Cómo | Medido |
| --- | --- | --- | --- |
| Viboras | Panel | La base avisa por el canal `reservas_pista` (`pg_notify`, vacío) al pedir o anular; el panel escucha con `LISTEN` | 40 ms por el pooler de `viboras-dev` |
| Panel | Viboras | `/api/cron-partidos?solo=reservas` con `CRON_SECRET`, al acabar una o apuntar otra | 30 ms en local, sin la red |

- El panel tiene que escuchar por el **puerto 5432** (modo sesión), con una
  conexión fija que se rehace si cae. En el 6543 no hay `LISTEN` que dure.
- Se eligió eso, y no una dirección del panel a la que llamar, por lo de la
  tabla de arriba: nada nuevo abierto a internet ni otro secreto.
- `?solo=reservas` no recalcula el rating ni mira los recordatorios. Repetirla
  no avisa dos veces.
- En `dev`, con las dos en marcha, cada cambio se ve al otro lado en unos 300 ms.
- **Si el partido cambia no suena**: `vale` se calcula al leer y la fila no se
  toca. El panel lo ve en su vuelta de 15 s.

### Tablas y vistas (`ensureReservasPistaSchema`)

- **`reservas_pista`**, una fila por hora. Índice único parcial por
  `(partido_id, franja, sede)` en los estados vivos: si dos la piden a la vez,
  decide la base y el segundo recibe 409 con el nombre del primero. Sin clave
  ajena: los partidos y los amistosos viven en tablas distintas. `origen` dice
  si se pidió aquí (`viboras`) o se puso directamente en el panel (`panel`).
- **`reservas_cuentas`**, que escribe el panel: `cuenta_id`, `user_id`,
  `nombre`, `ocupada_hasta`. Sólo conoce lo que reserva el bot; lo reservado a
  mano en la web no se ve.
- **`reservas_latido`**, una fila con la hora de la última vuelta del panel. Sin
  latido en dos minutos no se ofrece pedir, y el panel no lo escribe si el bot
  está parado. En `dev` sale sólo con la copia de pruebas de `Scraping` en marcha
  (`copia_de_pruebas.md`, allí).
- **`reservas_buzon`**, la vista que tiene que leer el panel: cada petición con
  `cuadra` (el partido sigue en pie y esa hora y sede son las suyas), `juega`
  (quien la pidió sigue apuntado) y `vale` (hay que seguir con ella).
- **`reservas_partidos`**, la vista con los partidos por jugar de cada cuenta
  con acceso, para que el panel sepa de cuál es una reserva puesta allí.

**La regla se calcula al leer, no se guarda.** Cancelar, editar, borrarse o dar
de baja no tocan la reserva: `vale` pasa a falso solo, y el panel lo ve en su
vuelta siguiente aunque el cron esté parado. Lo único que sí hubo que mover es
la mudanza de ranking a amistoso, que cambia de `id` (`_mudanza.js`).

Los permisos de `panel_reservas` van en el mismo `ensure`, si existe el rol:
leer todo lo anterior, escribir las dos suyas, insertar en `reservas_pista` y
cambiar en ella `estado`, `pista`, `motivo` y `cambiada_at`. En local hace falta
además `GRANT USAGE ON SCHEMA public`, que en producción da `acceso.sql`.

### Estados

`pedida` → `programada` → `intentando` → `reservada`, `fallida` o `dudosa`.
Además `anulada`. `dudosa` es un Bizum mandado sin final conocido: dice que se
mire en Bilbao Kirolak y no deja pedir otra vez.

## Dos del mismo partido que pueden reservar

Lo pidió Adrián (2026-12-29): si uno ya se encarga de todo o de una parte, el
otro tiene que saberlo.

- **En la ficha**, una fila por hora con quién se encarga, para los cuatro.
- **Al pedirla**, aviso a los otros tres: «Dani se encarga de reservar la pista
  del … 19:00. Falta la de las 20:00». Otro cuando acaba, con la pista o el
  motivo.
- **El formulario vuelve a preguntar al abrirse.** La hora cogida sale apagada y
  debajo dice quién la lleva. Si se adelantan con él abierto, el servidor
  contesta 409 con el nombre y se pone la hora que queda; si no queda ninguna,
  se cierra.
- **Si la puso directamente en la app de reservas**, el panel la apunta aquí con
  `origen = 'panel'` y sale igual. Esa no se anula desde Viboras ni aunque el
  partido cambie: es suya.

## Dos que van a por la misma pista

| Quiénes | Qué lo impide |
| --- | --- |
| Dos del mismo partido, la misma hora | Índice `reservas_pista_una_por_hora`: 409 con el nombre |
| Dos partidos, la misma pista y hora | `pistasDeOtros` y el índice `reservas_pista_una_por_pista`: 409 «ya es para otro partido». En el formulario sale apagada, también como segunda pista. Sin nombre: es otro partido |
| Contra una puesta en la app de reservas sin partido aquí | Viboras no la conoce. La rechaza el panel al recogerla (`slotTakenBy`) y queda `fallida` con el motivo |
| Dos bots que buscan otra libre a la vez | El reparto de `Scraping` (`varias_reservas_a_la_vez.md`) y su reclamación de pista justo antes de «Reservar» |

Una reservada ocupa la que **cogió** y suelta la que pedía; una fallida o
anulada no ocupa ninguna. El índice sólo mira lo pedido aquí y sin acabar, para
que el panel pueda apuntar siempre la pista que de verdad salió. Si el panel
relanza una `fallida`, volver a `programada` puede chocar con él: la pista ya es
de otro.

Quien no es del grupo puede quitarla igual: eso lo decide Bilbao Kirolak.

## Lo que ve la gente

En `/partido`, con los cuatro dentro, en San Inazio, Artxanda o Zorrotza:

1. **«Reservar pista»** sale si se cumplen las tres (Adrián, 2026-12-29): juega
   el partido, está autorizado en la app de reservas (`users.booking_role`) y
   tiene guardada allí al menos una cuenta de Bilbao Kirolak. A los demás, sólo
   el estado. El servidor lo comprueba otra vez al pedirla.
   También en su tarjeta de `/partidos` (Adrián, 2026-12-29), con las mismas
   condiciones: `mios` manda `puedoReservar` (`conReservaPista`). Lleva a
   `/partido?id=…&reservar=1`, que abre el formulario.
2. Al pulsar, un formulario con **las mismas opciones del panel**. El día, la
   sede y la hora salen del partido y no se escriben:

   | Campo | Cuándo sale | Va a |
   | --- | --- | --- |
   | Hora: la primera o la segunda | partido de dos horas; una ya pedida no se puede elegir | `HOUR` |
   | Cuenta | tiene más de una; las ocupadas dicen hasta cuándo | `web_user_id` |
   | Pista | siempre | `COURT` |
   | Si está ocupada, coger otra libre | siempre | `IS_RECURSIVE` |
   | Días festivos: de una en una | con la anterior marcada | `IS_HOLIDAY` |
   | Segunda pista | con «otra libre» marcada; vacía es «la siguiente libre» | `COURT_2` |

   En «Cuenta» salen las cuentas asignadas a esa persona en el panel
   (`web_users.viboras_user_id`), con el **nombre** que tienen allí
   (`web_users.name`), nunca «Mi cuenta» ni otra etiqueta puesta por la app
   (Adrián, 2026-12-29). Sin nombre, o con dos iguales, se añade la cuenta
   tapada, como en el panel: «•••••678Z». Un `admin` del panel ve aquí sólo las
   suyas, no las de todos. El orden, por nombre.

   El móvil del segundo Bizum (`PHONE_2`) no sale: se queda en el panel, y el
   segundo llega al mismo móvil. No se escriben móviles en Viboras.
3. Una frase antes de confirmar, según el momento:
   - faltan más de 48 h: cuándo entra el bot, y que hay que tener el móvil a
     mano para aceptar el Bizum en 4 minutos;
   - ya está abierta: que se reserva ahora mismo y el Bizum llega enseguida.
4. **Tras pedir una hora de un partido de dos**, si la otra sigue sin pedir y
   tiene otra cuenta libre, pregunta «¿Reservas también la otra hora?», con esa
   cuenta y las mismas opciones puestas. Si dice que no, o no tiene otra, la
   hora queda libre para que la pida otro de los cuatro.
5. Después, bajo la tarjeta, una fila por hora: «Pista programada · se encarga
   Dani», «Pista 5 reservada» o el motivo del fallo. Tras un fallo vuelve a
   salir «Reservar pista». «Anular», sólo a quien la pidió y antes de acabar.

**Nunca se pide sola al completarse el partido.** Es dinero de una persona:
pulsa ella, y además acepta el Bizum en su banco.

Con «otra libre» y sin «Días festivos», el bot va a dos pistas a la vez y
llegan dos Bizums: el formulario lo dice antes de confirmar. Lo elige quien
reserva; la app no lo decide por él.

## Cuando el partido cambia

| Pasa | Aún sin reservar | Ya reservada |
| --- | --- | --- |
| Se cancela | Se anula sola | Se avisa a quien pagó; la web no devuelve |
| Cambia día, hora, duración o sede | Se anula y se avisa a quien la pidió; si esa hora sigue siendo del partido (de 19-21 a 20-22, la de las 20:00), sigue | Aviso de que la pista es la de antes |
| Se va uno | Sigue; el aviso de siempre de que se ha borrado | Sigue |
| Se va quien la pidió | Se anula y se avisa al resto | Sigue; el aviso dice a nombre de quién está |
| Pasa de ranking a amistoso, o al revés | Cambia de tabla y de `id` (`_mudanza.js`): hay que llevarse la petición | Igual |

Anular a menos de 3 minutos de la apertura, o una que ya se está intentando,
puede llegar tarde: el bot para si no ha pulsado «Reservar». Mientras no
conteste, la pantalla dice «Anulando».

**Si el panel no contesta**: una petición sin coger a los 10 minutos de abrirse
pasa a `fallida`; una a medias a los 20, con el panel callado, a `dudosa`. Se
avisa también a quien la pidió. Los minutos son a ojo.

## Los avisos

- Los recordatorios `48h`, `reserva:1` y `reserva:2` no salen si ya hay quien
  reserve esas horas (`reservaEnMarcha`): el de cada franja mira la suya, y el
  `48h`, todas. Se decide al mandarlos, no al pedir la pista: si la reserva
  falla o el panel se calla, el aviso sale como siempre.
- A quien reserva le avisa ya el panel, al momento.
- A los otros tres, que alguien se encarga, al pedirla. Cómo acaba, con
  `crearAviso` desde `cron-partidos`, en cuanto el panel llama (arriba). Si esa
  llamada falla, el tipo `reservas` de `cron_pendientes`: el lanzador en cinco
  minutos como mucho, y si está parado, la llamada de cada hora.

## Lado de `Scraping`

- El panel mira el buzón cada 15 s y en cuanto oye el canal `reservas_pista`, y
  llama a `?solo=reservas` cuando una acaba o apunta una nueva. El alta es la
  misma función que usa su formulario: mismas validaciones y mismo turno.
- Lee `reservas_buzon`: coge las `pedida` con `vale`, y anula las suyas que lo
  pierdan o lleven `anular_at`. Primero crea la reserva y luego la pasa a
  `programada`.
- Un ensayo, que es lo único que hace la copia de pruebas, acaba en `fallida`
  con «no se reservó» en el motivo.
- Una reserva puesta allí que encaje con `reservas_partidos` (persona, sede y
  hora) la inserta en `reservas_pista` con `origen = 'panel'` y `programada`, y
  la mantiene al día como las demás. Si se quita allí, `anulada`.
- Vuelve a comprobar todo, sin fiarse de la fila: `booking_role`, cuenta activa
  y que la cuenta de Bilbao sea **de esa persona**. Un `admin` del panel, por
  aquí, tampoco usa la de otro.
- Columna `VIBORAS_ID` única en `reservations` (MySQL): si se cae entre las dos
  bases, al volver no duplica la reserva.
- Con la hora ya abierta, escribe también `RUN_NOW_AT`.
- Si otra reserva nuestra pide esa pista a esa hora, la rechaza y Viboras enseña
  el motivo. En un partido de dos horas, si la primera ya está reservada, el
  formulario de la segunda sale con esa misma pista puesta.
- Nombres: `san_inazio` → `SAN IGNACIO`, `artxanda` → `ARTXANDA`, `zorrotza` →
  `ZORROZA`.

## Lo que falta

1. Un ensayo del bot (`DRY_RUN`) con una cuenta de Bilbao de verdad en la copia
   de pruebas, que la pone Adrián.
2. Producción: subir Viboras y poner al día el equipo de casa. El orden da igual:
   sin latido, el botón no sale.
3. Una reserva de verdad, que hace Adrián.
