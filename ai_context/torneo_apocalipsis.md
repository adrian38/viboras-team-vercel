# El torneo Apocalipsis

Escrito el 2026-12-03, al construir la modalidad a partir del documento
«Implementación de una nueva modalidad de torneo: Apocalipsis» que pasó
Adrián. Parejas fijas, dos grupos, fase de grupos cruzada, una jornada de
semifinales y cruces, y una jornada final en la que **todas** las parejas
juegan por un puesto. Cinco partidos por pareja; nadie queda eliminado.

## Dónde vive

| Pieza | Fichero |
| --- | --- |
| Reglas provisionales, centralizadas: formatos, puntos, desempates, 7.º y 8.º | `api/_apocalipsis-reglas.js` |
| Formar parejas y repartir grupos, sin base | `api/_apocalipsis-parejas.js` |
| Calendario, clasificación de grupo, estados y permisos, sin base | `api/_apocalipsis-motor.js` |
| Semifinales, final, clasificación definitiva y qué cambiar al corregir, sin base | `api/_apocalipsis-cuadro.js` |
| Esquema, leer, guardar, empezar, aplicar cambios | `api/_apocalipsis.js` |
| Validar y preparar (jugadores, parejas, grupos) | `api/_apocalipsis-preparar.js` |
| Lo que recibe la pantalla | `api/_apocalipsis-vista.js` |
| Las acciones del API | `api/_apocalipsis-api.js` |
| Pruebas del motor (en `npm run check`) | `tools/apocalipsis.mjs` |
| Pantalla del torneo | `front/pantallas/apocalipsis/` |
| Crear y configurar (administradores) | `front/pantallas/apocalipsis-nuevo/` |
| El cuadro en forma de cartel, sólo para ver | `front/pantallas/apocalipsis-cartel/` |

`read.js` y `write.js` sólo tienen el `case`: `getApocalipsisLista`,
`getApocalipsis` y `write?action=apocalipsis` con un `op` (`crear`,
`configurar`, `jugadores`, `generarParejas`, `guardarParejas`,
`confirmarParejas`, `generarGrupos`, `guardarGrupos`, `iniciar`, `cancelar`,
`resultado`, `desempate`, `generarSemis`, `generarFinal`). Leer, cualquiera con
sesión; escribir, sólo administradores, como el pozo.

Se entra por `/pozo`, que ahora tiene arriba los segmentos Pozo | Apocalipsis,
y desde `/tournaments` («Ver el torneo»).

## Invitados: alguien de fuera del grupo

En el primer torneo de prueba en `dev` jugaban dos de fuera del grupo y no
había forma de meterlos: ocuparon su sitio dos fichas de prueba (Silvia,
2026-12-03). Los partidos apuntan a
`players` con clave ajena, así que un invitado necesita su ficha:

- La crea `crearInvitado` (`op: invitado`, sólo administradores) con
  `active = FALSE` e `invitado = TRUE`. Inactivo, no sale en `getNames` y por
  tanto en ningún desplegable, ni en `/rating`, `/ranking`, `/comunidad` o
  `/statistics` (salvo «Incluir no activos»). Sí sale en los partidos del
  torneo y en el historial, que es donde jugó.
- **Lo mínimo es nivel y posición** (Adrián): el nivel de la prueba de BK da
  su `initial_rating` (`RATING_DE_PARTIDA`, el mismo que un alta nueva) y la
  posición es su `court_side`. Después se recalcula el rating de todos para
  que tenga número ya, no a la siguiente pasada del cron.
- En la pantalla, nivel y posición son casillas sin ninguna marcada: marcar
  una por defecto sería inventarse el nivel de alguien que no conocemos.
- Sólo crea la ficha. Al torneo entra en el borrador de participantes, como
  cualquier nombre: inscrito, a reservas o elegido en la fila de otro, que es
  una sustitución y **conserva las parejas y los grupos**.
- Un nombre que ya existe no se crea: si es del grupo o ya vino de invitado,
  se busca en «Añadir jugador», que trae también los invitados de otros
  torneos (`invitados` en `getApocalipsis`, sólo para administradores).
- En la administración de jugadores sale como **«Invitado»**, no «De baja».
- La columna `players.invitado` la crea `ensureApocalipsisSchema()`; la lista
  de jugadores del panel la asegura antes de leerla.

Si algún día pasa a activo, ya es uno más del grupo: `invitado` se queda en
`TRUE`, pero todo lo que lo lee pide además `NOT active`.

## El modelo, y lo que se cambió en el esquema

Igual que el pozo: una fila de `events` y sus partidos son filas normales de
`matches`. `round` es la jornada (1…J de grupos, J+1 semifinales, J+2 final) y
`court` el número de cruce, no la pista del club: la 1 es la semifinal 1 y la
final. Los nombres de las pistas del club van en la configuración
(`config.pistas[court - 1]`). Los juegos, en `set1_team1` / `set1_team2`, con
formato `timed_games`.

Lo que el pozo no tiene —jugadores con su lado en este torneo, reservas,
parejas, grupos, orden a mano de los empates, quién pasa en un empate de
eliminatoria, qué fases se han abierto— va en **`events.apocalipsis_config`
(JSONB)**, que sólo lee `_apocalipsis.js`.

Cambios de esquema, autorizados por Adrián el 2026-12-03, en
`ensureApocalipsisSchema()` y no en `ensureSchema()`:

- **El CHECK de `events.type` se rehace** para aceptar `apocalipsis`, una sola
  vez y sólo si le falta. No borra datos: amplía lo aceptado, como
  `users_status_check`. `ensureSchema()` sigue creando el CHECK viejo en una
  base vacía; el de aquí lo amplía después.
- `ALTER TABLE events ADD COLUMN IF NOT EXISTS apocalipsis_config JSONB`.

`apocalipsis` está además en `EVENTOS_DE_TORNEO` (`api/_db.js`), así que sus
partidos no se editan como sueltos (`submitResult` y `deleteResult` dan 403
`es_de_torneo`) y el panel lo puede borrar; en `TORNEOS` de `vt-glicko.js` y
en `TIPOS_DE_RATING` de `_lecturas.js`, así que **no mueve el rating**; y en
`TORNEOS` de `ranking.js`, así que **cuenta un punto de Actividad como un
pozo** (decisión de Adrián, 2026-12-03: «cuenta lo mismo que el pozo»).

## Estados

`borrador → inscripciones → parejas → preparado → clasificatoria →
semifinales → final → finalizado`, y `cancelado` desde cualquiera. No se
guardan: salen de la configuración y los partidos (`estadoDe`). Cada `op`
pide un permiso y `PERMITIDAS` dice cuáles da cada estado; fuera de ahí, 409
`estado`. Empezado el torneo, las parejas y los grupos ya no se tocan, y las
cuatro tarjetas de preparación desaparecen de la pantalla.

## El calendario de grupos: rival y pista a la vez

Cada jornada, la pareja i del grupo A juega contra una del B, sin repetir
cruce, y **ninguna pareja vuelve a una pista en la que ya jugó**. La primera
versión (rival i+j, pista i−j, módulo n) lo cumplía para A pero no para B con
grupos de 4: B1 repetía la pista 1 en la 3.ª jornada. Se vio al empezar un
torneo de prueba.

- Con 5 por grupo, sumar y restar módulo 5 vale para las dos.
- Con 4 no hay fórmula lineal que valga. Una búsqueda exhaustiva dio esta:
  rival `i XOR j` y pista `i XOR [0,2,3,1][j]`, que aguanta las cuatro
  jornadas. Está en `cruceDeJornada`.

## El cuadro

Lo explica la cabecera de `_apocalipsis-cuadro.js`. Semifinales: 1.º A–2.º B,
1.º B–2.º A, y el k.º A contra el k.º B. Final: ganadoras de semis (1.º y
2.º), perdedoras (3.º y 4.º), ganadoras de terceros y cuartos (5.º y 6.º) y,
con 16, perdedoras de terceros y cuartos (7.º y 8.º). Con 20 hay tres
candidatas para el 7.º y 8.º: `seleccionPuestos7y8`. La que queda fuera juega
el 9.º y 10.º contra la perdedora de quintos.

Los grupos sí salen solos al **confirmar las parejas**, con el método de la
configuración (a mano parte de los equilibrados; sin rating de alguien, por
sorteo). Antes había que pulsar «Equilibrados por rating» o «Sorteo» y el
primer torneo de prueba en `dev` se quedó en «Faltan los grupos» sin que se
viera que el paso siguiente eran esos botones (Silvia, 2026-12-03). Si se vuelve a confirmar tras una
sustitución, los grupos que había se quedan.

Las fases no se forman solas: un administrador pulsa «Formar semifinales» y
«Formar la jornada final» (`t.fases`). Hasta entonces el cuadro enseña qué se
jugará en cada pista, sin nombres.

## El cartel

`/apocalipsis-cartel?id=N` (botón «Ver cartel» en la tarjeta «Cuadro»)
pinta el mismo `getApocalipsis` como el cartel en papel del grupo, sobre el
fondo que dio Adrián (`fondo.webp`, 378 KB, sacado de su `fondo.jpeg` de
1213×1296). **Sólo pinta**: los resultados se apuntan en `/apocalipsis`
(decisión de Adrián, 2026-12-04). Lo que aún no se ha jugado sale en blanco;
no hay casilla rellena con un dato que la base no tenga.

| Casilla | De dónde sale |
| --- | --- |
| Grupo A y B, en el centro | `clasificaciones`, cuando la jornada de semifinales está formada; antes sólo «1.º», «2.º»… vacíos |
| Cajas amarillas (Semifinal 1, 2, Terceros, Cuartos, Quintos) | la jornada `semifinales`, pista a pista; sin formar, «1.º A / 2.º B» como `cruceSinFormar` de la pantalla |
| Cajas de puesto (Final, bronce, 5.º, 7.º, 9.º) | la jornada `final`, pista a pista: 1 final, 2 bronce, 3 el 5.º, 4 el 7.º, 5 el 9.º |
| Medallas 1, 3, 5, 7, 9 | quien gana (`gana`) cada partido de esa pista de la final |
| Clasificación final 01…N | `final`, que el API sólo da con el torneo `finalizado` |

Dos cosas que costó ver:

- **El alto lo da el contenido, no la imagen.** Con `aspect-ratio` de la
  imagen, a 900 px el cartel se quedaba en 961 de alto y la clasificación
  seguía hasta 1171, encima de la nota de debajo (Adrián, 2026-12-04). Se
  compactó como el cartel en papel: el cuadro empieza justo bajo el logo y
  ahora mide 1,2 veces su ancho con 16 jugadores y 1,35 con 20.
- **Aun así es más alto que la imagen** (1,07). Con `background-size:cover` la imagen
  crecía y el logo bajaba hasta pisar el título. Va dos veces a su ancho:
  `::before` pegada arriba (el logo) y `::after` pegada abajo (las palas),
  cada una fundida con una máscara hacia el gris del centro.
- **Escala como una imagen**: todo va en `cqw`. En un móvil de 320 px el
  cartel mide 296 px y las letras unos 5 px; se lee ampliando con los dedos.
  Se abre tocándolo o con la lupa de su esquina, que también funciona por teclado.
  El visor compartido (`vtVisor.abrir`) amplía la copia hasta 4 veces con dos
  dedos. Si cambia el tamaño de la ventana, vuelve a encajar y centrar la
  copia. Los nombres saltan de línea en el cuadro y la clasificación.
- Si falla la petición, `vtApi.pedir` da un mensaje para la nota de error.
  La lupa y «Compartir por WhatsApp» aparecen sólo después de pintar el torneo.

### Mandarlo por WhatsApp

Desde el 2026-12-28 el botón verde manda **la imagen**, no un enlace: en el
grupo se ve sin entrar en la app. La hace `cartel-imagen.js` (1200 px de ancho).

- **Se repinta en un `<canvas>`**, leyendo dónde ha puesto el navegador cada
  caja y cada línea en una copia fuera de la vista. La vía corta, un SVG con
  `foreignObject`, se descartó por Safari.
- **Un cambio de color o de tamaño llega solo a la imagen; uno de forma, no.**
  La máscara del fondo y la raya entre cajas están escritas en los dos sitios,
  y un adorno nuevo habría que enseñárselo a `cartel-imagen.js`. Nadie lo
  vigila: tras tocar el CSS del cartel, mirar la imagen.
- **Se prepara al pintar el cartel, no al pulsar.** Safari sólo deja abrir la
  hoja de compartir justo después del toque.
- En el móvil va en JPEG (unos 800 KB) por la hoja del sistema. En escritorio
  se copia en PNG, lo único que admite el portapapeles, y se pega en el chat;
  si el navegador no deja, se descarga.

Comprobado en local el 2026-12-04 con torneos de 16 y 20 jugadores en
preparación, grupos, semifinales, final a medias y terminado: ninguna pieza
sale del cartel a 320 px ni a 900, y las cajas del torneo 20 coinciden una a
una con su `getApocalipsis`.

## Lo provisional

Todo vive en `_apocalipsis-reglas.js` para cambiarlo en un sitio, y la
pantalla lo dice en «Reglas de este torneo». **El grupo no lo ha confirmado**:

- Puntos: ganar 3, perder 0, configurables por torneo. El 1 del empate sigue
  en la configuración y sólo cuenta para un empate guardado antes del 2026-12-04;
  `/apocalipsis-nuevo` ya no lo pregunta y manda el que había, entre perder y
  ganar, que es lo que valida el servidor.
- Desempates: puntos → diferencia → juegos a favor → partidos ganados; lo que
  siga empatado lo ordena un administrador. Orden configurable. La etiqueta
  «empate» y «Ordenar las empatadas» salen **sólo con la fase de grupos
  jugada entera** (`porOrdenar` en la vista, `faltaEnClasificatoria` en el
  motor). Hasta el 2026-12-04 salían en cuanto dos filas igualaban, es decir,
  en todas las filas antes del primer partido: a 0-0 todas empatan en todo.
  A media fase las igualadas siguen sin sombrearse como «pasa», pero sin
  etiqueta.
- **Un empate a juegos no vale, en ninguna fase** (Silvia y Adrián,
  2026-12-04; esto sí está decidido): se juega la bola de oro y se apunta
  cómo queda, igual que en el pozo. El API lo rechaza con el mismo mensaje y
  el editor deja «Guardar» apagado; las tablas ya no tienen columna de
  empatados. Hasta ese día un empate valía en grupos (con su punto) y en una
  eliminatoria el administrador decía quién pasaba (`config.resoluciones`).
  El motor, la vista y `tools/apocalipsis.mjs` siguen sabiendo contar un
  empate guardado antes: no había ninguno (el torneo 6 de `dev` tenía 20
  marcadores y ningún empate), pero así uno viejo no rompe la tabla.
- Parejas: equilibradas por rating, sorteo libre, sorteo por mitades o a mano.
  Los métodos automáticos respetan drive / revés / ambos. Si sobran jugadores
  fijos de un lado, se avisa con sus nombres.
- Grupos: equilibrados (serpiente A B B A sobre la media), sorteo o a mano.
- 7.º y 8.º con 20: de las tres candidatas pasan dos de grupos distintos; si se
  repite grupo, la mejor clasificada en la fase de grupos.

## Sorteo por mitades

Adrián y Dani distinguieron el sorteo libre del que querían probar para el
siguiente torneo (2026-12-04). «Sorteo por mitades» ordena a los inscritos por
`players.rating` de mayor a menor, por id si empatan, y forma dos mitades de
8 o de 10. Cada pareja mezcla una persona de cada mitad.

El motor cuenta los emparejamientos completos que quedan tras cada cruce
compatible. Sortea cada cruce en proporción a ese número, de modo que cada
emparejamiento válido tiene la misma probabilidad. Si ambos pueden jugar
a los dos lados, también se sortea quién juega en drive. Si a alguien le
falta rating, se indica quién y se puede elegir el sorteo libre.

El método se puede guardar en la configuración de parejas o lanzar con su
botón en la preparación. El servidor reserva `conflicto` para revisiones
concurrentes y usa `parejas_imposibles` cuando el sorteo rechaza los datos,
para que la pantalla muestre el motivo real. El método de grupos es
independiente.

## Corregir un resultado

Un resultado anterior cambia la tabla, la tabla cambia los cruces, y un cruce
distinto ya no es el mismo partido. `simular` calcula qué cruces guardados
cambian. Si alguno con marcador se perdería, la escritura para con 409
`dependientes`, la pantalla pregunta «¿Rehacer los cruces?» con cuántos se
pierden, y sólo con `confirmar` se hace. Los cruces que no cambian conservan
su marcador.

Confirmar vale para la revisión que se enseñó (`rev`, como en el pozo): si
otra persona guardó con el diálogo abierto, sale `conflicto`. Hasta el
2026-12-28 no se miraba. Lo que se guarda entero —`jugadores`,
`guardarParejas`, `guardarGrupos`, `configurar`— también manda la `rev` que se
veía (`evento.rev`), porque una pantalla vieja pisaba lo de otra persona. Los
marcadores sueltos no la mandan **a propósito**: varias personas apuntan
pistas a la vez.

**Una corrección que deja un empate en todo** (por ejemplo, pasar un 6-1 a
6-0 y que dos parejas de B queden iguales en todos los criterios) desharía el
cuadro entero hasta ordenarlas: 10 marcadores en el de 20. Para no perderlos,
el servidor responde 409 `empate` con el grupo y las parejas, la pantalla pide
el orden con el mismo diálogo de «Ordenar las empatadas», y reenvía el
resultado con `desempates`. Si con ese orden el cuadro sale igual, no se
pierde nada.

## Dos administradores a la vez

Con el driver HTTP cada sentencia es su propia transacción. Dos «Formar
semifinales» casi simultáneos leyeron el mismo torneo y **crearon las
semifinales dos veces** (8 partidos en lugar de 4). Se vio en la prueba del
2026-12-03.

Arreglo: la configuración lleva un número de revisión, `rev`. Toda escritura
guarda la configuración con `WHERE rev = la que leyó` y la sube. Si no entra,
lanza `Conflicto` y el API responde 409 `conflicto`; la pantalla recarga y
dice que no se guardó. En `aplicar` la configuración se guarda **antes** de
tocar ningún partido, y el marcador de la petición va detrás. `empezar` hace lo
mismo dentro de su única sentencia. No se puso un índice único en `matches`
porque también lo usa el pozo.

## Cómo se verificó (2026-12-03, entorno local)

- `node tools/apocalipsis.mjs`: 153 comprobaciones. Torneos completos de 16 y
  20, 3 y 4 jornadas, pistas sin repetir, las ocho combinaciones del 7.º–10.º,
  conflictos de lados, empates y resultados corregidos.
- Por el API, contra Postgres local:
  - un 16 entero con dos empates de grupo ordenados a mano y una semifinal
    empatada (sin ganador da 400; con él, pasa la elegida);
  - un 20 entero, con un 7.º y 8.º de tres candidatas del mismo grupo;
  - correcciones con y sin dependientes, y la del empate (0 marcadores
    perdidos);
  - doble `iniciar` en paralelo: 12 creados y 0;
  - doble «Formar la jornada final»: 200 y 409 `conflicto`;
  - un miembro recibe 403 al escribir y sin sesión hay 401;
  - borrar desde el panel se lleva el torneo y sus 12 partidos.
- En el navegador, a 1024 y 375 px, sin desbordes fuera de las
  `.vt-table-wrap`:
  - crear desde `/apocalipsis-nuevo`;
  - cambiar lados, parejas, grupos y empezar;
  - corregir con el diálogo de empate y con el de cruces, también cancelando;
  - `/pozo` sigue pintando sus 20 partidos;
  - `/tournaments` enlaza y «Atrás» vuelve.
- `/rating`: las 42 filas idénticas antes y después de 57 partidos de
  Apocalipsis. `/ranking`: +1 de Actividad por torneo terminado a cada
  participante (+2 a los 16 que jugaron los dos). Un torneo empezado sin
  resultados no suma.

## Lo que no se ha probado

- **Nada contra Neon**, ni `dev` ni producción: ni la migración del CHECK ni
  la columna. El primer arranque en frío en `dev` la hará.
- La concurrencia, sólo contra el Postgres local. La lógica (revisión en el
  `WHERE`) no depende del driver, pero no se ha visto con el HTTP de Neon.
- Avisos push y correos: el Apocalipsis no manda ninguno.
- Una partida de 4 jornadas por el API: sólo en el motor.

## Conocido y sin arreglar

- `/pozo` pliega la ronda del partido que se edita si no es la última, igual
  que hacía el Apocalipsis antes de arreglarlo aquí. No se tocó por no mezclar
  cambios.
- La tabla de un grupo no marca qué orden se puso a mano.

## Carga de la lista

`getApocalipsisLista` lee los eventos y pide sus partidos juntos con
`partidosPorEvento`. Los agrupa por evento y conserva el orden por jornada
y pista que usa el detalle. Un torneo sin partidos mantiene su lista
vacía y se calcula su estado con el mismo motor. Con 15 torneos locales
el listado pasó de 16 lecturas de datos a 2.
