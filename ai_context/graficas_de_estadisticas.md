# Las gráficas de `/statistics`

Fecha: 2026-11-30. Pestaña «Gráficas» de `/statistics`
(`front/pantallas/statistics/graficas.js`), módulo `api/_graficas.js`, tabla
`graficas`.

## Qué es

Hasta ahora las gráficas de la temporada —premios, evolución de los puntos,
mapa de rendimiento— se hacían fuera de la app y se mandaban por WhatsApp.
El grupo pidió tenerlas en la app: «la idea es que un admin pudiera subirlas,
reutilizando lo del zoom». Así que **no se calculan aquí**: son imágenes que
sube un administrador y que todos abren a pantalla completa con el visor del
tablón (`front/comun/vt-visor.js`, [[tablon_de_avisos]]).

Por eso «ningún dato inventado» no se puede contrastar contra un `SELECT`: lo
que dice cada gráfica es responsabilidad de quien la hizo. Lo que sí pinta la
app, fecha de subida y quién la subió, sale de la fila.

Leer es de cualquiera con sesión; subir y borrar, de administradores, y **lo
comprueba el servidor** (el tercer campo de `ACCIONES` en `api/tablon.js`),
no el botón escondido.

## Viven dentro de `api/tablon.js`

Las acciones `graficas`, `grafica`, `subirGrafica` y `borrarGrafica` están en
`api/tablon.js` y no en un `api/graficas.js` propio: el proyecto está en las
**12 funciones** del plan Hobby ([[recordatorios_y_cron]]) y una más rompería
el despliegue. La lógica está aparte, en `_graficas.js`, que como empieza por
`_` no cuenta como función.

## La imagen, como la foto del tablón

Sin almacenamiento de ficheros, la imagen va como data URL en
`graficas.imagen`, con el mismo tope y los mismos formatos: `_graficas.js`
reutiliza `imagenValida` de `_tablon.js` (`IMAGEN_MAXIMA`, 1 400 000
caracteres). La lista no trae las imágenes; cada una se pide por su id cuando
se acerca a la pantalla.

Lo que cambia respecto al tablón es cómo se prepara antes de subir:

- **Si el fichero cabe, va tal cual.** Una gráfica es texto pequeño y el
  JPEG lo emborrona. Las cinco que mandó el grupo el 2026-11-29 pesaban entre
  96 KB y 330 KB y entraron todas sin tocar (la mayor, 440 000 caracteres).
- **Si no cabe, se recodifica** probando `INTENTOS` en orden: WEBP primero,
  porque deja el texto más limpio; Safari no sabe escribir WEBP y devuelve
  PNG, que no suele caber y pasa al JPEG.
- **Se pueden elegir varias a la vez**, que es como llegan: en lote.

## Orden: la primera elegida, arriba

La lista sale por `id DESC` (la última subida arriba). Un lote subido en el
orden en que se eligió saldría al revés, así que la página lo sube del último
al primero. Comprobado: eligiendo «grande, pequeña», la grande quedó arriba.

## Decisiones que parecen errores

- **Subir no avisa al grupo.** Un lote de cinco gráficas serían cinco push.
  Si se quiere avisar, lo natural es un aviso del tablón con el enlace
  `/statistics?vista=graficas`, que abre directamente la pestaña.
- **No tienen título.** La gráfica ya lleva el suyo dentro de la imagen; un
  campo aparte sólo lo repetiría.
- **El esquema no está en `ensureSchema()`**, por el techo de tamaño, igual
  que `tablon` ([[tamano_del_codigo_y_trinquete]]).
- **`switchView()` no cambia `currentView` al ir a «Gráficas».** `sortState`
  se indexa con él; la pestaña de gráficas no es una vista de la tabla.
- Si falla la lista, se puede pulsar «Reintentar» o volver a la pestaña. La lista
  queda cargada solo tras recibir una respuesta válida, también si está vacía.
- **`.event-type-filter[hidden]` necesita su regla**: la clase lleva
  `display:flex`, que gana al atributo `hidden`.

Relacionado: [[tablon_de_avisos]], [[tabla_de_rating_en_movil]].
