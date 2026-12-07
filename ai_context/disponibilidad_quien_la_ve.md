# Quién ve la disponibilidad del día

Fecha: 2026-10-31.

## La regla

Las horas que vota cada uno en `/day` son **privadas**: sólo un administrador
puede ver la lista de quién ha marcado qué. Un miembro ve las suyas y nada más.

No es una preferencia de pantalla, es cómo responde el API: `getSlots` en
`api/read.js` hace una consulta distinta según el papel del usuario.

```js
const { rows } = user.role === 'admin'
  ? await sql`… WHERE a.date = ${String(date)} AND p.active = TRUE …`
  : await sql`… AND a.player_id = ${user.player_id} …`;
```

Para que eso sea posible, `handler` se queda con el usuario que devuelve
`exigirSesion()` y se lo pasa a `getSlots`. Antes lo tiraba (`if (!await
exigirSesion(req, res)) return;`) y la acción no sabía quién preguntaba.

## Por qué no basta con esconder el botón

`/day` tenía un botón «Ver votos» que llevaba a `/results`, donde salía la
lista entera de nombres por hora. Se quitó el 2026-10-31 porque esa información
no es de quien vota. Pero **quitar el botón no cierra nada**: `/results` sigue
estando en su URL y cualquiera con sesión podía escribirla, igual que podía
pedir `/api/read?action=getSlots&date=…` a mano.

Por eso la restricción está en el API y no en el HTML. Comprobado el mismo día
contra el entorno local, con dos jugadores votando el 01/11/2026:

```
admin   -> {"17:00":["Adrián C","Davidmen"],"18:00":["Adrián C"],"19:00":["Davidmen"]}
miembro -> {"17:00":["Davidmen"],"19:00":["Davidmen"]}
```

## Lo que esto deja tocado

- **`/results` se borró el 2026-11-21.** Llevaba desde el 2026-10-31 sin que
  enlazara a ella nadie, alcanzable sólo escribiendo la URL y útil sólo a un
  administrador. Lo único que tenía de valor era su «Organizar partido», el
  botón que abría WhatsApp con un texto compuesto a mano, y eso es justo lo
  que hace ahora `/partidos` —guardándolo en la base y con un enlace de vuelta
  a la app—: `ai_context/partidos_previstos.md`. Si alguna vez hace falta ver
  los votos de un día, el sitio es la pantalla de administración de jugadores,
  no `/day` ni una URL suelta.
- **`/day` sigue necesitando `getSlots`**, pero sólo para marcar tus horas:
  desde que el contador entre paréntesis desapareció, no usa los nombres de
  nadie más.
- Un usuario sin jugador enlazado (`player_id` nulo) recibe un objeto vacío,
  que es lo correcto: no tiene disponibilidad ninguna.
- `/day` normalmente se abre desde el perfil con `?date=AAAA-MM-DD`. Si se
  entra escribiendo la URL o la fecha no existe, usa el día de hoy en Madrid: no
  intenta hacer `split` sobre `null` ni manda `date=null` al API.

Desde el 2026-12-06 las 13 franjas de `/day` son casillas nativas con
`.vt-casilla`. En modo de solo lectura se ven las horas votadas y se
ocultan el selector y Enviar.

La semana de Cuenta y la entrada a `/day` usan el día de Madrid, como
`submitVote`. La cifra de Cuenta cuenta solo los días desde hoy y las franjas
que muestra `/day` según el horario de las pistas. Un voto pasado que aún no
se ha limpiado o un voto antiguo fuera de horario permanece en la base sin
sumar a la cifra.

Al guardar, `api/_disponibilidad.js` instala y llama a una función PL/pgSQL.
El bloqueo transaccional distingue jugador y día, incluso sin filas
previas. Una vez adquirido, los comandos de la función `VOLATILE` ven lo
que dejó el guardado anterior, borran las horas desmarcadas e insertan las
nuevas. En una CTE, el bloqueo y las escrituras compartirían la instantánea
anterior a la espera y podrían mezclar dos envíos simultáneos. El guardado
viaja por el mismo cliente HTTP que las demás consultas.
