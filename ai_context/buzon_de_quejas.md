# Buzón de quejas y sugerencias

Desde el 2026-10-18, en `/buzon`. Se llega por el bloque «Buzón» de la portada,
por la campanita y, los administradores, también por el botón «Buzón» del
panel de Administración: es la misma página, con «Recibidos» debajo del
formulario sólo para ellos. Lo pidió
Adrián: los miembros escriben quejas y sugerencias, sólo los administradores
las leen, y a los administradores les llega aviso de cada una.

## Piezas

| Pieza | Fichero |
| --- | --- |
| Tablas `buzon` y `buzon_leidos`, guardar, listar, aviso | `api/_buzon.js` |
| Endpoint: `enviar` (POST, cualquiera), `lista` (GET) y `leidos` (POST), éstas dos sólo admin | `api/buzon.js` |
| Entrada en la campanita de cada admin | `avisosDeCampana` en `api/_campana.js`, con `avisosDelBuzon` |
| Push a los admin | `guardarMensaje` → `pushAAdmins` ([[avisos_push]]) |
| La página: formulario para todos, «Recibidos» para admin | `buzon.html` |

## Decisiones que parecen errores

- **No es anónimo.** Se guarda `user_id` y el administrador ve el nombre de
  la ficha (o el correo, si la cuenta no tiene ficha). La página lo avisa
  encima del formulario. Si el grupo lo quiere anónimo hay que decidir antes
  qué se hace con el abuso, porque entonces no hay a quién preguntar.
- **«Leído» es de cada administrador** (`buzon_leidos`, una fila por mensaje
  y admin). Que uno lo lea no se lo quita de la campanita a los demás.
- **Se da por leído al abrir `/buzon`**, no con un botón. La página manda
  `leidos` con el id más alto que ha pintado, no «todo»: lo que llegue
  mientras está abierta sigue nuevo.
- **El push no lleva el texto**, sólo tipo y nombre: saldría en la pantalla
  bloqueada del móvil del administrador.
- **Cinco mensajes por cuenta y hora** (`POR_HORA`, 429 al sexto). Cada
  mensaje es un push a todos los administradores.
- **`tipo` sin `CHECK`.** Lo valida `TIPOS` en `_buzon.js`; un `CHECK` quedaría
  congelado por `CREATE TABLE IF NOT EXISTS`, igual que
  `identities.provider` ([[cuentas_y_sesiones]]).
- **Las tablas no están en `ensureSchema()`**, por el techo de tamaño
  ([[tamano_del_codigo_y_trinquete]]): nacen con la primera petición a
  `/api/buzon` o a la campanita de un admin.
- **Un fallo del buzón no rompe la campanita**: `avisosDeCampana` envuelve
  `avisosDelBuzon` en un `catch` que devuelve vacío.
- **La campanita salió de `api/auth.js`** a `api/_campana.js` el 2026-10-19:
  `auth.js` había llegado al techo de 600 líneas.
- **Es la octava función de Vercel.** El plan Hobby admite 12.

No se puede borrar desde la app: un `DELETE` a mano. Responder, al procesar
(abajo).

## Marcar como procesado (desde el 2026-10-19)

Lo pidió Adrián: el administrador marca el mensaje y al autor le llegan las
gracias. Cada mensaje de «Recibidos» lleva «Marcar como procesada» o, si ya
lo está, «✓ Procesada por X el …».

- `procesar` (POST, sólo admin) en `api/buzon.js` → `marcarProcesado` en
  `_buzon.js`. Columnas `procesado_at` y `procesado_por` añadidas con `ALTER`
  en `crearTablas`.
- **El aviso va a la tabla `avisos`** ([[valoraciones_y_avisos]]), que es por
  jugador: «Gracias por tu queja del 18/10: ya la hemos procesado.», con
  enlace a `/buzon`, más un push con el mismo texto. Como el push a los
  administradores, **no lleva el texto del mensaje**.
- **Sólo la primera vez.** El `UPDATE` exige `procesado_at IS NULL`: si dos
  administradores pulsan a la vez, uno recibe 409 y el autor un solo aviso.
  No hay «desmarcar».
- **Sin aviso si el autor no tiene ficha** o la cuenta se borró: se marca
  igual. Hoy toda cuenta activa tiene ficha, así que es el caso raro.
- La página pide confirmación (`confirm`) porque el aviso sale en el acto.
- **Procesado por uno, sale de la campanita de todos los administradores**
  (`avisosDelBuzon` filtra `procesado_at IS NULL`). «Leído» sigue siendo de
  cada uno; «procesado» es del grupo.

### Mensaje opcional al autor (desde el 2026-11-30)

Lo pidió Adrián: al procesar, el administrador puede escribirle algo al autor
y le llega en la misma notificación. «Marcar como procesada» abre un
diálogo compartido (`vtDialogo.pedir` con `multilinea`) con el texto
opcional, «Cancelar» y «Confirmar»; Esc es cancelar. Ya no hay `confirm()`.
Se probaron otras dos formas el mismo día: la caja dentro de la tarjeta al
pulsar el botón (no se veía que existiera) y la caja siempre a la vista bajo
cada mensaje (Adrián prefirió el diálogo).

- Columna `respuesta TEXT` (NULL si no escribió nada), con `ALTER` en
  `crearTablas`. `RESPUESTA_MAXIMA` = 500; más, 400.
- El aviso queda: «Gracias por tu queja del 18/10: ya la hemos procesado.
  Adrián te dice: «…»». **Aquí el push sí lleva texto**: la respuesta va
  dirigida al autor, a su propio móvil.
- «Recibidos» enseña la respuesta debajo de «✓ Procesada por…», para que los
  demás administradores sepan qué se le dijo.
- Sigue sin haber conversación: el autor no puede contestar, y la respuesta
  sólo vive en su aviso. Al pulsarlo se marca visto y sale de su lista; en su
  `/buzon` no hay historial de lo que mandó.

Probado en local: el miembro recibe 403 y un `GET` 405; repetir da 409, igual
que un id inexistente, no numérico o enorme; la campanita del autor muestra
el agradecimiento; un mensaje de cuenta borrada se marca sin crear aviso; a
375 px no desborda. **No probado**: que el push llegue a un móvil real.

### Editar la respuesta y volver a enviarla (desde el 2026-12-28)

Lo pidió Adrián. Bajo cada respuesta ya enviada, «Editar respuesta» abre el
mismo cuadro con el texto puesto; «Guardar y enviar» la cambia y manda otro
aviso con su push: «Respuesta corregida a tu queja del 18/10. Adrián te dice:
«…»». `editar` (POST, sólo admin) → `editarRespuesta` en `_buzon.js`.

- **El aviso viejo sin ver sale de la lista del autor** (`visto_at`), o
  tendría las dos respuestas sin saber cuál vale. El push que ya le llegó al
  móvil no se puede retirar. Los avisos llevan `mensajeId` en su `contexto`;
  los de antes de este día no, y se reconocen por el texto. Esa rama sobra a
  partir de los 30 días, que es lo que dura un aviso.
- **La página manda `anterior`**, la respuesta que tenía delante, y el
  `UPDATE` la compara. Con dos administradores a la vez, uno recibe 409 y el
  autor un solo aviso.
- **La misma respuesta no se reenvía** (400), ni se puede dejar vacía.
- Edita cualquier administrador, no sólo quien procesó. Por eso
  `respuesta_editada_at` y `respuesta_editada_por`, y «Editada por X el …» en
  «Recibidos»: sin eso el texto parecería de quien lo procesó.
- **Sólo si ya había respuesta** y el autor sigue teniendo ficha. A un mensaje
  procesado sin escribir nada no se le puede añadir una después.
- Un rechazo o un corte de red vuelve a abrir el cuadro con el motivo y lo
  escrito (`error` de `vtDialogo.pedir`). El 409 no: enseña la respuesta nueva.

Probado en local: 401, 403, 405, los 400 y los 409; dos administradores a la
vez dan un 200 y un 409; el aviso viejo se retira, también uno sin `mensajeId`;
a 320, 375 y 1280 px no desborda. **No probado**: el push en un móvil real.

## Cómo se probó (2026-10-18, en local)

- API: sin sesión 401; un miembro pidiendo `lista` o `leidos`, 403; tipo
  inventado, texto de 2 o de 2001 caracteres, 400; `GET` a `enviar`, 405; el
  sexto mensaje en una hora, 429; un `hasta` no numérico o enorme no da 500.
- Campanita: el admin ve una entrada por mensaje con enlace a `/buzon`; el
  miembro, nada. Marcar leídos hasta el 1 deja el 2 en la campanita.
- Push: con `web-push` sustituido dentro del contenedor y una suscripción de
  admin y otra de miembro, sale una sola, la del admin, con «Queja nueva de
  … en el buzón» y enlace `/buzon`.
- Navegador: un texto con `<b>` sale como texto; al abrir `/buzon` como admin
  la lista de avisos pasa de 2 a 0 (entonces la campanita de la portada; hoy
  la tarjeta de `/tablon` y el número de la pestaña, [[barra_de_navegacion]]); sin desbordes a 375 px ni en
  escritorio. La fila vacía `organization` de la rejilla de la portada (un
  resto sin bloque) se quitó porque sumaba un hueco de más encima del buzón.

**Lo que falta**: que el push llegue a un móvil de verdad, igual que el resto
de avisos ([[avisos_push]]).
