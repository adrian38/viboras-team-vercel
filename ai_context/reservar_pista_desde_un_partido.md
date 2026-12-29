# Reservar la pista desde un partido completo

Fecha: 2026-12-29. **Propuesta, sin construir.** La pidió Adrián: con el partido
completo, poder pedir la reserva desde Viboras y que la haga el bot del
repositorio `Scraping` ([[app_hermana_de_reservas]]).

Leído para esto: el código y las notas de los dos repositorios. No se ha
probado nada contra Bilbao Kirolak ni contra la base de producción.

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

### Tablas nuevas (`api/_reservas-pista.js`, con su `ensure…Schema()`)

- **`reservas_pista`**, una fila por hora pedida: `partido_id`, `franja`
  (`TIMESTAMPTZ`), `sede`, `user_id`, `cuenta_id`, `pista_pedida`,
  `segunda_pista`, `otra_libre`, `festivo`, `estado`, `pista`, `motivo`,
  `anular_at`, `avisado_at`, `creada_at`, `cambiada_at`.
  Índice único parcial por `(partido_id, franja)` en los estados vivos: si dos
  la piden a la vez, decide la base y el segundo recibe 409. Sin clave ajena:
  los partidos y los amistosos viven en tablas distintas.
- **`reservas_cuentas`**, que escribe el panel: `cuenta_id`, `user_id`,
  `nombre`, `ocupada_hasta`. Sólo conoce lo que reserva el bot; lo reservado a
  mano en la web no se ve, y el texto lo tiene que decir.
- **`reservas_latido`**, una fila con la hora de la última vuelta del panel. Sin
  latido reciente no se ofrece pedir. Por eso en `dev` no aparece solo: el
  panel únicamente mira producción.

Los permisos de `panel_reservas` van en el mismo `ensure`, sólo si existe el
rol: leer las tres, escribir las dos suyas y, de `reservas_pista`, únicamente
`estado`, `pista`, `motivo` y `cambiada_at`.

### Estados

`pedida` → `programada` → `intentando` → `reservada`, `fallida` o `dudosa`.
Además `anulada`. `dudosa` es un Bizum mandado sin final conocido: dice que se
mire en Bilbao Kirolak y no deja pedir otra vez.

## Lo que ve la gente

En `/partido`, con los cuatro dentro, en San Inazio, Artxanda o Zorrotza:

1. **«Reservar pista»** sale si se cumplen las tres (Adrián, 2026-12-29): juega
   el partido, está autorizado en la app de reservas (`users.booking_role`) y
   tiene guardada allí al menos una cuenta de Bilbao Kirolak. A los demás, sólo
   el estado. El servidor lo comprueba otra vez al pedirla.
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
5. Después, en la tarjeta, una línea por hora: «Pista programada · la reserva
   Dani», «Pista 5 reservada» o el motivo del fallo, con «Pedirla otra vez» si
   se puede.

**Nunca se pide sola al completarse el partido.** Es dinero de una persona:
pulsa ella, y además acepta el Bizum en su banco.

Con «otra libre» y sin «Días festivos», el bot va a dos pistas a la vez y
llegan dos Bizums: el formulario lo dice antes de confirmar. Lo elige quien
reserva; la app no lo decide por él.

## Cuando el partido cambia

| Pasa | Aún sin reservar | Ya reservada |
| --- | --- | --- |
| Se cancela | Se anula sola | Se avisa a quien pagó; la web no devuelve |
| Cambia día, hora, duración o sede | Se anula y se avisa a quien la pidió | Aviso de que la pista es la de antes |
| Se va uno | Sigue; se avisa a quien la pidió | Sigue |
| Se va quien la pidió | Se anula y se avisa al resto | Sigue; el aviso dice a nombre de quién está |
| Pasa de ranking a amistoso, o al revés | Cambia de tabla y de `id` (`_mudanza.js`): hay que llevarse la petición | Igual |

Anular a menos de 3 minutos de la apertura puede llegar tarde: el bot para si
no ha pulsado «Reservar». Mientras no conteste, la pantalla dice «Anulando».

## Los avisos

- Con todas las horas pedidas, los recordatorios `48h`, `reserva:1` y
  `reserva:2` sobran. Se marcan `omitido` en `partido_avisos` (y en
  `amistoso_avisos`), sin tocar sus reglas; si falla o se anula, se quitan las
  marcas que aún no hayan vencido.
- A quien reserva le avisa ya el panel, al momento.
- A los otros tres, `crearAviso` desde `cron-partidos`, con un tipo nuevo
  `reservas` en `cron_pendientes`: el lanzador llama en cinco minutos como
  mucho, y si está parado, la llamada de cada hora.

## Lado de `Scraping`

- El panel mira el buzón cada 15 s. El alta de `POST /api/reservations` se saca
  a una función que usan la ruta y el buzón: mismas validaciones y mismo turno
  (`oneAtATime`).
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

## Orden de construcción

1. Viboras: tablas, acciones (en `api/write.js` y `api/read.js`;
   `api/partidos.js` está en 599 de 600 líneas) y la tarjeta, con el panel
   simulado en la base local.
2. `Scraping`: buzón, cuentas y latido, contra las bases de usar y tirar de
   `tools/replica_panel`.
3. Cambios del partido y avisos.
4. Los dos juntos en local con el ensayo del bot (`DRY_RUN`), y una reserva de
   verdad que haga Adrián.

Se puede desplegar Viboras antes: sin latido, el botón no sale.
