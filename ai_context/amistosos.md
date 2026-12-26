# Amistosos: aparte de todo lo que cuenta

Diseño cerrado con Adrián el 2026-12-10. Se construye por fases; al final de
la nota está qué fase está hecha. Lo que aún no esté hecho es el plan, no la
aplicación.

## La regla

> Un amistoso no cuenta para nada del grupo: ni ranking, ni rating, ni
> fiabilidad, ni estadísticas, ni perfil, ni comunidad, ni valoraciones. Sólo
> los amistosos admiten invitados; un partido de ranking no los tiene nunca.
> Su convocatoria, sus plazas, sus invitados, si se jugó y su marcador viven
> en tablas de amistosos, y nada de lo que existía antes los lee.

Sustituye a la del 2026-12-01 («de un amistoso no se sube el resultado»,
[[partidos_previstos]]): ahora el marcador se puede apuntar, pero es opcional
y no sale de sus tablas.

## Por qué tablas propias, también antes del partido

Primero se pensó separar sólo lo de después (el marcador) y dejar la
convocatoria en `partidos_previstos`. Los invitados lo impidieron:

- `partido_plazas.player_id` es `NOT NULL` y apunta a `players`, y unas 30
  consultas en 7 ficheros cuentan plazas sobre esa tabla (libres, espera,
  avisos, cron, puesto). Un invitado en otra tabla dejaría su puesto «libre»
  para todas ellas; meterlo ahí obligaría a tocarlas todas.
- Darle una ficha de `players`, como al invitado del Apocalipsis, no vale para
  quien se apunta solo por un enlace: `players.name` es único (dos «Juan» en
  partidos distintos chocan), el error diría qué nombres son del grupo, y un
  desconocido estaría creando filas en la tabla central.

Y el marcador no puede pasar por `matches` ni por `getResults`: esa respuesta
la leen `/history`, `/players`, `/statistics` y `/tournaments`, y `/players`
y `/statistics` **calculan el rating en el navegador con ella**. Un amistoso
ahí acabaría en el cálculo aunque el servidor lo marcara.

Así que el amistoso entero va aparte. El precio es repetir la lógica de
servidor de las convocatorias (SQL y flujo). Se reutiliza lo que no es SQL:
horario, sedes, niveles, la tarjeta, compartir, `vtMarcador`, push.

## Tablas

| Tabla | Qué guarda |
| --- | --- |
| `amistosos` | La convocatoria: fecha, duración, sede, niveles, creador, cancelación; más adelante su token de enlace, su estado tras jugarse y su mudanza |
| `amistoso_plazas` | Cada puesto: un socio **o** un invitado (un `CHECK` exige uno de los dos desde la fase 3) |
| `amistoso_espera` | La lista de espera, sólo de socios |
| `amistoso_avisos` | Qué recordatorios ya salieron, para no repetirlos |
| `amistoso_invitados` | Fase 3: nombre, nivel dicho por él, contacto con su consentimiento, hash de su token |
| `amistoso_partidos` | Fases 4 y 5: resultados, con convocatoria o sin ella; sets que pueden quedar vacíos |
| `amistoso_mudanzas` | Fase 2: de qué tabla e id viene un partido que cambió de tipo |

Ninguna escribe en `partidos_previstos`, `partido_plazas`, `matches` ni
`players`, salvo la mudanza de la fase 2, que es justo eso.

## Cambio de tipo (fase 2)

Para ser de ranking hace falta **los cuatro socios y el marcador completo**
según `api/_score.js`. Con un invitado, a medias o sin marcador, sólo
amistoso. Un partido de torneo no cambia nunca.

| Cuándo | Cómo | Quién |
| --- | --- | --- |
| Convocatoria antes de empezar | Editar → tipo: el partido se muda de tabla | Quien lo creó y los administradores |
| Terminada y sin resolver | Al meter el resultado se elige el tipo; si no es el suyo, se muda y se guarda en la misma sentencia | Quien hoy puede meter el resultado |
| Resultado ya guardado | Historial → «Pasar a amistoso» / «Pasar a ranking», con `.vt-dialogo` | Los cuatro y los administradores, como borrar |
| Subido a mano sin convocatoria | Se elige al subir; si estaba mal, la fila de arriba | Quien lo sube |

Mientras se juega no se cambia, igual que no se edita.

- **Mudanza**: convocatoria, plazas, espera y marcas de avisos pasan en una
  sentencia. El origen no se borra: queda cancelado sin aviso de cancelación,
  `amistoso_mudanzas` apunta al destino y el enlace viejo lleva allí. Los
  apuntados reciben el «ha cambiado» de siempre. Amistoso → ranking sólo sin
  invitados (si los hay, el servidor dice quiénes). Volver a ranking crea fila
  nueva en `partidos_previstos`.
- **Resultado de ranking → amistoso**: se bloquea la fila, se copia a
  `amistoso_partidos`, se borra de `matches` con la función del borrado y se
  recalcula el rating. Se borran sus valoraciones (votan el RD); el diálogo
  dice cuántas. La convocatoria sigue al resultado: si no le quedan otros de
  ranking, se muda a amistosos ya jugada, **sin reabrirse**. Los otros tres
  reciben un aviso en la campanita. Decisiones de Adrián, 2026-12-10.
- **Amistoso → ranking**: al revés, sólo si cumple la regla; si no, se dice
  qué invitado o qué set falla.
- Un `apuntarme` que llegue durante la mudanza podría quedar en el partido
  cancelado, como ya pasa al cancelar: se comprueba el estado tras crear la
  plaza.

## Después del partido (fase 4)

- Los terminados con los cuatro salen en «Jugados» de `/partidos`, mezclados
  en la página (el servidor de «Jugados» no se toca), con «Meter resultado»,
  «Se jugó sin marcador» y «No se jugó». La hora de fin sola no confirma que se
  jugó. Sin los cuatro, como hoy: «Se quedó sin los cuatro».
- Marcador **a medias permitido** (6-4 3-6 y se acabó la hora). Su validación
  vive en el módulo de amistosos, no en `_score.js`.
- **Hay recordatorio**, sólo para socios.
- Una sola marca de resultado por partido en la primera versión.

## Dónde se ven (fase 5)

- **Historial**: segmentos «Ranking | Amistosos», Ranking primero y por
  defecto, el elegido en la URL. Misma tabla y filtros; invitados como
  «Nombre (invitado)», fuera del filtro de jugador; «Sin marcador»; sin
  «Valorar» ni descarga; «Registro oficial» sólo en Ranking. Lo ve **todo el
  grupo** (Adrián). Su código, en fichero aparte: `history.js` tiene 481 de
  600 líneas.
- **«Mis amistosos»**: botón junto a «Ver partidos abiertos del grupo», abre
  el Historial en Amistosos filtrado por ti. No hay página propia.
- **Fuera**: perfil, `/jugador`, comunidad, ranking, rating, estadísticas,
  `/players`, valoraciones.

## Subida a mano (fase 5)

`/submit-result` con segmentos «Ranking | Amistoso», Ranking por defecto; con
`?previsto=` de un amistoso queda fijo. Cada puesto, socio o invitado (nombre
y nivel; **sin contacto**, que sólo lo da el propio invitado). Marcador a
medias, obligatorio en la subida a mano. Lote como hoy. Mismo día y mismos
cuatro socios cierra la convocatoria amistosa abierta, como
`cerrarConvocatoriaDe` con las de ranking.

## Invitados (fase 3)

- Se apuntan por `/amistoso?t=<token>`: token aleatorio, porque los
  `/partido?id=N` son correlativos y una puerta sin sesión con ids seguidos
  dejaría recorrerlos todos. Es la única página nueva y la única excepción
  nueva de `exigirEntrar` en `front/comun/auth-client.js`.
- Ve sólo esa página: fecha, sede, quién juega, plazas libres y el marcador de
  ese partido cuando lo metan. **No entra al Historial** ni a nada más. Por
  eso no lleva barra de pestañas ni «Atrás» (Adrián, 2026-12-10): para él
  todas llevaban a entrar ([[barra_de_navegacion]]).
- Da nombre y nivel. **El nivel no filtra**: se guarda lo que dice y se
  enseña a su lado.
- Sin avisos (no tiene cuenta ni push), sin lista de espera, sin límite de
  invitados hasta completar plazas.
- **No borra nada**: ni salirse, ni su contacto. Lo quitan quien creó el
  partido y los administradores. Su página dice «Si no puedes venir, avisa a
  quien organiza».
- **Token de invitado**: cookie `vt_invitado`, `httpOnly`, distinta de la de
  sesión; en la base sólo su SHA-256. Le reconoce en el enlace de cualquier
  amistoso mientras el invitado exista. Los navegadores la cortan a unos 400
  días: se renueva al usarla. «No soy X» crea otro invitado sin tocar el
  primero. Nombre, nivel y contacto los cambia un administrador; él sólo
  puede **añadir** contacto si no lo dio.
- **Contacto**: correo y/o teléfono opcionales con `.vt-casilla` de
  consentimiento sin marcar; sin marcarla no se guarda. Texto: «Solo lo
  verán los administradores, por si necesitan escribirte. No te llegarán
  avisos automáticos. Si quieres que lo borren, pídeselo a un
  administrador.» Sólo sale en el API de administración. **No caduca**: lo
  borra un administrador (la cookie caduca en el móvil, el dato no).
- **Mismo teléfono o correo al volver a apuntarse** sin cookie: se crea otro
  invitado unido al anterior como «misma persona», **sin decirle nada a la
  página** (si respondiera «eres Juan», con su número cualquiera se haría
  pasar por él). Administración los junta; nombres distintos se marcan.
- **Administración**: los invitados de amistoso entran en el filtro
  «Invitado» que ya hay, con su origen en la ficha («Invitado de amistoso»). Llegan por una consulta
  propia de administradores, **no por `exportPlayers`**, que lee `/rating`.
  Ficha: datos, contacto y fecha de consentimiento, amistosos, «Borrar
  contacto», «Borrar invitado» (en los resultados queda «Invitado»).
- **Asociar a un socio**: lo hace un administrador. Propuestas: socio con el
  mismo correo o teléfono, o el alta hecha con la cookie del invitado. Cada
  fila conserva su `invitado_id` y gana el `player_id`, así que se deshace y
  junta duplicados. Al asociar caduca su token, se borra su contacto de
  invitado y el socio recibe un aviso. Si en un mismo amistoso estuvieran el
  invitado y el socio, se rechaza diciendo dónde. Un amistoso que ya tenga
  cuatro socios puede entonces pasar a ranking, si alguien lo pide.

## Huecos que se aceptan

- Un amistoso subido como ranking por error entra en el rating hasta que
  alguien lo pase a amistoso.
- Un invitado que no vuelve a abrir el enlace no se entera de una
  cancelación.
- Un mismo invitado en dos móviles sin contacto sale dos veces hasta que un
  administrador lo asocie.

## Fases

1. Tablas y flujo de socios: crear, ver, apuntarse, espera, avisos, y los
   amistosos en «Por jugar» y «Partidos abiertos».
2. Cambio de tipo de una convocatoria y mudanza de los amistosos que ya
   existían. El cambio de tipo de un resultado, con las fases 4 y 5, que
   crean donde guardarlo.
3. Invitados por enlace, contacto y Administración.
4. Después del partido: «Jugados», marcador, recordatorio.
5. Historial y subida a mano.

Estado: **fases 1 a 5 hechas** (2026-12-10). No hay fase 6.

## Cómo está hecha la fase 1

- **Ids desde 1.000.000** (`GENERATED ... START WITH 1000000` y un `CHECK`).
  No se cruzan con los de `partidos_previstos`, así que `/partido?id=N`, los
  avisos, el service worker y las cuatro pantallas sirven para los dos sin
  cambiar nada. `esAmistoso(id)` en `api/_amistosos.js`. Si
  `partidos_previstos` llegara algún día a ese número, esto se rompe.
- **`api/partidos.js` reparte**: `deAmistoso` (`api/_amistosos-reparto.js`)
  manda la acción a `api/_amistosos-api.js` si el id es de amistoso o si se
  crea con `tipo: 'amistoso'`. `mios` y `abiertos` juntan las dos listas por
  hora. No hay función nueva de Vercel (ya hay 12).
- **Copia, no parámetro**: `_amistosos.js`, `-lista`, `-editar`, `-cron` y
  `-api` repiten la lógica de `_partidos*.js` sobre sus tablas. Al cambiar
  una regla de las convocatorias, mirar si vale aquí también.
  `node tools/amistosos-paridad.mjs` (en `npm run check`) exige que
  `partidos.js` y `_amistosos-api.js` tengan las mismas acciones y los
  mismos errores, con código, estado y texto; una diferencia a propósito se
  anota en su `DIFERENCIAS`. No ve la lógica entre error y error.
- **Lo que no toca tablas se importa**: sedes, niveles, lado, instante, todos
  los textos de `_partidos-avisos.js`, `cambios` y `avisarPlazaLibre` de
  `_partidos-editar.js`. Para no copiar textos se exportaron, sin cambiar
  nada más, `INSTANTES`, `VENTANA_HORAS`, `textoDe`, `pushDeRecordatorio` y
  `enlaceDe` de `_partidos-cron.js`, y `eventoDe` y `estadoDe` de
  `_avisos-prioridad.js`.
- **Solape entre tipos**: nadie juega dos partidos a la vez. Desde un
  amistoso se miran las dos tablas; desde uno de ranking, `seSolapa` y
  `algunoConAmistoso` añaden los amistosos. El tope de 5 creados al día
  cuenta los dos tipos.
- **Avisos**: los guardados llevan `contexto.partidoId`. `_avisos-prioridad`
  no encuentra su fila y los descarta solo; `_amistosos-avisos.js` los juzga
  con las mismas reglas y `_avisos.js` junta las dos listas. El número de la
  pestaña suma `amistososDeMiSemana`.
- **Recordatorios**: `cron-partidos.js` llama a la pasada de amistosos
  después de la de ranking. Sin `recordatorio_partido_id` (clave ajena a
  `partidos_previstos`) y sin `recordatorioPartidoId` en el push (`_push.js`
  lo comprobaría contra `partidos_previstos` y no lo mandaría): sale como un
  aviso normal, sin la etiqueta que deja al service worker reemplazarlo.
  Por eso `_amistosos-cron.js` le pone a mano la caducidad de los de
  ranking, cinco minutos: sin ella, un «En 2 horas» que no llegó a tiempo al
  móvil podía llegar con el partido empezado.
- **Plaza libre y cancelación miran los dos tipos**: `otroQueSePisa` en
  `_avisos-prioridad.js` busca en las dos tablas. Un aviso de «queda una
  plaza» no sale si a esa hora ya juegas en otro partido, de cualquier tipo.
- **Hasta la fase 4**, un amistoso dejaba de salir en «Mis partidos» en
  cuanto terminaba. Ahora sigue en «Jugados» hasta que se cierra (fase 4).

Probado en local el 2026-12-10, con dos socios de prueba y cinco sesiones
sembradas: crear (id 1000000, creador de revés en el puesto 2), solape con
ranking y con otro amistoso, apuntarse, apuntar a otro, completo, espera,
borrarse con aviso de plaza libre a quien esperaba, moverse, editar (aviso de
cambio), pasar a ranking rechazado, quitar a alguien, cancelar; `mios` y
`abiertos` devuelven los mismos de ranking que antes; uno de ranking se crea
con id 2 como siempre. La pasada del cron mandó el `2h` de un amistoso a sus
dos apuntados y omitió el `dia`; la segunda pasada, nada. La campanita lo
enseña en «ahora» y el número de la semana da 1. `matches` siguió en 64.

## Cómo está hecho el cambio de tipo (fase 2)

Sólo el de una convocatoria que no ha empezado, desde «Editar». El de un
resultado espera a las fases 4 y 5, que crean donde guardar el marcador de
un amistoso.

- **Dos pasos** (`api/_mudanza.js`). Primero la edición normal en su tabla,
  con el tipo de antes: horario, sede, niveles, bajas, espera y sus
  comprobaciones, solape incluido. Después `mudar`, una sentencia que
  cancela el origen **sin aviso de cancelación**, crea el destino con lo
  que quedó, copia plazas (en su puesto), espera y marcas del cron, apunta
  al destino los avisos ya mandados (`contexto.partidoId` y el enlace; los
  que no tienen `contexto.evento` se quedan en el origen y dejan de salir) y
  anota la mudanza en `amistoso_mudanzas`.
- **Los avisos salen después, contra el destino**: la edición se da como
  si hubiera sido allí, con el tipo viejo en `antes`. Los apuntados reciben
  el «ha cambiado» de siempre con «ahora es amistoso…» o «ahora es de
  ranking»; quitados, espera y nuevo organizador, igual que al editar.
- **El origen se queda cancelado**, con sus plazas, y conserva su tipo.
  Ninguna lista lo enseña (miran `cancelado_at`).
- **El enlace viejo lleva al nuevo**: `uno` sobre un id que se mudó
  contesta `{ movido }` (`movidoDe` en `_amistosos-reparto.js`, que sigue
  la cadena: 4 → 1000003 → 5 → 1000004 → 7 se probó entero) y
  `vtPartido.llamar` cambia el `id` de la URL y recarga. El editor va
  directo al id nuevo, que `editar` devuelve en `id`.
- **Volver a ranking crea fila nueva** en `partidos_previstos`; las
  mudanzas quedan en cadena.
- **Los amistosos viejos** de `partidos_previstos` (`tipo = 'amistoso'`) se
  mudan a las tablas nuevas la primera vez que se editan. En producción
  no hay ninguno por jugar (el 2026-12-10: uno, ya jugado), así que no hubo
  que migrar nada.
- **Si el origen deja de estar vivo entre los dos pasos** (lo cancelan o
  empieza), la edición queda hecha en su tabla, sin cambio de tipo ni
  avisos, y `editar` contesta «ya no se puede cambiar». Quitar a todos
  mientras se cambia el tipo cancela, como siempre, y no muda.
- **Hueco aceptado**: un `apuntarme` que llegue justo durante la mudanza
  puede quedarse en el origen cancelado, igual que al cancelar.

Probado en local el 2026-12-10 (`ranking → amistoso → ranking → amistoso →
ranking`, la última desde la pantalla de editar): plazas, espera y marcas
copiadas (la omitida y `reserva:2` al bajar a una hora, fuera), el aviso
ya mandado sigue al partido, nadie recibe «ha cancelado», la quitada y la
que esperaba reciben lo suyo, tipo inventado da 400, mudar a una hora en
la que otro apuntado ya juega da 409 y deja el original vivo, y el aviso de
plaza libre no sale a quien ya juega a esa hora un amistoso.

## Cómo están hechos los invitados (fase 3)

- **Sin función nueva**: Vercel Hobby tiene las doce. Las acciones van por
  `api/partidos.js`, que antes de pedir sesión pasa por
  `atenderSoloAmistosos` (`api/_amistosos-solo.js`, desde la fase 4; las
  de invitado están en `api/_invitados-api.js`): `invitado-ver`,
  `invitado-apuntarme`, `invitado-contacto` e `invitado-no-soy` sin sesión;
  `quitar-invitado` de quien creó el partido o un administrador; las de
  Administración (`invitados`, `invitado-borrar-contacto`,
  `invitado-borrar`, `invitado-asociar`, `invitado-juntar`) en
  `api/_invitados-admin.js`. El núcleo (cookie, token del enlace, validar,
  apuntar, quitar) está en `api/_invitados.js`.
- **Esquema** (`crearInvitados` en `api/_amistosos.js`):
  `amistoso_invitados` con `borrado_at` (borrar es dejar «Invitado» sin
  datos, para que los partidos jugados no pierdan el puesto),
  `amistoso_plazas.player_id` pasa a admitir NULL con `invitado_id` al lado
  y un `CHECK` de que haya uno, y `amistosos.enlace_token`, que se crea la
  primera vez que alguien pide el enlace.
- **Una plaza ocupada ya no es `playerId`**: es `playerId || invitadoId`.
  Lo miran `jugadoresDe` (sólo socios: avisos, cron, nuevo organizador),
  `ocupadasDe` (las cuatro: completo, espera, plaza libre) y
  `ocupantesDe` (para la cuenta de «quedan N plazas» en los avisos). En el
  cliente, `vt-partido-tarjeta.js` (`ocupada`, pie «Invitado», el nivel
  que dijo) y `/partido` (quitar a un invitado; si al irse el último socio
  sólo quedan invitados, el diálogo dice que se cancela: un invitado no
  organiza).
- **El enlace** lo da `uno` como `enlaceInvitados` en un amistoso que admite
  cambios; `/partido` lo copia con «Copiar enlace para invitados» mientras
  quede sitio. **También va en el mensaje de WhatsApp** mientras quede
  sitio, debajo del `/partido?id=` de los socios: quien no tiene cuenta y
  pulsa ese acaba en `/cuenta` (`partido.enlaceInvitados`, que lee
  `vt-partido-compartir.js`; desde el 2026-12-10).
- **Un socio con sesión** que abre `/amistoso` va a `/partido?id=`. Un
  amistoso que pasó a ranking dice que ya sólo es para socios (la cadena de
  mudanzas se sigue con `destinoDe`). **Pasar a ranking con invitados se
  rechaza** con sus nombres (`guests`, la única diferencia anotada en
  `tools/amistosos-paridad.mjs`), y `aRanking` lo vuelve a mirar dentro de
  su sentencia.
- **Asociar** pone el `player_id` en las plazas y conserva el
  `invitado_id`; **juntar** pasa las plazas de un invitado a otro, le deja
  el contacto si no tenía y borra el segundo. Los dos rechazan
  (`both_in`, diciendo qué partido) si en un mismo amistoso están los dos.
- **Propuesta por la cookie**: al pedir cuenta (`register` y el alta con
  Google, en `api/auth.js`), `anotarAltaDeInvitado` guarda en
  `amistoso_invitados.alta_user_id` la cuenta que se pidió desde el móvil
  del invitado. No asocia nada ni puede tumbar el alta. Cuando esa cuenta
  está activa, Administración la propone, con el motivo en `por` («pidió su
  cuenta desde este móvil», «mismo correo», «mismo teléfono»).
- **Deshacer una asociación** (`invitado-separar`): las plazas que ganó el
  socio vuelven al invitado, que pierde el socio y su fecha; el socio recibe
  un aviso. Su contacto y su enlace no vuelven, porque se borraron al
  asociar, y el diálogo lo dice. Se rechaza (`moved`) si alguno de sus
  amistosos ya se mudó a ranking: allí juega el socio.
- **`/amistoso` no lleva barra ni «Atrás»**: es la única página `SUELTAS`
  de `tools/barra-navegacion.mjs`. Abajo, «¿Eres del grupo o juegas a
  menudo? Entra o crea tu cuenta», con `?volver=` para que un socio acabe
  en `/partido`.

Probado en local el 2026-12-10: 46 comprobaciones del API (enlace estable,
vista sin ids de socios, nombre, nivel y contacto sin casilla rechazados, el
nivel no filtra, cookie `httpOnly` de 400 días con sólo su hash en la base,
mismo teléfono unido sin decírselo, ranking con invitados rechazado,
completo con invitados, espera y plaza libre, el cron sin aviso al invitado,
Administración: lista sólo de administradores, propuesta por teléfono,
juntar, asociar rechazado y luego hecho con su aviso, cookie vieja sin
efecto) y en el navegador a 375 px: apuntarse, contacto después, «No soy»,
copiar enlace, quitar al invitado y juntar dos desde Administración.

## Cómo está hecho el después del partido (fase 4)

- **Esquema** (`crearResultados` en `api/_amistosos.js`):
  `amistoso_partidos`, una fila por amistoso (`partido_id` UNIQUE), con
  `pareja_de_1` (el puesto, 2 a 4, que jugó con el del puesto 1),
  `sin_marcador`, `formato` y los seis juegos `s11..s23` en el orden de
  `matches` (`s1x` son los de la pareja del puesto 1). Un CHECK ata
  `sin_marcador` a que no haya juegos. Nada pasa a `matches`.
- **Validar** (`api/_amistosos-marcador.js`, `leerMarcadorAmistoso`): usa
  `toScore`, `setProblema` y `tiebreakProblema` de `_score.js`, que se
  exportaron para esto sin cambiarles nada. Lo propio: sets en orden con
  sus dos cifras, sólo el último puede estar a medias, nada de un 8-2 ni de
  un 7-7, ni tercer set si la misma pareja ganó los dos primeros, y el super
  tie-break sólo con tres sets. `resultadoDe` da a las pantallas
  `{ sinMarcador, equipos, puestos, sets, terminado, dice }`.
- **Apuntar** (`resultado-amistoso`, `api/_amistosos-resultado.js`): una
  sola sentencia bloquea el amistoso si terminó, no está cancelado ni
  cerrado, tiene las cuatro plazas ocupadas (con invitados o sin ellos) y
  quien llama es administrador, quien lo creó o un socio que jugó; lo cierra
  (`cerrado_at`) y mete la fila. Si no entra, `motivo()` dice por qué:
  `not_found`, `closed`, `not_finished`, `incomplete` o `forbidden`. Va
  por `atenderSoloAmistosos` y no por `_amistosos-api.js`, para no romper la
  paridad de acciones con `partidos.js` (`tools/amistosos-paridad.mjs`).
- **«Jugados»** (`misAmistosos` en `_amistosos-lista.js`): un amistoso
  terminado sigue mientras no esté cerrado; el que no llegó a cuatro sale a
  las 24 h del fin, como uno de ranking. Al apuntarse, se cierra y sale.
- **Pantallas**: `vtPartido.accionesTerminadas` da a un amistoso «Meter
  resultado», «Se jugó sin marcador» (con su diálogo) y «No se jugó» (el
  `cancelar` de siempre). «Meter resultado» lleva a
  `/partido?id=…&resultado=1`, que abre el panel
  (`front/comun/vt-resultado-amistoso.js`): con quién jugó el del
  puesto 1, en casillas de radio porque son nombres, y `vtMarcador`. Con el
  resultado apuntado, la tarjeta dibuja las parejas como jugaron y sin
  «Drive» ni «Revés», y la nota de `/partido` y de `/amistoso` lo dice.
- **Recordatorio**: el cron de amistosos manda el de `resultado` sólo con
  las cuatro plazas ocupadas, sólo a socios, y lleva a `/partido?id=`. En la
  campanita, «Falta apuntar cómo quedó el amistoso del …» mientras siga
  abierto (`estadoDe` en `_avisos-prioridad.js`; los amistosos viejos de
  `partidos_previstos` siguen sin él).
- **Ranking al meter el resultado** (la fila «Terminada y sin resolver» del
  cambio de tipo, en la dirección amistoso → ranking): con los cuatro socios
  el panel ofrece «Tipo de partido: Amistoso | Ranking». Ranking exige el
  marcador completo de `validateBo3Score`; `api/_amistosos-a-ranking.js`
  cancela el amistoso sin aviso, crea su convocatoria de ranking ya
  cerrada, mete el partido en `matches` con la fecha de Madrid, pasa plazas,
  marcas y avisos al id nuevo y anota la mudanza, todo en una sentencia.
  Luego, lo de un resultado de ranking: avisos de resultado y de valorar, y
  recálculo del rating. Con un invitado se rechaza (`guests`), pero después
  del permiso: a quien no puede apuntarlo no se le cuenta quién juega.
- **Lo que es de la fase 5, por diseño**: corregir un resultado apuntado y
  pasarlo de tipo una vez guardado (los dos desde el Historial), y
  `/submit-result` con «Ranking | Amistoso», que es donde una convocatoria
  de ranking terminada se apunta como amistoso. Apuntar el resultado de un
  amistoso no avisa a los demás: el diseño no lo pide.
- **Textos**: el mensaje de WhatsApp y `/partido-nuevo` decían «no se sube el
  resultado»; ahora dicen que no cuenta para el ranking.

Probado en local el 2026-12-10: 24 comprobaciones del API (A con un
invitado, B y C sin los cuatro a 3 y 30 horas, D sin marcador, F por jugar;
403, 401, `bad_score` con un 8-2 y con un set tras otro a medias,
`bad_pair`, `incomplete`, `not_finished`, a medias guardado y cerrado,
`closed` la segunda vez, el invitado lo ve, `matches` sin tocar, el cron
llamado a mano recuerda a los tres socios del de cuatro y no al de tres, la
campanita lo pone y lo quita) y en el navegador a 375 px: «Meter resultado»
abre el panel, el 8 se frena, 6-4 2-1 con otra pareja guardado y dibujado,
«Se jugó sin marcador» con su diálogo.

Los pendientes, probados en local el mismo día: 29 comprobaciones del API
(la cookie de un invitado que pide cuenta queda anotada y sin cookie no se
toca nada; la propuesta sale «por alta» y sólo a administradores; asociar,
deshacer con su aviso, deshacer dos veces 404, deshacer con el amistoso ya en
ranking 409; ranking con tipo inventado, a medias, sin marcador, con un
invitado y sin permiso rechazados; guardado con super tie-break: `matches`
+1 con parejas, sets y fecha, convocatoria cerrada con sus cuatro plazas, el
amistoso cancelado apuntando al nuevo, el enlace viejo lleva allí, avisos y
fuera de «Jugados») y en el navegador a 375 px: ranking desde el panel,
`/amistoso` sin barra ni hueco al pie, deshacer desde la ficha y la
propuesta con su motivo.

## Cómo está hecho el Historial y el cambio de tipo (fase 5)

- **Historial**: `front/pantallas/history/history-amistosos.js`, cargado
  antes que `history.js` (que le pregunta `activo()` al arrancar). Pide
  `historial-amistosos` (`api/_amistosos-historial.js`, todo el grupo con
  sesión: los cerrados, no cancelados y con resultado) y los convierte en
  filas con la forma de `matches`, así que la tabla, los filtros y el editor
  son los de siempre. El filtro de jugador mira `socios`, y no los nombres
  pintados, para que «Juan (invitado)» no salga al elegir a Juan. Uno a
  medias sale sin ganador (`aMedias`).
- **Corregir**: el mismo panel de `/partido`, movido a
  `front/comun/vt-resultado-amistoso.js`, con `corregir: true` (relleno, sin
  el tipo). En el API, `resultado-amistoso` con `corregir: true`: sus
  jugadores y los administradores, sobre uno cerrado; no lo reabre.
- **Amistoso → ranking** (`pasar-a-ranking`): `guardarComoRanking` con
  `yaCerrado`, la misma sentencia que al meter el resultado pero sobre uno
  ya cerrado y sin el permiso del creador. Uno subido a mano no tiene
  convocatoria que mudar: se borra y su resultado entra en `matches`
  (`borrarYGuardar`).
- **Ranking → amistoso** (`pasar-a-amistoso`, `api/_amistosos-pasar.js`):
  una sentencia con el cerrojo del borrado (`104372323`) copia el partido
  con las parejas de `matches` (puestos 1-2 contra 3-4), muda su
  convocatoria (cancelada, sus marcas y avisos, la mudanza anotada), deja
  la de un lote apuntando al siguiente partido suyo, como
  `vt_borrar_resultado_v1`, y borra la fila de `matches`, que se lleva sus
  valoraciones. Sólo ranking suelto (evento 1) al mejor de tres; antes,
  `antes-de-pasar` da las valoraciones para el diálogo.
- **Subido a mano** (`amistosos.a_mano`): sin convocatoria, la fila guarda
  el día a las 00:00 de Madrid, duración 0 y sede `otro`, y ninguna pantalla
  lo enseña como dato: la tarjeta dice «subido a mano» y no pinta hora,
  sitio ni nivel, y la ficha del invitado sólo el día.

## Cómo está hecha la subida a mano (fase 5)

- **Pantalla**: `front/pantallas/submit-result/submit-amistoso.js`, cargado
  antes que `submit-result.js`. Pone «Ranking | Amistoso» (radios, Ranking
  primero y marcado) y, en Amistoso, una casilla «Es un invitado» bajo cada
  puesto que cambia el buscador por nombre y nivel (casillas sin ninguno
  marcado; la lista sale de `TIER_DEFINITIONS`). Al volver a Ranking los
  puestos vuelven a ser socios. Con `?previsto=` no hay invitados: los
  cuatro son los de la convocatoria.
- **Un amistoso convocado** (`?previsto=` ≥ 1000000) no se sube aquí: la
  pantalla lleva a su `/partido` con el panel, que ya sabe sus plazas e
  invitados. Es lo que el diseño llamaba «queda fijo».
- **API**: `amistosos-a-mano` (`api/_amistosos-a-mano.js`), con el mismo
  `prepararLote` de `vt-resultados.js` (lote, `previsto`). Comprueba todo
  el lote antes de guardar nada y el rechazo dice qué partido (`indice`).
  Permiso como en ranking: uno de los socios del partido o un administrador.
  El marcador puede ir a medias pero no vacío.
- **Dónde cae cada partido**, por este orden: ya guardado con ese lote e
  índice (reenviar no repite); con `previsto` de ranking, el primero muda
  esa convocatoria terminada a amistoso ya cerrado (sus cuatro y su día; de
  ellos, su creador o un administrador), como la mudanza de la fase 2; con
  cuatro socios, cierra la convocatoria amistosa terminada y abierta de ese
  día con esos cuatro; si no, nace uno `a_mano` con sus invitados (sin
  contacto ni enlace). Lo que guarda una convocatoria va visto desde la
  pareja de su puesto 1 (`orientar`).
- **No avisa ni toca el rating**: un amistoso no cuenta para nada.

Probado en local el 2026-12-10: 25 comprobaciones del API (rechazos sin
guardar nada, lote de dos que cierra una convocatoria y crea uno a mano con
invitado, reenvío, Historial, convocatoria de ranking mudada con su
mudanza) y la pantalla a 375 px con un invitado y el marcador a medias.

## Repaso antes de producción (2026-12-26)

Lo que se encontró usando dos pantallas a la vez o pulsando dos veces, y cómo
quedó:

- **Doble pulsación de un invitado nuevo**: eran dos invitados y dos plazas,
  porque el primer envío aún no había devuelto la cookie. `alEnviar`
  (`amistoso.js`) apaga el botón mientras envía. El servidor no puede
  distinguirlos: dos «Juan» sin cookie pueden ser dos personas.
- **Un invitado nuevo que se queda sin plaza** no deja ficha, contacto ni
  cookie (`olvidarInvitado`). Al que ya está en uno completo se le dice «Ya
  estabas apuntado», no que se ocupó la última plaza.
- **Borrar la ficha de un invitado** avisa como quitarlo del partido, también
  a quien esperaba plaza (`api/_invitados-avisos.js`, las dos lo comparten).
- **Asociar a un socio** se rechaza (`overlap`) si a la hora de un amistoso sin
  empezar ese socio ya juega otro, y si esperaba plaza en él sale de la espera.
- **Misma persona**: se guarda siempre el primero del grupo. Antes, A y B por
  el correo y B y C por el teléfono dejaban a C fuera. Juntar conserva la
  cuenta pedida desde el móvil del que se borra.

Un partido subido dos veces **ya está decidido** para ranking: lo borra
cualquiera de sus cuatro o un administrador desde el Historial
([[borrado_de_partidos]]). En amistosos faltaba esa salida y se añadió el mismo
día: «Eliminar» (`eliminar-amistoso`, api/_amistosos-historial.js), con el
mismo permiso. Con convocatoria borra solo el resultado y ella vuelve a
«Jugados»; subido a mano se borra entero, con los invitados escritos para él
que no tengan contacto, enlace, socio ni otro amistoso.

Sin decidir: qué hacer cuando se sube de un tipo lo que estaba convocado del
otro (la convocatoria sigue en «Jugados»).
