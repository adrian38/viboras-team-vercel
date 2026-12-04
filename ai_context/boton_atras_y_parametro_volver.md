# El botón «Atrás» y el parámetro `?volver=`

## Desde el 2026-11-30: un solo «Atrás», y sólo donde no está la barra

Todas las pantallas menos la portada llevan la misma cabecera, `.vt-cabecera`,
y su «Atrás» es `.vt-volver`, arriba a la izquierda. A dónde vuelve lo decide
**`front/comun/vt-volver.js`**, que sustituye a las funciones que cada página
repetía con su nombre (`goBack`, `volverAtras`, `volver`, `volverA`):

1. el `?volver=` de quien enlazó, si es una ruta de este sitio;
2. si no, el `data-volver` del botón, que es la pantalla madre;
3. si no, la portada.

El botón redondo de 44 × 44 px lleva la flecha con el nombre accesible «Atrás».
Cuando se muestra, el título queda a su lado y el subtítulo se alinea con el
título. El espacio se reparte en la rejilla, así que los títulos largos pueden
envolver sin tapar la flecha.

**Y si ese destino es una de las cinco pestañas de la barra de abajo**
(`/`, `/tablon`, `/partidos`, `/comunidad`, `/cuenta`), el botón no sale: la
barra ya lleva ahí. Es la regla que Adrián aplicó a `/comunidad` y `/cuenta`
el 2026-11-27 (`c6b4475`) y al buzón el 2026-11-30, llevada a todas. Cuenta la
ruta exacta: `/cuenta?alta` (el «Atrás» de `/inscripcion`) no es la pestaña.

Qué queda, sin `?volver=`: `/pozo-info` y `/pozo-nuevo` vuelven a `/pozo`,
`/ranking-info` a `/ranking`, `/rating-info` a `/rating` e `/inscripcion` a
`/cuenta?alta`. Las demás sólo enseñan «Atrás» cuando alguien les pasa un
`?volver=` que no es pestaña: `/pozo` desde `/tournaments`, `/players` desde
`/jugador`, `/partido` desde `/partidos-abiertos`, `/valorar?partido=` hacia la
lista `/valorar`. Una página que calcula su destino en el momento llama a
`vtVolver.poner(boton, ruta)`, como `/valorar`.

`/pozo` usaba `history.back()` con un «Inicio» al lado; los dos se fueron,
y `/tournaments` le pasa ahora `?volver=%2Ftournaments`.

Lo de abajo es la historia de cómo se llegó a la convención, y sigue valiendo.

No hay historial ni router: cada página es un `.html` suelto y su botón de
atrás lleva a donde diga su `onclick`. Mientras a una pantalla sólo se llegara
desde la portada, escribir `/` ahí era correcto. Deja de serlo en cuanto una
segunda pantalla enlaza a la misma página: el botón sigue yendo a la portada y
el usuario pierde el sitio donde estaba.

El 2026-11-01 pasaba en cinco páginas, todas por enlaces de `/cuenta`:
`/comunidad`, `/rating`, `/buzon`, `/valorar` (también desde `/history`) y
`/group-normativa`.

## La convención

**Quien enlaza dice a dónde se vuelve, con `?volver=`.** Ya existía en
`day.html` y `results.html`; ahora la usan también `comunidad.html`,
`rating.html`, `buzon.html`, `valorar.html` y `group-normativa.html`.
`/buzon` lo dejó el 2026-11-30: Adrián quitó su «Volver al inicio» porque
ya está la barra de pestañas de abajo, y `/cuenta` enlaza sin el parámetro.

- Quien enlaza añade `?volver=` con la ruta **codificada**:
  `/rating?volver=%2Fcuenta`. En JavaScript, `encodeURIComponent`.
- Quien lo recibe acepta **sólo rutas de este sitio**: tiene que empezar por
  `/` y no por `//`. Un `//evil.com` o un `http://…` sería un redirect
  abierto. Sin parámetro, a la portada, que es de donde se llega desde el menú.
- Hasta el 2026-11-30 las cuatro líneas se repetían en cada página; hoy están
  sólo en `vt-volver.js`.

El mismo nombre de parámetro lo usa `auth-client.js` para otra cosa —a dónde ir
**después de entrar**, cuando te manda a `/cuenta` sin sesión—, con la misma
regla de validación (`destino()` en `cuenta.html`). No se mezclan: el `volver`
de `/cuenta` es post-login y su botón «Volver» **no** lo usa, porque volvería a
la página sin sesión y `auth-client.js` te devolvería a `/cuenta` en bucle.

## `history.back()` no vale

`group-normativa.html` lo usaba. Desde `/cuenta` esa página se abre con
`target="_blank"`: en una pestaña recién abierta no hay historia y el botón
**no hacía absolutamente nada**, sin error ni aviso. Lo mismo valdría para
cualquier página a la que se entre por un aviso push o por un enlace pegado.

## Quien entra sin `?volver=`: la campanita y el push

A `/valorar` no se llega sólo por un enlace de otra pantalla. La campanita
(`api/_avisos.js`) y los avisos push enlazan a `/valorar?partido=3,7`, un grupo
de partidos concreto, y los genera el servidor: no hay un «de dónde vienes»
que puedan poner. Mandarlos a la portada dejaba al jugador sin ver el resto de
partidos que le faltan por valorar.

Por eso el orden del botón en `valorar.html` es: el `?volver=` de quien enlazó;
si no lo hay pero sí `?partido=`, la lista `/valorar`, que es la pantalla madre
del detalle; y si no, la portada. Una pantalla con detalle y lista propias
puede necesitar lo mismo.

## Si la etiqueta dice «al inicio», tiene que ir al inicio

`valorar.html` rotula el botón «Volver al inicio» (`buzon.html` también, hasta
el 2026-11-30). Cuando hay
`?volver=` el texto pasa a «Volver», y en `/valorar` con `?partido=` a «Volver
a tus partidos»: dejarlo sería una etiqueta que promete otra cosa que el
código hace. En `valorar.html` el texto se cambia **antes** de colgar el icono
de flecha, porque `textContent` vacía el enlace.

## Al añadir un enlace nuevo entre pantallas

Si la página destino ya tiene otra entrada, pásale `?volver=` con la ruta
actual. Si no lo tiene aún, el botón sigue yendo a la portada y ahí está el
fallo, que es silencioso: nadie avisa de que el atrás se fue a otro sitio.

Entradas a cada pantalla, a 2026-11-01: `rg -n "location *= *'/|href=\"/" *.html *.js`.
