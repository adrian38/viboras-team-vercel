# Valoraciones de partido, fiabilidad por votos y avisos a jugadores

Desde el 2026-10-17. Tres piezas que comparten tabla de avisos y campanita.

## Qué hace

1. **Valorar a los compañeros de pista.** Durante 14 días después de un
   partido, cada jugador con cuenta ve en la campanita **un** aviso por
   partido, «Valora el partido del dd/mm», que lleva a `/valorar?partido=<id>`.
   Allí hay dos preguntas que se contestan por separado: «¿Qué tal el
   ambiente?» (buen rollo / no tan bien) y «¿Estaban en su nivel?» (por debajo
   / en su nivel / por encima). El aviso sigue mientras falte alguna de las dos
   a alguno de los tres. Hasta el 2026-10-18 eran dos avisos por partido, uno
   por pregunta; Adrián pidió uno. Lleva los rivales de quien lo lee
   («… del 14/10 contra Alberto M y Mikel A»), para distinguir dos partidos
   del mismo día: `partidosParaValorar` devuelve `rivales` según en qué
   equipo jugó. Las respuestas son anónimas: el API nunca dice quién votó qué.
   Sólo cuentan partidos **jugados** (desde el 2026-10-17): los de liga sin
   jugar llevan 0-0 y salían en `/valorar` como tres «Partido del 05/10»
   iguales, y en la campanita. La lista de `/valorar` enseña también las dos
   parejas, para distinguir dos partidos del mismo día.

   **Desmarcar una respuesta guardada la borra** (2026-12-28). La pantalla la
   manda en `null` sólo si estaba guardada, y `guardarVoto` la quita; un campo
   que no viene se sigue conservando. Antes se quedaba en la base mientras
   salía «Guardado». Como un voto que ya no está no lo ve `RATING_VIEJO`,
   quitar uno de nivel recalcula el rating en el momento.

   **Desde el 2026-11-01 el ambiente tiene tres estados:** buen rollo, neutro y
   no tan bien. `ensureAvisosSchema()` migra el `CHECK` de `match_feedback`
   porque `CREATE TABLE IF NOT EXISTS` no modifica la tabla existente. El
   neutro cuenta como una valoración recibida, pero no como buen rollo: por eso
   entra en el denominador de la proporción que usan `/comunidad` y
   `/cuenta-nueva`. La pantalla nueva adapta la maqueta de Stitch con datos
   reales: el chip del partido sale de `events.name` y los badges son la
   categoría actual calculada por `vt-glicko.js` y `vt-categorias.js`, igual que
   en `/rating`. Si uno de esos datos no existe, no se pinta. Por eso no se
   copia literalmente «Oficial Padel Tour» ni un nivel de la maqueta cuando la
   base o el motor dicen otra cosa.

   **Desde el 2026-10-24, varios partidos del mismo día entre los mismos
   cuatro jugadores comparten un solo aviso** (Adrián: una revancha no debe
   doblar la notificación). `agruparPorDiaYJugadores` en `_avisos.js` junta
   los pendientes por `fecha + jugadoresIds` (ids ordenados, no nombres) y el
   aviso lleva todos los ids en el enlace: `/valorar?partido=345,346`. La
   página y `api/avisos.js` (`idsDe`, `partidosDe`) aceptan uno o varios ids
   separados por coma: una sola pantalla de preguntas vale para todos, y votar
   escribe la misma fila en `match_feedback` para cada partido del grupo. Un
   «otro» sólo sale marcado como ya valorado si lo está en **todos** los
   partidos del grupo, para que un hueco en uno solo siga pidiéndose. Probado
   en local insertando dos partidos del mismo día con los mismos cuatro: un
   solo `valorar:345,346` en la campanita, y un tercer partido con otros
   jugadores sigue saliendo aparte.

   **Desde el 2026-11-04 esas copias cuentan como una sola opinión también en
   los cálculos.** Antes, la interfaz cumplía la regla de una elección por día
   y grupo, pero `getNivelVotos`, `/cuenta`, `/comunidad` y el panel de admin
   sumaban las filas por partido: una revancha duplicaba tanto el ajuste del RD
   como los totales de ambiente. `match_feedback_por_dia`, creada por
   `ensureAvisosSchema()`, agrupa por fecha + los cuatro ids ordenados + quien
   vota + quien recibe. Las filas físicas siguen existiendo para completar
   todos los partidos del aviso, pero las cuatro lecturas consumen la opinión
   lógica. Verificado en una transacción local: tres filas físicas —dos
   revanchas con el mismo cuarteto y otro partido con un cuarteto distinto—
   dieron dos opiniones, un buen rollo, un neutro y neto de nivel cero.
2. **El nivel mueve la fiabilidad.** Desde el 2026-11-01, sólo «en su nivel»
   sube la fiabilidad (baja el RD). Tanto «por encima» como «por debajo» dicen
   que el rating no representa bien al jugador y bajan la fiabilidad (suben el
   RD), para que sus siguientes partidos puedan llevarlo antes a su sitio. El
   voto no mueve el rating directamente. El ambiente se guarda y **no cuenta**
   en nada todavía.
3. **Editar un resultado** lo pueden hacer los cuatro jugadores del partido y
   los administradores. **Desde el 2026-10-18 sólo se avisa si cambia el
   marcador y lo cambia uno de los jugadores del partido** (lo pidió Adrián):
   a los demás jugadores les llega «<Nombre> cambió el resultado de vuestro
   partido del dd/mm. Compruébalo.». Corregir la fecha o un nombre sin tocar
   el marcador no avisa, y un administrador que no juega ese partido tampoco.
   Los sets de antes los lee el propio `UPDATE` (`UPDATE … FROM`, que ve la
   fila previa), no lo que manda la página: `editado` en `write.js`. Probado
   en local con los cuatro casos.
4. **Meter un partido por primera vez también avisa «compruébalo».** Hasta el
   2026-10-24 el único aviso al insertar era el push de «¿Qué tal el partido?
   Valora a tus compañeros» (`avisarPartidoNuevo`), que no se guarda en la
   campanita: un push perdido no dejaba rastro. Adrián pidió que la primera
   carga avisara igual que una edición posterior, para poder comprobar el
   marcador desde el principio: `avisarResultadoNuevo` (`_avisos.js`) manda el
   mismo aviso guardado + push que `avisarEdicion` («<Nombre> metió el
   resultado de vuestro partido del dd/mm. Compruébalo.»), a los otros tres.
   Sin «antes» que comparar, avisa siempre, lo meta un jugador o un
   administrador (a diferencia de editar, que solo avisa si lo cambia un
   jugador). Las dos funciones comparten `avisarResultado` por dentro; solo
   cambia el verbo. Probado en local: insertar un partido nuevo deja un
   `aviso:<id>` en la tabla para los otros tres y aparece en
   `/api/auth?action=notifications`.

Además de la campanita, en `/history` cada partido propio de los últimos 14
días lleva un botón «Valorar» que entra a `/valorar` con lo ya elegido marcado
(se puede cambiar). Se reconoce el partido por su id, que `getResults` manda
desde el 2026-10-17; antes era por fecha y cuatro nombres, y una revancha
del mismo día con las mismas parejas se confundía.

El ambiente recibido se ve, por ahora, sólo en la pantalla Jugadores del panel
de administración (`admin-jugadores.js`): «👍 n · 👎 m» en la lista y una
sección «Ambiente» en Editar. Sale de `getAmbiente` en `read.js`, sólo para
admin y sólo con cuentas.

## Privacidad

Cada uno sólo ve sus propias elecciones: `/api/avisos?action=partido` devuelve
lo que votó quien pregunta y nada de los demás (comprobado en local: Álvaro
vota a Julio y Julio, al abrir el mismo partido, no ve nada). Ninguna pantalla
enseña votos ajenos.

**El límite:** el motor de rating corre en el navegador, así que
`getNivelVotos` manda a cualquier miembro la suma de votos de nivel por
jugador y día (no quién votó). Quien abra las herramientas del navegador puede
leerla, y en un día de un solo partido a veces se deduce mucho. Cerrarlo del
todo obliga a calcular el rating en el servidor.

## Dónde vive

| Pieza | Fichero |
| --- | --- |
| Tablas `match_feedback` y `avisos` | `api/_avisos.js`, `ensureAvisosSchema()` |
| Avisos de la campanita | `api/_avisos.js` `avisosDeJugador`, reunido en `avisosDeCampana` (`api/_campana.js`), que sirve `notifications` de `api/auth.js` |
| Los mismos avisos como push al móvil | [[avisos_push]] |
| Valorar y marcar visto | `api/avisos.js` (función serverless nueva) |
| Votos agregados para el motor | `api/read.js` `getNivelVotos` |
| Ajuste del RD | `nivel-votos.js`, cargado por `rating.html` y `players.html` |
| Permiso de editar y aviso | `api/write.js` `updateExistingMatch` / `editado` |
| Botón «Editar» para jugadores | `history.html` (`juegaEn`) |

## Decisiones que parecen errores

- **El esquema no está en `ensureSchema()`** (`_db.js`), contra lo que dice
  [[esquema_duplicado_y_desfasado]]: esa función está en el techo de tamaño y
  el trinquete no la deja crecer ([[tamano_del_codigo_y_trinquete]]). Es el
  mismo arreglo que `ensureAuthSchema`. `scripts/schema.sql` tampoco las tiene.
- **El motor no se tocó por dentro.** `updatePeriod`, `calculateEngineRatings`,
  `buildDailyHistoricalSeries` y `players.html` entero están perdonados en el
  baseline. Se cambiaron tres líneas por página sin añadir ninguna: la llamada
  a `updatePeriod` lleva detrás `window.vtNivel.ajustar(...)` en la misma
  línea, y la carga de partidos espera a `window.vtNivel.listo`. Por eso
  `nivel-votos.js` va **antes** del script de la página, no después.
- **El ajuste es por día y jugador, no por partido.** Cada día con votos,
  después de `updatePeriod`: `RD × (1 − 0,03 × neto)`, con neto = votos a favor
   de que está en su nivel − votos que dicen que está por encima o por debajo,
   entre `MIN_RD` y `MAX_RD`. El rating del día no cambia; lo que cambia es
   cuánto se moverá en los partidos siguientes.
  La mecánica se auditó en local el 2026-10-17 con la regla anterior: el ajuste
  se aplicaba una sola vez por día y no movía el rating de ese día. La regla
  actual se comprobó el 2026-11-01 sobre 75 votos locales (55 «en su nivel», 3
  «por debajo» y 17 «por encima»): el API y el `SELECT` dieron las mismas 26
  combinaciones día/jugador, 21 con neto positivo y 5 con neto negativo, entre
  −4 y +4. En una prueba aislada con RD 200, un voto «en su nivel» dio 194 y
  uno discrepante dio 206. Votos sólo de ambiente, de alguien que no jugó o a
  alguien que no jugó: no cuentan.
- **Los rivales también notan el voto, en el partido siguiente.** El día del
  voto sólo cambia el RD del votado. Después, quien juega contra él usa ese RD
  en el cálculo: en la auditoría, Álvaro ganó 49,54 en vez de 49,95. Es el
  motor de siempre (un rival menos fiable cuenta menos), no un efecto aparte.
- **`rating-test.html` no lo usa.** Es un banco de pruebas con partidos
  escritos a mano; las cuatro primitivas siguen idénticas
  ([[motor_de_rating_duplicado]]).
- **Un voto deja de contar si el jugador sale del partido.** Al editar y
  cambiar a alguien, `getNivelVotos` y los pendientes sólo cuentan votos entre
  los cuatro jugadores actuales.
- **La lista de avisos sólo está en `/tablon`** (`#vtAvisos`); hasta el
  2026-11-02 era la campanita de `index.html` ([[barra_de_navegacion]]). Los
  avisos de valorar se calculan
  al vuelo; los de edición se guardan en `avisos` y se marcan vistos al
  pulsarlos (`sendBeacon` a `/api/avisos?action=visto`). El máximo en la
  bandeja es de 7 días, también para los recordatorios de valorar.
- **El permiso de editar mira los jugadores de antes de la edición**, no los
  de después: si no, cualquiera se metería en un partido ajeno poniéndose en él.
  Y desde el 2026-12-07 mira también los de después (Adrián: editar, solo
  los jugadores del partido o un administrador): un jugador que edita tiene
  que seguir siendo uno de los cuatro. Antes podía cambiarlos a todos, salir
  él y dejar un partido de otros, lo mismo que `noJuegaEn` cierra al subir
  uno nuevo. `updateExistingMatch` devuelve `fuera` y `submitResult` responde
  403 «No puedes quitarte del partido al editarlo». Probado en local con una
  cuenta de miembro: quitarse, 403; editar quedándose, 200.
- **Subir un resultado nuevo es también de los cuatro jugadores y de los
  administradores** (Adrián, 2026-12-07). Hasta entonces bastaba con tener
  sesión: cualquiera metía un partido de otros cuatro y les movía el rating.
  La regla está una vez, en `noJuegaEn` (`api/_resultado.js`), y la usan
  `submitResult` y `submitResults`; en un lote, el primer partido ajeno
  rechaza el envío entero con su `indice` y no se guarda ninguno. Probado en
  local con una cuenta de miembro y otra de administrador.

## Trampas al probar

- `matches.date` es texto `DD/MM/AAAA` (y algún `AAAA-MM-DD`): toda consulta
  por fecha pasa por el `CASE` que convierte los dos y deja lo demás en NULL.
- **No mandar nombres con tilde con `curl` desde Git Bash**: llegan mal
  codificados y `getOrCreatePlayerId` crea jugadores basura («�lvaro»). Los
  cuerpos con nombres, desde Node. Hay tres jugadores así en la copia local
  (549, 550, 551 «�lvaro») de antes de esta prueba. Ojo: un nombre mal
  codificado **reutiliza** el basura que ya exista, así que antes de borrar
  «lo que creó la prueba» hay que mirar si ya estaba (pasó con el 551).
- Si la edición no encuentra la fila original (otro la editó mientras tanto,
  o un nombre cambió), el API responde **409** «Alguien ha editado este
  partido… vuelve a intentarlo» y `history.html` recarga la tabla. Hasta el
  2026-10-17 insertaba un partido nuevo, que lo duplicaba. La fila se busca
  por su id y, además, por la fecha y los cuatro jugadores de antes: si no
  coinciden es que otro la cambió. Borrar funciona igual. Antes no había id
  y una revancha del mismo día se editaba y se borraba a la vez que la
  otra. La edición manda también el formato: sin él, un partido con super
  tie-break pasaba a normal y el tercer set se validaba como uno de 7 juegos.
