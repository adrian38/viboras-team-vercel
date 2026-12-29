# Catálogo de componentes: qué usar para cada cosa

Fecha: 2026-12-28. **Leer antes de cualquier cambio que se vea**: un control,
pero también un mensaje de error, un aviso, un estado de carga o un texto que
pinta el JavaScript. La entrega dice qué filas se usaron.

Cómo se usa: buscar la necesidad en «Elegir en diez segundos», ir a su sección
y copiar el marcado de la pantalla de ejemplo. Los motivos y las fechas de cada
pieza están en [[catalogo_historial]]; las reglas de trabajo, en
[[reglas_de_trabajo]].

## La regla

**La misma pregunta, el mismo control**, en todas las pantallas (Adrián,
2026-11-30).

1. Antes de escribir CSS para algo, buscarlo aquí.
2. Si está, se usa su clase. En la página sólo queda su sitio (márgenes),
   nunca su aspecto.
3. Si no está, nace en `front/comun/theme.css` (y su JavaScript en
   `front/comun/`), con su fila aquí **en el mismo commit**. Que hoy la use una
   sola pantalla no es motivo para que viva en ella.
4. Si aparece un control de página que duplica uno de aquí, se migra o se
   apunta en «Pendiente de unificar».
5. En el `<style>` de una página, ningún selector de etiqueta suelto
   (`label{}`, `svg{}`): alcanza a las piezas comunes que se montan encima.

Clases como `cat-tab`, `view-btn` o `pestana` junto a una `.vt-*` son ganchos
del JavaScript, sin estilo. No volver a dárselo.

## Elegir en diez segundos

| Necesito… | Uso | Sección |
| --- | --- | --- |
| Que se haga lo principal de la pantalla | `.vt-btn` | Botones |
| Una acción secundaria | `.vt-btn--ghost` | Botones |
| Una acción discreta o un enlace con forma de botón | `.vt-btn--quiet` | Botones |
| Borrar o quitar | `.vt-btn--danger` + `vtDialogo.confirmar({ peligro: true })` | Botones, Diálogos |
| Mandar algo al WhatsApp del grupo, un mensaje o una imagen | `.vt-btn--whatsapp` + `vtCompartirPartido` | Botones |
| Una acción menor en texto | `.vt-enlace-accion` | Botones |
| Seguir a un jugador | `vtSeguir` | Botones |
| Llevar a otra pantalla desde una fila | `.vt-fila-enlace` | Navegación |
| Elegir **una** de 2 a 4 opciones cortas y fijas | `.vt-segmentos` | Elegir |
| Filtrar una lista, con cuántos hay de cada | `.vt-filtros` | Elegir |
| Marcar **varias** cosas, o contestar sin respuesta puesta | `.vt-casilla` | Elegir |
| Elegir una de una lista media | `select.vt-select` | Elegir |
| Elegir un jugador | `vtCombo` | Elegir |
| Escribir un dato | `.vt-field` + `.vt-input` | Campos |
| Una fecha, una hora, un número, un fichero | filas propias | Campos |
| Buscar en una lista | `input[type=search][data-vt-busqueda]` | Campos |
| Decir que algo **salió bien** | `vtToast` | Mensajes |
| Decir que algo **se rechazó** | `.vt-nota-aviso--error` | Mensajes |
| Decir algo que **hay que saber** | `.vt-nota-aviso` | Mensajes |
| Decir que **está en ello** | `.vt-estado`, `vtCargando` | Mensajes |
| Decir que **no hay nada** | `.vt-vacio` | Mensajes |
| Decir que **no se pudo cargar** | `vtCargando.fallo` | Mensajes |
| Preguntar, avisar o pedir un dato | `vtDialogo` | Diálogos |
| Ver una foto en grande | `vtVisor` | Diálogos |
| Agrupar contenido | `.vt-card` → `.vt-panel` → `.vt-well` | Cajas |
| Un estado o una categoría | `.vt-badge` | Etiquetas |
| Un dato corto | `.vt-chip` | Etiquetas |
| Datos en filas y columnas | `.vt-table` | Tablas y listas |
| Una lista donde el orden manda | `.vt-orden` | Tablas y listas |
| Un partido | `vtPartido` | Partidos |
| Apuntar un marcador | `vtMarcador` o `vtMarcadorTorneo` | Partidos |

### Parejas que se confunden

| ¿Esto o lo otro? | Cómo decidir |
| --- | --- |
| Segmentos o filtros | Opciones fijas → segmentos. Las opciones salen de los datos → filtros |
| Segmentos o casillas | Hay una respuesta por defecto y se elige una → segmentos. Se eligen varias, no caben, o preseleccionar sería inventarse la respuesta → casillas |
| Segmentos o desplegable | Hasta 4 y cortas → segmentos. Más, o largas → `select.vt-select` |
| Desplegable o buscador | Personas → siempre `vtCombo`. Lo demás → `select.vt-select` |
| Toast o nota | Salió bien y no hay que hacer nada → toast. Hay que leerlo para seguir → nota. **Un rechazo nunca va en un toast: se va solo** |
| Nota o diálogo | Hay un sitio en pantalla donde ponerlo → nota. Hay que contestar, o ya no queda dónde → diálogo |
| Vacío o fallo | El servidor contestó «cero» → `.vt-vacio`. No contestó → `vtCargando.fallo`. Un fallo nunca se pinta como lista vacía |
| Badge o chip | Clasifica (categoría, estado, tipo) → badge. Es un dato suelto → chip |
| Chip o botón | Si no se toca, no lleva caja de botón. El único chip que se toca es `.vt-chip--quitar` |
| Card, panel o well | Bloque de la página → card. Caja dentro de una card → panel. Datos o gráfica hundidos → well |
| Tabla u orden | Sólo se lee → tabla. Cada fila tiene controles → `.vt-orden` |
| Ghost o quiet | Alternativa real a la principal → ghost. Prescindible → quiet |
| Danger o ghost | Sólo es danger lo que borra o quita. «Administración» o el «Cancelar» de un formulario son ghost |

## Pantalla y navegación

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Contenedor | `.vt-page` | Envolver todo el contenido; pone el ancho, el mismo en todas, y el hueco entre bloques | No separar los bloques con márgenes: el hueco es suyo. Ni un ancho propio | todas |
| Cabecera | `<header class="vt-cabecera">` con `h1.vt-gold` y `.vt-label` opcional | El nombre de la pantalla | Sin logo: sólo lo lleva la portada | `/buzon` |
| Atrás | `button.vt-volver` dentro de la cabecera, con `data-volver="/…"`, `aria-label="Atrás"` y `vt-volver.js` | Toda pantalla secundaria, aunque vuelva a una pestaña | No en Inicio, Avisos, Partidos, Comunidad, Perfil ni `/amistoso`. Ver [[boton_atras_y_parametro_volver]] | `/buzon` |
| Barra de pestañas | `<nav class="vt-nav">` | Copiarla igual en cada página, con su `aria-current` | No montarla por script. Ver [[barra_de_navegacion]] | todas menos `/amistoso` |
| Fila que lleva a otro sitio | `.vt-fila-enlace` con `__cuerpo`, `__titulo`, `__flecha` e `__icono` opcional | Accesos y fichas: se pulsa la fila entera | No para una acción que ocurre aquí: eso es un botón | `/valorar`, `/cuenta`, `/administracion` |
| Título de sección | `.vt-sec-title` | El título de una parte dentro de una tarjeta; pone la barrita dorada. Dentro de un `.vt-campos`, con `.vt-mb-0`: la separación ya la pone él | No añadir otra marca | `/administracion` |
| Texto pequeño en mayúsculas | `.vt-label` | Subtítulo de cabecera, rótulo de una cifra | No como etiqueta de un grupo de opciones: eso es un `<legend>` | `/cuenta` |
| Página de texto largo | `.vt-doc` sobre una `.vt-card` | Normativa y «Cómo funciona» | | `/group-normativa` |
| Palabra destacada de un titular | `.vt-gold-grad` | Sólo en las páginas de texto largo | No en títulos de pantalla: esos llevan `.vt-gold` | `/rating-info` |
| Fórmulas | `.vt-formula` | Bloques de MathJax | | `/rating-info` |
| Filtro que sobrevive a «Atrás» | `vtEstadoUrl.leer(clave)`, `vtEstadoUrl.poner({ clave: valor })`, `vtEstadoUrl.aqui()` | Cualquier filtro, pestaña o desplegable que elija **qué se ve** en una pantalla con enlaces a otras | El valor por defecto se pasa como `null`: no se escribe en la URL | `/history` |

## Botones

Todos son `.vt-btn` más una variante. Miden 44 px de alto, como un campo; el
pequeño 34 y el de sólo icono 40.

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Principal | `.vt-btn` | Lo que se viene a hacer. Una por bloque | Dos doradas juntas: una sobra | `/buzon` |
| Secundaria | `.vt-btn--ghost` | Alternativa a la principal, «Cancelar» de un formulario, «Reintentar» | Dentro de un diálogo, «Cancelar» es `.vt-btn--quiet` y lo pone `vtDialogo` | `/history` |
| Discreta | `.vt-btn--quiet` | Enlaces con forma de botón, botones de sólo icono | | portada |
| Peligro | `.vt-btn--danger` | Sólo lo que borra o quita | Siempre pregunta antes con `peligro: true` | `/tablon` |
| WhatsApp | `.vt-btn--whatsapp` | Guardar y compartir en el mismo gesto. El texto dice lo que hace y termina en `vtCompartirPartido.etiqueta()` | El verde no se usa para nada más | `/partido` |
| Acción en texto | `.vt-enlace-accion` | La misma acción sin compartir, «No se jugó», «Editar», «¿Has olvidado la contraseña?». Si lleva a otra pantalla («Ver partido»), es un `<a>` | No para la acción principal | `/partido` |
| Pequeño | `.vt-btn--sm` | Dentro de una fila, una tabla o una tarjeta | No como botón final de un formulario | `/history` |
| Sólo icono | `.vt-btn--quiet.vt-btn--icon` con `aria-label` | Lápiz de una fila, ojo de la contraseña | Si el icono no se entiende solo, lleva texto | `/cuenta` |
| A todo el ancho | `.vt-btn--ancho` | La única acción de una tarjeta estrecha | | `/valorar` |
| Fila de botones de un bloque | `.vt-acciones` | El pie de un formulario o tarjeta; por debajo de 560 px los apila a lo ancho. Dentro de `.vt-campos` no suma su margen: el hueco es el de la columna | En una tarjeta de partido es `.vt-partido__acciones` | `/submit-result` |
| Botones pequeños seguidos | `.vt-botones` (`--centro`) | Dos o tres `.vt-btn--sm` que no son el pie de un formulario: siguen en fila en el móvil. Con todos `hidden` no ocupa sitio | El pie de un formulario o diálogo: `.vt-acciones` | `/tablon`, `/pozo`, `/apocalipsis` |
| Botón que habla con el servidor | `vtDom.unaVez(boton, tarea)`; en un formulario, `disabled` mientras envía | Que no se mande dos veces | Los `onclick` de `vtDom.el` y los `data-accion` de `vtPartido.escuchar` ya lo hacen | `/tablon` |
| Seguir a un jugador | `vtSeguir.crear(jugador, alCambiar)` → `{ boton, nota }`; `vtSeguir.cuantos(n)` | «Seguir» / «Siguiendo» junto a un jugador, y «3 seguidores». La página coloca el botón y, cerca, la `nota` donde sale el rechazo | Da `null` si no se le puede seguir (eres tú, o tu cuenta no tiene jugador): no se pone nada | `/comunidad`, `/jugador` |

Para esconder un botón, o cualquier otra cosa, se usa el atributo `hidden`,
nunca `style.display`.

## Elegir

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Segmentos | `.vt-segmentos` > `.vt-segmentos__opcion` | Una de 2 a 4 opciones fijas. `aria-selected` si son pestañas, `aria-pressed` si es un valor que se guarda | **Siempre sale con una elegida, y es la primera por la izquierda.** Excepción: `/valorar`, donde no elegir es no votar | `/buzon`, `/statistics` |
| Segmentos con teclado y cuenta | `vtSegmentos.montar(caja, panel, inicial, alElegir)`; botones con `data-filtro` | Pestañas que cambian un panel. `.contar(mapa)` pone la cuenta sin perder el foco; `.marcar(filtro)` enciende una desde la pantalla. Si cada pestaña tiene su panel, `panel` es `{ filtro: panel }` | Pestañas a mano: sin esto no van con las flechas | `/partidos`, `/history`, `/tournaments`, `/statistics`, `/ranking`, `/cuenta` |
| Segmentos que son pantallas | además `.vt-segmentos--pantallas` | Cada opción es otra URL | Una por pantalla | `/pozo` ↔ `/apocalipsis` |
| Segmentos con icono encima | `.vt-segmentos--apilado` | Opciones con icono | | `/valorar` |
| Filtros con cuenta | `.vt-filtros` > `.vt-filtro[aria-pressed]` | Filtrar por lo que haya en los datos («Todos (12)») | Dos opciones fijas: son segmentos | `/comunidad`, `/tablon` |
| Casillas | `label.vt-casilla` con su `<input>`; varias, en `.vt-casillas` (`--compactas` si aprietan en móvil) | Marcar varias, un consentimiento, o radios **sin** respuesta puesta | Un sí/no con valor por defecto claro: segmentos | `/inscripcion`, `/partido-nuevo` |
| Desplegable | `select.vt-select` + `vt-controles.js` | Una de una lista media | Jugadores: `vtCombo`. Tras asignar `.value` por código, `vtControles.actualizar(campo)`. La opción vacía dice qué se pide («Elige»), sin guiones | `/tournaments` |
| Buscador de jugador | `vtCombo.montar(select)` (el `select` con `data-vt-busqueda`, en su propia caja); en resultados, `vtResultados.montarJugador` | Elegir una persona | Al pulsar el botón se lee `select.vtCombo.valorFirme()`, no `select.value`. Se ve el texto de la opción y vale su `value`. Con `data-vt-vacio`, la opción vacía («Todos») se puede elegir: un filtro | `/apocalipsis`, `/players`; con «Todos», `/history`; con `vtResultados`, `/submit-result` |
| Preseleccionarme | `vtPreseleccionarJugador(select)` | Que un selector de jugador salga conmigo | | `/day` |
| Elegidos que se quitan | `button.vt-chip.vt-chip--quitar` en `.vt-chips` | Personas ya elegidas | | `/partido-nuevo` |

## Campos y formularios

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Campo con etiqueta | `.vt-field` > `label` + `.vt-input` / `.vt-textarea` | Cualquier dato escrito | **Nunca por debajo de 16 px**: el iPhone amplía la página | `/buzon` |
| Grupo de opciones con título | `fieldset.vt-field` > `legend` + `.vt-casillas` | «Nivel», «Posición» | Un `<span class="vt-label">` como título | `/partido-nuevo` |
| Columna de campos | `.vt-campos` | Los campos, uno debajo de otro | Un `<p>` dentro lleva `.vt-mb-0` | `/cuenta` |
| Campos cortos en rejilla | `.vt-rejilla` | Nombre y día, puntos, pistas | Textos largos | `/pozo-nuevo` |
| Número | `input.vt-input.vt-input--numero[type=number]` con `inputmode`, `min`, `max` | Puntos, pistas, juegos | | `/pozo-nuevo` |
| Fecha | `input.vt-input.vt-fecha-campo[type=date]` + `vt-controles.js` | Elegir un día. Conserva `min`, `max`, `required` y el valor ISO | El calendario del navegador | `/partido-nuevo` |
| Mes | `vtControles.elegirMes({ valor, min, max })` desde un `.vt-btn--ghost` | Cambiar el mes de una gráfica | | `/players` |
| Hora | `select.vt-select` con `vtHorario.horas` | Horas en punto del horario de pistas | **Nunca `input[type=time]`.** Ver [[horario_de_pistas]] | `/partido-nuevo` |
| Fichero | `input.vt-fichero[type=file]`, o botón de la app y campo oculto | Con nombre de archivo a la vista, o abrir galería o cámara | | `/tablon`; con botón, `/cuenta` |
| Búsqueda | `input.vt-input[type=search][data-vt-busqueda]` + `vt-busqueda.js` | Filtrar escribiendo. Comparar con `vtBusqueda.normalizar`. Creado por código: `vtBusqueda.montar(campo)` | | `/comunidad` |
| Sección que se abre | `details.vt-plegable` > `summary` | Lo opcional o largo | Lo que hace falta para seguir | `/amistoso` |
| Error de un campo | `form[data-vt-validar]`, o `errorDeCampo(control, ancla)` de `vt-validacion.js` | Un dato concreto que falta o está mal | El rechazo del envío entero: `.vt-nota-aviso--error` junto al botón | `/inscripcion` |

`vt-controles.js` se carga con `type="module"`: `window.vtControles` no existe
hasta que termina de parsearse la página. Sin él, `.vt-select`,
`.vt-fecha-campo` y `data-vt-validar` se quedan con la pinta del navegador.

## Mensajes y estados

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Hecho | `vtToast('Guardado')` (`pwa.js`) | Confirmar un guardado. Una frase, sin punto final; con dos o más, todas con punto | Errores | `/tablon` |
| Aviso | `.vt-nota-aviso` | Lo que hay que saber antes de seguir | Texto de relleno | `/partido` |
| Rechazo | `.vt-nota-aviso.vt-nota-aviso--error` con `role="alert"` | El `message` del servidor, junto a lo que lo provocó. Vacía se esconde sola | Una carga que falla: `vtCargando.fallo` | `/buzon` |
| Estado | `.vt-estado` con `role="status"` | «Enviando…», «Cargando…», una línea explicativa en gris | Errores | `/buzon` |
| Vacío | `.vt-vacio`; en una tabla, en el `td[colspan]` | «Todavía no hay avisos» | Un fallo de red | todas las listas |
| Primera carga | `vtCargando.arranque(tarea, 'texto')` | Tapar la página hasta que **todo** esté pintado | Lo que la tarea no espera sale después, como un flashazo. Ver [[pantalla_de_carga]] | todas las que cargan |
| Carga posterior | `vtCargando.mientras(tarea, 'texto')` | Una espera que no es una llamada al API, o varias con su propio texto | Dentro de un `arranque`. Las llamadas de `vtApi` y `vtPartido.llamar` ya ponen el velo solas | `/pozo` |
| Irse a otra pantalla tras guardar | `vtCargando.ir(url, reemplazar)` | El velo sigue hasta que llega la otra. Con `true`, el formulario enviado sale del historial | `window.location` después de un guardado | `/partido-nuevo` |
| Carga que falla | `vtCargando.fallo(caja, error, cargar)` | El motivo y «Reintentar» donde iba el contenido | «Recarga la página»: la app instalada no tiene ese botón | `/administracion` |
| Foto que se pide aparte | `vtCargando.imagen(img, pedirla, 'No se pudo cargar la foto.')` | Si no llega, el motivo y «Reintentar» en su sitio | Quitar la foto sin decirlo | `/tablon` |
| Formulario que necesita datos | `vtCargando.formulario(form, cargar)` | Esconderlo si no llegan | Dejarlo a medio cargar: guardaría otra cosa | `/partido-nuevo` |
| Estado con su acción al lado | `.vt-panel.vt-panel--estado`, `--completo` | Cómo va algo y el enlace para seguirlo: «Formulario de inscripción: sin rellenar · Rellenar». También la fila de una lista con un solo botón: «Quién tiene acceso · Quitar» | Varios controles por fila: `.vt-orden` | `/cuenta`, `/administracion?vista=reservas`, `/partido` (la pista de cada hora) |

## Diálogos y capas

Nunca `alert()`, `confirm()` ni `prompt()`. Todas devuelven una promesa.

| Elemento | Pieza | Úsala para | Ojo |
| --- | --- | --- | --- |
| Preguntar | `vtDialogo.confirmar({ titulo, texto, aceptar, peligro })` → `true`/`false` | Antes de borrar o de algo sin vuelta | `titulo` es sólo la pregunta, que va en mayúsculas; lo que pasa después, en `texto`. `aceptar` dice la acción («Borrar torneo»), no «Aceptar» |
| Avisar | `vtDialogo.avisar(texto, { titulo })` | Algo que hay que leer y ya no tiene sitio en pantalla | Si hay sitio, nota |
| Pedir un dato | `vtDialogo.pedir({ titulo, tipo, valor, min, max })`; con `multilinea` y `longitudMaxima`, texto largo; con `error`, el rechazo encima del campo al volver a abrirlo con lo escrito en `valor` | Un dato suelto | Dos o más: formulario. Cancelar devuelve `null` |
| Elegir una salida | `vtDialogo.elegir({ titulo, texto, opciones })` | Varias salidas de una misma cosa | |
| Diálogo que cambia por dentro | `vtDialogo.montar` | Procesos con pasos | |
| Foto en grande | `vtVisor.enlazar(img, titulo)`; un trozo de página, `vtVisor.abrir(nodo, titulo)` | Fotos, gráficas, el cartel | |
| Capas | `--vt-z-contenido`, `-flotante`, `-velo`, `-modal`, `-toast`, `-splash` | Cualquier `z-index` | Nunca un número suelto |

## Cajas

| Elemento | Pieza | Úsala para | No la uses para / ojo |
| --- | --- | --- | --- |
| Tarjeta | `.vt-card` | Un bloque de la página | Una card dentro de otra: es un panel |
| Tarjeta con filo dorado | `.vt-card--accent` | El bloque principal de la pantalla | Ponérselo a todas |
| Tarjeta con resplandor | `.vt-card--glow` | Destacar **una** | |
| Panel | `.vt-panel` | Filtros de encima de una lista (cada uno, un `.vt-field` o una `.vt-casilla`, sin retocar el relleno), un elemento de una lista, el resultado de un cálculo | |
| Hueco hundido | `.vt-well` | Cifras y gráficas | Contenido que se toca |

## Etiquetas y datos cortos

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Categoría o estado | `.vt-badge`, con `.vt-badge__dot` si lleva punto; `--estado` toma el color de `--vt-badge-color` | Nivel, tipo de aviso, periodo | | `/comunidad` |
| Dato corto | `.vt-chip`; `--gold`, `--verde` (ganado), `--rojo` (perdido), `--apagado` (empate, neutro) | Un dato junto a un título, el resultado de un partido | Algo que se toque | `/history` |
| Puesto | `.vt-puesto`, `--1`, `--2`, `--3` | La posición en una clasificación | Un número de pista o de orden | `/ranking` |
| Cifra grande | `.vt-score` | El número protagonista | Más de una por tarjeta | `/cuenta` |
| Iniciales de una persona | `.vt-inicial` (`--lg`, `--sm`, `--gris`) con `vtFoto.iniciales(nombre)` | El círculo de quien sea, con o sin foto. En la plaza de un partido, además `.vt-plaza__ficha` | Un número de orden: `.vt-puesto` o `.vt-orden__num` | `/comunidad`, `/cuenta` |
| Foto de jugador | `vtFoto.pintar(circulo, id, version, nombre?)`; con `nombre`, se amplía al tocarla. En una plantilla de texto, `vtFoto.html(nombre, id, version, clases)`, que da el círculo entero | Todo círculo de iniciales. Propia: `.vt-foto-editar` | Ver [[fotos_de_jugador]] | `/comunidad` |
| Nombre de la categoría | `categoriaDeRating(rating)` (`vt-categorias.js`) | Pasar de rating a «Avanzado» | Escribir los cortes a mano. Ver [[categorias_de_rating]] | `/comunidad` |
| Barras de fiabilidad | `getFiabilidadConfig(rd)` (`vt-categorias.js`) | Color, barras y texto | | `/rating` |
| Estrellas | `vtCalificacion` (`vt-calificacion.js`): `deJugador`, `texto(nota)` («4,5») y `estrella(1, 0.5 o 0)` | La calificación de 1 a 5 | Ver [[calificacion_de_estrellas]] | `/comunidad` |
| Icono | `<span class="ms notranslate" translate="no" aria-hidden="true">nombre</span>`; `.ms--sm`, `.ms--lg` | Acompañar a un texto | El nombre tiene que estar en `icon_names=` de `theme.css`, o sale escrito | todas |

## Tablas y listas

| Elemento | Pieza | Úsala para | No la uses para / ojo | Ejemplo |
| --- | --- | --- | --- | --- |
| Tabla | `.vt-table`, dentro de `.vt-table-wrap` si lleva borde | Datos que se leen en columnas | **Tiene que caber a 320 px**: la columna prescindible lleva `.vt-solo-ancho`. Sólo `/statistics` se desliza de lado | `/ranking` |
| Columna de números | `.vt-num` | Cifras: van centradas y con ancho fijo | No alinearlas a la derecha | `/pozo` |
| La cifra que manda en la tabla | `td.vt-cifra` | Los puntos, el rating o el marcador: dorada y condensada. Una columna por tabla | No alinea: eso lo pone `.vt-num` o la página | `/ranking`, `/history` |
| Mi fila en una clasificación | `tr.vt-table__yo` | Raya dorada a la izquierda y negrita | Resaltar otra cosa: el fondo dice quién pasa de ronda | `/pozo`, `/apocalipsis` |
| Lista de tarjetas o fichas | `.vt-lista` (`--junta`) | Una debajo de otra, con el hueco común. `--junta`, 8 px: filas `.vt-fila-enlace` o botones a lo ancho seguidos | Los bloques de la página: su hueco es de `.vt-page` | `/comunidad`, `/tablon`; `--junta`, `/cuenta`, `/partido` |
| Ordenar por columna | `.vt-btn.vt-btn--quiet.vt-table__orden` en `th[scope=col]`, con `aria-sort` | Cabeceras que ordenan. Se repinta sólo el cuerpo | | `/statistics` |
| Lista ordenada con controles | `ol.vt-orden` > `li.vt-orden__fila` (`--aparte`), `li.vt-orden__titulo`; dentro `__num`, `__cuerpo` (`--pila`), `__nombre`, `__nota`, `__lado` (`--choca`), `__accion`, `__detalle`, `__linea`; `.vt-lado-perfil` | Jugadores de un pozo, parejas, grupos, desempates | Una tabla con botones: se sale en el móvil | `/pozo-nuevo` |
| Lista de resultados | `vt-resultados.css` + `vtResultados` (`celdas(m)`: jugadores y marcador; `conFecha(partidos)`) | Historial y torneos | | `/history` |
| Avisos personales | `.vt-avisos__lista`, `__grupo` (`--ahora`), `__titulo`, `__item`, `__estado` | La bandeja de la campanita, y sólo ella | | `/tablon` |
| Descargar Excel | `vtExcel.descargar(nombre, hoja, filas)` (`excel-export.js`) | Exportar | Otra librería. Ver [[exportar_jugadores]] | `/history` |

## Partidos y torneos

| Elemento | Pieza | Úsala para | Ejemplo |
| --- | --- | --- | --- |
| Tarjeta de un partido convocado | `vtPartido.cuerpo(partido, opciones)`; sola en su pantalla, `.vt-partido--unico` | Cualquier partido con sus cuatro plazas. Pinta `.vt-plaza` y sus variantes (`--libre`, `--yo`, `--organiza`, `--mover`, `--propuesta`): no escribirlas a mano. Con `esperando`, dice quién está en lista de espera | `/partidos` |
| Acciones de la tarjeta | `.vt-partido__acciones` (botones) y `.vt-partido__menores` (enlaces, debajo); en una lista, `vtPartido.enlaceVer(partido)` el primero de los enlaces, y `enlaceEditar(partido, soyAdmin)` y `enlaceCancelar(partido, soyAdmin)` los últimos | Lo principal arriba, lo menor abajo. Toda tarjeta de una lista lleva «Ver partido» | `/partido`, `/partidos` |
| Partido completo sin mí | `vtPartido.botonEspera`, `vtPartido.notaEspera` | Lista de espera | `/partidos-abiertos` |
| Partido terminado | `vtPartido.accionesTerminadas`, `confirmarCancelacion`, `confirmarSinMarcador`, `confirmarEmpate` | Meter resultado o cerrarlo. Antes de que salga alguien, `alSalirTexto` dice si cambia de organizador o se cancela, y `confirmarBaja` o `confirmarQuitar` preguntan | `/partidos` |
| Apuntar a otros | `vtApuntarA.panel` (el hueco lo pone su `.vt-campos`), `.abrir`, `.confirmar` | Elegir a una o varias personas para un partido | `/partido` |
| Compartir | `vtCompartirPartido.compartir`, `.boton(id)`, `.etiqueta()` | El mensaje de WhatsApp. La pantalla carga también `vt-dialogo.js` | `/partido` |
| Compartir una imagen | `vtCompartirPartido.compartirImagen(fichero)`, con el `File` en el formato que diga `.tipoDeImagen()`, preparado **antes** del toque | Mandar una imagen al grupo: en el móvil abre la hoja, en escritorio la copia y, si no puede, la descarga | `/apocalipsis-cartel` |
| Añadir al calendario | `vtCalendario.boton(partido)` | Partido completo en el que juego. El servidor manda `partido.calendario`; sin él no pinta nada | `/partido`, `/partidos` |
| Marcador al mejor de tres | `vtMarcador.crear({ valores, stb, alAvisar })`, `vtMarcador.leer(nodo)` | Sets de ranking y amistosos. `.vt-marcador--un-set` para los históricos a un set | `/submit-result` |
| Marcador a juegos | `vtMarcadorTorneo.crear` | Pozo y Apocalipsis | `/pozo` |
| Resultado de un amistoso | `vtResultadoAmistoso.abrir` | Apuntarlo o corregirlo | `/partido` |
| Torneo por pistas | `vt-torneo.css`: `.partido`, `.partido__cruce`, `.ronda`, `.marcador` | Jornadas y cuadros | `/apocalipsis` |
| Número de una pista | `.vt-pista` (`--alta`, la de arriba del Pozo) | El círculo con el número de pista. Un puesto es `.vt-puesto`; el orden de una lista, `.vt-orden__num` | `/pozo`, `/pozo-info` |
| Perfil de un jugador | `vt-perfil.css`: `.trio`, `.cifras`, `.medidor`, `.estrellas`, `.persona` | La ficha propia y la ajena | `/jugador` |
| Cartel del Apocalipsis | `.cartel__*`, en su propia página a propósito; ampliar es una lupa `.vt-btn--ghost.vt-btn--icon` en su esquina | Es una imagen compuesta, no un control | `/apocalipsis-cartel` |

Las hojas `vt-perfil.css`, `vt-resultados.css` y `vt-torneo.css` se enlazan
detrás de `theme.css`. Sus clases no llevan prefijo `vt-`: sólo existen en las
pantallas que cargan la hoja.

## Colocar las cosas

| Necesito… | Uso |
| --- | --- |
| Hueco entre bloques de la página, o entre campos | Lo ponen `.vt-page` y `.vt-campos`: nada que añadir |
| Un ajuste suelto | `.vt-mt-0/xs/sm/md/lg`, `.vt-mb-0/xs/sm` |
| Una fila | `.vt-row`; con los extremos separados, `.vt-between`; lo que crece, `.vt-grow` |
| Separar con una línea | `.vt-raya` |
| Centrar texto | `.vt-centro` |
| Texto secundario | `.vt-muted`, `.vt-small`; en oro, `.vt-gold` |
| Texto sólo para lector de pantalla | `.vt-solo-lector` |
| Colores, radios, espacios, sombras | `var(--vt-*)`, siempre. Ver [[sistema_visual_viper_strike]] |

Ningún `style="…"` en el marcado. Desde el JavaScript sólo se escribe el estilo
que **sale de un dato** (el ancho de una barra, `--vt-badge-color`).

## JavaScript común que no pinta

| Necesito… | Uso | Ojo |
| --- | --- | --- |
| Pedir algo al API | `vtApi.pedir(url, opciones, 'mensaje')`: devuelve el JSON o lanza un `Error` con su `message` | `getNames` y `getResults` no llevan `ok`: `vtApi.leer`. Si se decide según el código HTTP, `vtApi.respuesta`. Ningún `fetch` en una pantalla. Enseña el velo mientras dura; `velo: 'texto'` lo cambia y `velo: false` lo quita, sólo en lo que nadie ha pedido |
| Crear nodos | `vtDom.nodo(tag, clase, texto)` o `vtDom.el(tag, props, ...hijos)` | En código nuevo, nunca `innerHTML` con datos |
| Saber quién soy | `await window.vtMe` (`null` sin sesión; con `window.vtMeFallo`, no se pudo preguntar) | El permiso lo comprueba el servidor |
| Decir un día o una hora de la base | `vtCuando.dia`, `vtCuando.diaYHora` | Siempre en hora de Madrid. Para ordenar por una fecha «DD/MM/AAAA», `vtCuando.isoDe`. `vt-fecha.js` es otra cosa: el calendario |
| Saber qué día es hoy | `vtHorario.hoy()`, `vtResultados.hoy()` | |
| Calcular el rating | `vtGlicko`, con `vtInicial` y `vtNivel` cargados antes | No escribir otro motor. Ver [[motor_de_rating_duplicado]] |
| Fechas y cortes de rating | `vtRatingDatos` | `/rating` y `/rating-test` |
| Saber quién ganó un partido guardado | `vtResultados.ganador(m)` | |
| Enviar resultados sin duplicar al reintentar | `vtResultados.prepararLote` | |
| Avisos push | `vtPush`: lo carga solo `auth-client.js` | Ver [[avisos_push]] |

Piezas de una sola función que montan otras y no se usan a mano: `vt-campo.js`,
`vt-selector.js` (`.vt-selector`) y `vt-fecha.js` (`.vt-fecha__*`), que carga
`vt-controles.js`; `vt-inscripcion.js`, los valores del alta que comparten la
página y el API; `splash.js` (`.vt-splash`), la bienvenida; `instalar.js`
(`.vt-instalar`), la fila de instalar de la portada.

## Qué fichero cargar

El nombre del fichero no siempre se deduce del de la pieza. Todos están en
`front/comun/`. `theme.css`, `pwa.js`, `auth-client.js` y `splash.js` ya van en
todas las páginas.

| Pieza | Fichero | Necesita además |
| --- | --- | --- |
| `vtApi` | `vt-api.js` | |
| `vtApuntarA` | `vt-apuntar-a.js` | `vt-combo.js`, `vt-dialogo.js`, `vt-partido-tarjeta.js`, `vt-partido-compartir.js` |
| `vtBusqueda` | `vt-busqueda.js` | `vt-dom.js` |
| `vtCalendario` | `vt-calendario.js` | |
| `vtCalificacion` | `vt-calificacion.js` | `vt-glicko.js` |
| `vtCargando` | `vt-cargando.js` | |
| `vtCombo` | `vt-combo.js` | |
| `vtCompartirPartido` | `vt-partido-compartir.js` | `vt-dialogo.js` |
| `vtControles`, `.vt-select`, `.vt-fecha-campo`, `data-vt-validar` | `vt-controles.js` (`type="module"`) | trae lo suyo |
| `vtCuando` | `vt-cuando.js` | |
| `vtDialogo` | `vt-dialogo.js` | |
| `vtDom` | `vt-dom.js` | |
| `vtEstadoUrl` | `vt-estado-url.js` | |
| `vtExcel` | `excel-export.js` | |
| `vtFoto` | `vt-foto.js` | `vt-api.js`; `vt-visor.js` si se amplía |
| `vtGlicko` | `vt-glicko.js`, sin `defer` | |
| `vtHorario` | `vt-horario.js` | |
| `vtInicial`, `vtNivel` | `rating-inicial.js`, `nivel-votos.js`, antes del script de la página | |
| `vtMarcador` | `vt-marcador.js` | |
| `vtMarcadorTorneo` | `vt-marcador-torneo.js` y `vt-torneo.css` | `vt-dialogo.js`, `vt-dom.js` |
| `vtMe`, `vtPreseleccionarJugador`, `vtPush` | `auth-client.js`, que carga `avisos-push.js` | |
| `vtPartido` | `vt-partido-tarjeta.js` | `vt-dialogo.js`, `vt-dom.js`, `vt-foto.js`; `vt-estado-url.js` para `enlaceVer` |
| `vtRatingDatos` | `vt-rating-datos.js` | `vt-glicko.js` |
| `vtResultadoAmistoso` | `vt-resultado-amistoso.js` | `vt-dom.js`, `vt-marcador.js`, `vt-partido-tarjeta.js` |
| `vtResultados` | `vt-resultados.js` y `vt-resultados.css` | `vt-api.js`, `vt-combo.js` |
| `vtSegmentos` | `vt-segmentos.js` | |
| `vtSeguir` | `vt-seguir.js` | `vt-api.js`, `vt-dom.js` |
| `vtToast` | `pwa.js` | |
| `vtVisor` | `vt-visor.js` | |
| `.vt-volver` | `vt-volver.js` | |
| `errorDeCampo` | `vt-validacion.js`, con `import` | |
| `categoriaDeRating`, `getFiabilidadConfig` | `vt-categorias.js` | |

Lo que pinta el propio script (`.vt-toast`, `.vt-dialogo__*`, `.vt-visor__*`,
`.vt-combo__*`, `.vt-busqueda`, `.vt-cargando`, `.vt-marcador__*`, `.vt-fallo`, `.vt-foto`,
`.vt-equipo__titulo`) no se escribe a mano en una página.

## Marcado para copiar

Formulario con su rechazo y su botón:

```html
<form class="vt-card vt-card--accent" data-vt-validar>
  <div class="vt-campos">
    <div class="vt-field">
      <label for="nombre">Nombre</label>
      <input class="vt-input" id="nombre" required>
    </div>
    <fieldset class="vt-field">
      <legend>Nivel</legend>
      <div class="vt-casillas">
        <label class="vt-casilla"><input type="radio" name="nivel" value="avanzado"> Avanzado</label>
      </div>
    </fieldset>
    <p class="vt-nota-aviso vt-nota-aviso--error" id="error" role="alert"></p>
  </div>
  <div class="vt-acciones"><button class="vt-btn" type="submit">Guardar</button></div>
</form>
```

Elegir una opción que se guarda:

```html
<div class="vt-segmentos" role="group" aria-label="Tipo de mensaje">
  <button class="vt-segmentos__opcion" type="button" aria-pressed="true">Sugerencia</button>
  <button class="vt-segmentos__opcion" type="button" aria-pressed="false">Queja</button>
</div>
```

Cargar una lista con sus tres finales posibles:

```js
async function cargar() {
  try {
    const { mensajes } = await vtApi.pedir('/api/buzon?action=lista', undefined, 'No se pudieron cargar los mensajes.');
    caja.replaceChildren(...(mensajes.length ? mensajes.map(fila) : [vtDom.nodo('p', 'vt-vacio', 'Todavía no hay mensajes.')]));
  } catch (error) {
    vtCargando.fallo(caja, error, cargar);
  }
}
vtCargando.arranque(cargar, 'Cargando mensajes');
```

Borrar:

```js
if (!await vtDialogo.confirmar({ titulo: 'Borrar aviso', texto: 'No se puede deshacer.', aceptar: 'Borrar', peligro: true })) return;
```

## Añadir o cambiar una pieza

1. Confirmar que no sirve ninguna de las de arriba, ni con una variante.
2. Crearla en `theme.css` con prefijo `vt-` y sólo con `var(--vt-*)`. Sus
   estados: reposo, `:hover` dentro de `@media (hover:hover)`, `:active`,
   `:focus-visible` y desactivado. El aro dorado del foco ya lo pone
   `theme.css` a todo: sólo se escribe si necesita otro sitio.
3. Buscar quién la usa antes de cambiarla: `rg -l "vt-lo-que-sea" front/`.
4. Medir a 320, 375 y en escritorio.
5. Su fila aquí, con para qué sirve **y para qué no**, en el mismo commit. Lo
   exige `node tools/catalogo.mjs`, dentro de `npm run check`: mira que la pieza
   esté nombrada, no que la explicación sea buena.

## Pendiente de unificar

Nada apuntado a 2026-12-28. Al encontrar una pieza pintada en su página, se
apunta aquí antes de migrarla, y se quita en el commit que la migra.

Relacionado: [[reglas_de_trabajo]], [[catalogo_historial]],
[[sistema_visual_viper_strike]].
