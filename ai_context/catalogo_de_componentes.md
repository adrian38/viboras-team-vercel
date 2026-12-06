# Catálogo de componentes: qué usar para cada cosa

Fecha: 2026-11-30. **Leer antes de cualquier cambio que se vea**: un control,
pero también un mensaje de error, un aviso, un estado de carga o un texto que
pinta el JavaScript. Es regla siempre, no sólo al maquetar (Adrián,
2026-11-30), y la entrega dice qué filas se usaron.

## La regla

La app tiene que verse igual en todas las pantallas: **la misma pregunta, el
mismo control**. Adrián lo pidió así el 2026-11-30, después de que las tres
pestañas de `/statistics` salieran distintas de las de `/ranking`, que a su
vez eran distintas de las de `/cuenta`. Había seis aspectos para «elige una
de estas opciones».

1. Antes de escribir CSS para un control, buscarlo en la tabla de abajo.
2. Si está, se usa su clase de `front/comun/theme.css`. En la página solo
   queda su sitio (márgenes), nunca su aspecto.
3. Si no está, **no se inventa en la página**: se añade a `theme.css`, con su
   comentario, y a esta tabla. Que un control lo use hoy una sola pantalla no
   es motivo para que viva en ella.
4. Al encontrar un control de página que duplica uno del catálogo, se migra
   o se apunta en «Pendiente de unificar».

La app pone su propia presentación a los controles que dibuja. Se conserva
el HTML semántico y reutilizamos los componentes comunes para desplegables,
calendarios, adjuntos y diálogos. Las ventanas que gestionan archivos,
cámara y permisos pertenecen al sistema.

Las clases de página que se quedan junto a las de `theme.css`
(`class="vt-segmentos__opcion cat-tab"`) son **ganchos del JavaScript**, no
estilo: `cat-tab`, `view-btn`, `lado__op`, `tipo`, `pestana` ya no tienen
reglas. Los `#filtros` de las tres pantallas, igual: el `id` es del
JavaScript, el aspecto es de `.vt-filtros`. No volver a darles aspecto.

## Tabla

En `/day`, las franjas usan `.vt-casilla` y la disponibilidad usa
`.vt-nota-aviso` para el aviso de pistas y `.vt-nota-aviso--error` para
los errores. En `/history`, el editor usa `.vt-panel`, `.vt-campos`,
`.vt-field` con `legend`, el calendario y `vtCombo`. Comparte el montaje
del buscador con `/submit-result` mediante `vtResultados.montarJugador`.
El alta de Administración usa el mismo formulario de Historial. En
`/statistics`, `/history` y `/tournaments`, un fallo al cargar se
muestra con `.vt-estado` y la lista vacía con `.vt-vacio`.

| Para… | Clase o pieza | Dónde se ve |
| --- | --- | --- |
| Acción principal | `.vt-btn` (dorado) | todas; desde el 2026-11-30 no queda ningún botón pintado en su página (eran `.btn`, `.back-btn`, `.small-btn`, `.update-btn`, `.info-btn`, `.nav-btn`… en nueve pantallas) |
| Acción secundaria | `.vt-btn--ghost` | todas; los métodos de generar parejas del Apocalipsis usan también `.vt-btn--sm` y la fila compartida `.vt-row` |
| Acción discreta, enlace con forma de botón | `.vt-btn--quiet` | portada, partido, pozo, páginas de info |
| Borrar, quitar | `.vt-btn--danger` | tablón, gráficas |
| Mandar al grupo de WhatsApp | `.vt-btn--whatsapp`; el botón dice lo que hace y lo comparte en el mismo gesto («Guardar y compartir», «Apuntar y compartir», «Guardar cambios y compartir»), con la etiqueta de `vtCompartirPartido.etiqueta()` (en escritorio, «copiar»). Compartir solo, sin nada que guardar, dice «Compartir por WhatsApp» | partidos, partido, editar partido; en partidos abiertos, debajo de la acción de cada tarjeta y para cualquiera |
| **La misma acción sin compartir**, debajo de la principal («Apuntarme sin compartir», «Apuntar sin compartir») | `.vt-enlace-accion`: texto pequeño subrayado, sin caja. «Editar partido» no la tiene, a propósito: un cambio sin mandar deja en el grupo un mensaje desactualizado (Adrián y Silvia, 2026-11-30). También los enlaces de texto bajo un formulario («¿Has olvidado la contraseña?», «Volver a entrar»), que hasta el 2026-12-04 eran un `.enlace` dorado pintado en `/cuenta` | partido, partidos, cuenta |
| Tamaños | `.vt-btn--sm`, `.vt-btn--icon`, `.vt-btn--ancho` | El ojo de la contraseña y, desde el 2026-12-06, el lápiz de cada fila de la ficha de `/cuenta` usan `.vt-btn--quiet.vt-btn--icon` (el lápiz era un `<button>` sin caja pintado en la página). «Ver perfil» de `/comunidad` es `.vt-btn--sm` y «Enviar valoración» de `/valorar` `.vt-btn--ancho`: las dos se repintaban enteras en su página hasta el 2026-12-06 |
| Botón que se esconde | atributo `hidden` en el `.vt-btn` (`.vt-btn[hidden]` lo oculta; hasta el 2026-11-30 el `inline-flex` le ganaba y se seguía viendo) | tablón, rating |
| **Elegir una de 2 a 4 opciones fijas** | `.vt-segmentos` + `.vt-segmentos__opcion`; la elegida con `aria-selected` (pestañas) o `aria-pressed` (valor que se guarda). **Siempre sale con una elegida, y la elegida por defecto va la primera por la izquierda** (Adrián, 2026-11-30: en `/buzon` «Sugerencia» estaba elegida y a la derecha); si no, lo primero que se ve es un error (en `/buzon` se entraba sin tipo y «Enviar» fallaba; ahora sale «Sugerencia»). Excepción: `/valorar`, donde no elegir es no votar. Con `<input type=radio>` de verdad: el radio escondido y su `<label class="vt-segmentos__opcion">` detrás | `/statistics`, `/tournaments`, `/ranking`, `/cuenta` (Entrar/Crear cuenta y lado de pista), `/buzon`, `/partidos` (Por jugar/Jugados) y `/partidos-abiertos` (Con sitio/Completos), estas dos con su cuenta; con icono encima, `.vt-segmentos--apilado`: `/valorar`; con radios, la duración y el tipo (Ranking/Amistoso) de `/partido-nuevo` |
| **Filtrar una lista, con su cuenta** («Todos (12)», «Drive») | `.vt-filtros` + `.vt-filtro` con `aria-pressed`; cuántos salen depende de los datos, se reparten la fila y saltan de línea si no caben | `/comunidad`, `/tablon`. No para dos opciones fijas: «Por jugar / Jugados» y «Con sitio / Completos» eran `.vt-filtros` y pasaron a `.vt-segmentos` el 2026-12-03 (Adrián: no se parecían a las demás) |
| **Marcar o desmarcar cosas sueltas** | `<label class="vt-casilla">` con su `<input type=checkbox|radio>` dentro; casilla y radio dibujados con los colores de la app y borde exterior en oro al marcar. Las respuestas Sí/No de `/inscripcion` son casillas y no segmentos a propósito: no tienen respuesta por defecto, porque marcar una sería inventarse lo que contesta quien se apunta. Varias seguidas van en `.vt-casillas`: en fila, saltan de línea y centradas en alto si va algo más con ellas | `/statistics`, `/cuenta` (normativa), `/partido-nuevo` (niveles), `/inscripcion`, `/history` (stb), `/apocalipsis` (nivel y posición de un invitado, sin ninguno marcado por la misma razón) |
| **Un grupo de opciones con su título** («Nivel», «Posición») | `<fieldset class="vt-field">` con su `<legend>`, que lleva el aspecto de la etiqueta de un campo (12 px), y las casillas dentro de `.vt-casillas` (en fila, saltan de línea). No un `<span class="vt-label">`: mide 10 px y no agrupa las opciones para un lector de pantalla. Una casilla suelta dentro del grupo («Todos los niveles») sigue siendo casilla: la regla de la etiqueta salta `.vt-casilla` | `/apocalipsis` (invitado), `/partido-nuevo` (tipo, duración, niveles, jugadores) e `/inscripcion` (las cuatro preguntas de Sí/No y de partidos por semana), desde el 2026-12-03. Hasta entonces `/partido-nuevo` pintaba su `legend` en la página, pegado a sus opciones, e `/inscripcion` usaba `.vt-label` |
| **Los campos de un formulario, uno debajo de otro** | `.vt-campos`: columna con `--vt-md` entre campo y campo. Un `<p>` dentro lleva `.vt-mb-0`, o su margen se suma al hueco | `/apocalipsis` (invitado), `/cuenta`, `/inscripcion`, `/partido-nuevo`, `/tablon` y `/administracion` |
| **Campos cortos en rejilla** (nombre y día, puntos, pistas) | `.vt-rejilla`: dos o más por fila donde caben (170 px de mínimo) y uno debajo de otro a 375 px, para que un desplegable no corte su texto | `/pozo-nuevo` y `/apocalipsis-nuevo`, desde el 2026-12-04; cada una tenía su `.rejilla` (la del Apocalipsis, a 150 px, partía la de 375 en dos columnas y cortaba «Equilibradas p…») |
| **Cabecera de pantalla** | `<header class="vt-cabecera">` con `h1.vt-gold` (el nombre de la pantalla) y `.vt-label` opcional. Sin logo: sólo lo lleva la portada | todas menos `/portada`, `/cuenta` y `/comunidad` |
| **Volver atrás** | `.vt-volver` dentro de la cabecera, con flecha, `aria-label="Atrás"`, `data-volver` y `front/comun/vt-volver.js`. Tiene un área táctil de 44 × 44 px y comparte fila con el título. Solo se omite en las cinco pantallas enlazadas directamente desde la barra inferior | Todas las pantallas secundarias. Ver [[boton_atras_y_parametro_volver]] |
| **Título de una sección** | `.vt-sec-title`, con la barrita dorada como única marca (antes había punto, cuadrado y barrita) | pozo, crear pozo, enviar resultado, valorar, las categorías de rating |
| **Página de texto largo** | `.vt-doc` sobre la tarjeta: líneas de 72ch, `h2` con la marca, `h3` en oro suave | normativa, `/pozo-info`, `/ranking-info`, `/rating-info` |
| **El perfil de un jugador** (cabecera, cifras, medidores, estrellas) | `front/comun/vt-perfil.css`, enlazada detrás de `theme.css` | `/cuenta`, `/jugador` |
| **La lista de resultados** (filtros, sets, fecha larga y corta, escritorio y móvil) | `front/comun/vt-resultados.css`, enlazada detrás de `theme.css` | `/history`, `/tournaments` |
| **Un torneo por pistas**: el partido con su pista, sus dos parejas y su marcador (`.partido`, `.partido__pista`, `.partido__equipos`, `.resultado`, `.pendiente`), qué se juega en esa pista encima de las parejas (`.partido__cruce`: «Semifinal 1», «Puestos 5.º y 6.º»), el botón de apuntar o corregir su marcador (`.partido__accion` sobre `.vt-btn--ghost.vt-btn--sm`, con icono y texto: a la derecha en pantalla ancha y en su línea bajo los nombres por debajo de 620 px; hasta el 2026-12-04 era solo el icono, al lado, y una pareja ocupaba tres líneas a 320 px), la jornada plegable (`.ronda`, `.ronda--futura`) y el editor del marcador (`.marcador`, `.juegos`, `.empate`) | `front/comun/vt-torneo.css`, enlazada detrás de `theme.css`. Salió del `<style>` de `/pozo` el 2026-12-03, tal cual, al llegar el Apocalipsis. `.partido__cruce` nació después, con el Apocalipsis | `/pozo`, `/apocalipsis` |
| **Una lista en la que el orden manda y cada puesto se toca** (los jugadores de un pozo, los inscritos, parejas y grupos de un Apocalipsis) | `ol.vt-orden` con `li.vt-orden__fila` (y `--aparte` para separar un bloque) y `li.vt-orden__titulo` para las cabeceras («Pista 4»). Dentro: `.vt-orden__num` (el círculo), `.vt-orden__nombre` o un `.vt-select` en `.vt-orden__cuerpo` (`--pila` para dos uno encima de otro), `.vt-orden__nota`, `.vt-orden__lado` (el lado como botón que se toca, `--choca` en naranja), `.vt-orden__accion` en los `.vt-btn--sm`, y `.vt-orden__detalle` para lo que no cabe en la fila, en la línea de debajo. **No una tabla**: con un desplegable y acciones por fila, la de inscritos del Apocalipsis medía 683 px en 303 y la ✕ quedaba fuera de la vista. El lado del perfil junto a un nombre es `.vt-lado-perfil`, también en los botones de elegir jugador | `/pozo` (cambiar jugadores) y `/pozo-nuevo`, que eran la misma copia (`.puesto`, `.elegido`) hasta el 2026-12-04; los inscritos, reservas, parejas (`.vt-orden__linea`: el drive y el revés con su rótulo delante) y grupos de `/apocalipsis`, que eran tablas, desde el mismo día |
| Bloque de contenido | `.vt-card`, `.vt-card--accent` (filo dorado arriba), `.vt-card--glow` | todas; desde el 2026-11-30 también las tarjetas de la portada, `/players`, `/rating-test` y `/valorar`, que eran copias con otro nombre |
| **Caja dentro de una tarjeta** (filtros de arriba de una lista, el equipo de un marcador, el resultado de un cálculo) | `.vt-panel`; para una barra de filtros baja, la página le pone `padding:var(--vt-sm) var(--vt-md)` | historial, torneos, ranking, rating, enviar resultado (una tarjeta por partido, con sus propios equipos y marcador), jugadores, rating-test |
| **Estado con una acción al lado** | `.vt-panel.vt-panel--estado`. `.vt-panel--completo` marca el estado completado en dorado y `.vt-enlace-accion` pinta el enlace. | Inscripción en el alta de Cuenta |
| **Abrir un destino desde una fila** | `.vt-fila-enlace` en un enlace o botón con `__cuerpo`, `__titulo` y `__flecha`. `__icono` es opcional. Se puede pulsar toda la fila | Accesos de Administración, importaciones y fichas del directorio |
| **Caja hundida de datos o gráficas** | `.vt-well` | cuenta, jugador, la gráfica de `/players`, los jugadores por elegir de `/pozo-nuevo` (la página le pone su altura y un padding menor) |
| Etiqueta de categoría o estado | `.vt-badge` (con `.vt-badge__dot` si lleva punto). La categoría de nivel es siempre esta, en `/cuenta`, `/jugador`, `/comunidad` y `/valorar`; los niveles de fiabilidad de `/rating-info` son `.vt-badge` con el color de su nivel. La variante `.vt-badge--estado` toma su color de `--vt-badge-color` para los estados de Administración → Jugadores | tablón, buzón, cuenta, jugador, comunidad, valorar, ranking (periodo), rating-info |
| Dato corto al lado de un título | `.vt-chip`, `.vt-chip--gold`; con el resultado como color, `.vt-chip--verde`, `--rojo` y `--apagado` (ganado, perdido, empate; «Miembro activo») | cuenta, jugador, comunidad, pozo, los nombres de historial y torneos; el evento de un partido en `/valorar` (`--apagado`) y el tipo de partido en la lista de `/players` (partido `--apagado`, liga normal, torneo `--gold`), que eran píldoras propias hasta el 2026-12-06 |
| **Algo elegido que se quita tocándolo** (una persona en una lista de elegidos) | `<button class="vt-chip vt-chip--quitar">` con el nombre y el icono `close` detrás, dentro de `.vt-chips` (fila que salta de línea) | «Apuntar a alguien» en partido y partidos; los jugadores de «Editar partido» |
| **Puesto en una clasificación** | `.vt-puesto` y `.vt-puesto--1/2/3` (oro, plata, bronce) | ranking, torneos |
| Campo de formulario | `.vt-input`, `.vt-select`, `.vt-textarea`, con su `<label>` en `.vt-field` cuando lo lleva. **Letra de 16 px, nunca menos**: por debajo, el iPhone amplía la página al tocar el campo y la deja ampliada (2026-11-30); ninguna página le baja el `font-size`. Ocupan todo el ancho: un campo en línea con su rótulo pide `width:auto` en la página (`/rating`), y una variante como el marcador de `/submit-result` es `.vt-input` más su clase (`.score`) | todas desde el 2026-11-30 |
| **Introducir una cantidad** | `input.vt-input.vt-input--numero[type=number]` con `inputmode="numeric"` o `"decimal"`. Conserva `min`, `max`, `step` y el teclado numérico, con el aspecto del campo de la app. | Configuración y marcadores de Pozo y Apocalipsis |
| **Elegir una fecha o un mes** | `input.vt-input.vt-fecha-campo[type=date]` con `vt-controles.js`. Abre el calendario de la app, respeta `min`, `max` y `required`, y conserva la fecha ISO. En la gráfica de Jugadores, `vtControles.elegirMes({ valor, min, max })` lista los meses admitidos y se abre desde `.vt-btn--ghost`, entre las mismas flechas de calendario `.vt-fecha__flecha`. | Jugadores, crear y editar partido, crear Pozo y Apocalipsis, enviar resultado, rating, rating-test, historial y las importaciones |
| **Adjuntar un fichero** | `input.vt-fichero[type=file]` cuando se muestra el campo con el nombre del archivo. Para una acción que abre directamente la galería o la cámara, botón de la app y campo oculto. La ventana de archivos y los permisos los gestiona el sistema. | Tablón y los dos CSV de la portada; botón propio en Cuenta y Estadísticas |
| **Abrir y cerrar una sección** | `details.vt-plegable` con `summary`. El icono y el foco son de la app y la apertura por teclado se conserva. | Jornadas, resultados por pareja, cambiar jugadores del Pozo y leer una inscripción en Cuenta |
| **Desplegar una lista de selección única** | `select.vt-select` con `vt-controles.js`. Usa su etiqueta o `aria-label`, pinta la opción elegida en dorado y conserva el formulario original con sus eventos y la validación de `required`. Detecta listas que se rellenan después de cargar y controles añadidos por JavaScript. Después de asignar solo `.value` por código, llamar a `vtControles.actualizar(campo)`. Para un buscador que ya usa `vtCombo`, marcar `data-vt-busqueda` si lleva la clase `.vt-select`. | Torneos, filtros, formularios y administración |
| **Elegir una hora** | `<select class="vt-select">` con las horas en punto de 7:00 a 23:00 (las pistas se reservan así), y la guardada si no está en la lista. **Nunca `<input type="time">`**: en Android abre el reloj del sistema como un diálogo que la página no maqueta y al que se le salía el botón | `/partido-nuevo` y `/apocalipsis-nuevo` con el selector común (en Apocalipsis también «Sin hora») |
| Elegir un jugador de una lista larga | `vtCombo.montar(select)` (`vt-combo.js`); al pulsar un botón, leer con `select.vtCombo.valorFirme()`, no `select.value`: en iPhone el campo no pierde el foco y lo escrito no se ha elegido. El select va dentro de su propia caja: vtCombo le pone el campo al lado | subir resultado, partido, partidos; `/apocalipsis` («Añadir jugador» y, desde el 2026-12-04, el nombre de cada inscrito) |
| **Buscar en una lista** | `input.vt-input[type=search][data-vt-busqueda]` con `vt-busqueda.js`. Para campos creados por código, `vtBusqueda.montar(campo)` después de insertarlos en su contenedor. Pone lupa y botón para limpiar. `vtBusqueda.normalizar(texto)` permite buscar con o sin tildes | Comunidad, Pozo nuevo, Administración → Jugadores y cuentas y el diálogo del selector con más de 20 opciones |
| **Preguntar, avisar o pedir un dato** | `vtDialogo.confirmar({ titulo, texto, aceptar, peligro })`, `vtDialogo.avisar(texto)`, `vtDialogo.pedir({ titulo, tipo, valor, min, max })` y, para varias salidas de una misma cosa, `vtDialogo.elegir({ titulo, opciones })` (`front/comun/vt-dialogo.js`), que pintan `.vt-dialogo`. Nunca `alert()`, `confirm()` ni `prompt()`, que salen con la pinta del navegador. Con `peligro` el botón va en rojo y el foco arranca en «Cancelar» | las 11 pantallas que los usaban, desde el 2026-11-30 |
| **Respuesta de varias líneas o diálogo que cambia durante una acción** | `vtDialogo.pedir` acepta `multilinea` y `longitudMaxima`. `vtDialogo.montar` comparte el cuadro, el texto de estado, las acciones y el cierre. | Buzón (respuesta opcional al procesar) y activación de avisos push (casilla común `.vt-casilla`) |
| Ver una foto o gráfica a pantalla completa con zoom | `vtVisor.enlazar(img)` (`vt-visor.js`). Un trozo de página que no es una foto (el cartel) se abre con `vtVisor.abrir(nodo)`: el visor enseña una copia, ajustada al tamaño de la pantalla incluso al girarla (`.vt-visor__lienzo`, `.vt-visor__copia`), y el pellizco la agranda igual. «Ampliar cartel» usa `.vt-btn--ghost.vt-btn--sm` y se puede activar por teclado. Con acciones de edición, `.vt-visor__acciones` agrupa botones con icono y texto en una fila. La cabecera añade un botón de zoom a 2× y el pellizco sigue disponible hasta 4×. | Cuenta, tablón, gráficas; `/apocalipsis-cartel` desde el 2026-12-04 |
| Confirmar que algo se hizo | `vtToast('…')` (`pwa.js`) | |
| Compartir algo después de hablar con el servidor | `vtCompartirPartido.compartir()`: si Safari ya no deja abrir la hoja (`NotAllowedError`, el toque caducó durante las peticiones), pide un toque nuevo con `vtDialogo.confirmar` y comparte desde él. La pantalla tiene que cargar `vt-dialogo.js` | partido, partidos, partidos abiertos, editar partido |
| Esperar mientras carga | `vtCargando.arranque(fn, 'texto')` | ver [[pantalla_de_carga]] |
| Pedir algo al API | `vtApi.pedir(url, opciones, 'mensaje')` (`front/comun/vt-api.js`): devuelve el JSON o lanza un `Error`, también si falla la red, con su `message`, para pintarlo en la nota o el estado. Si la pantalla decide según el código HTTP o lee el cuerpo de un rechazo, `vtApi.respuesta(url, opciones)`, que devuelve `{ ok, status, cuerpo }`. Ni un `fetch` suelto ni otra copia de `pedir()` en la página | buzón, tablón, estadísticas, valorar, el cartel del Apocalipsis, Administración → Jugadores y `vt-foto.js` (`pedir`); pozo y apocalipsis (`respuesta`, desde el 2026-12-04; hasta entonces cada una tenía su copia) |
| Crear nodos desde el JavaScript | `vtDom.nodo(tag, clase, texto)` o, con atributos, eventos e hijos, `vtDom.el(tag, props, ...hijos)` (`front/comun/vt-dom.js`); en la página, `const el = vtDom.nodo` (o `.el`). Nunca `innerHTML` con datos ni otra copia de `el()` | buzón, comunidad, tablón, valorar y gráficas (`nodo`); pozo, crear pozo, apocalipsis, crear apocalipsis, el cartel y Administración → Jugadores (`el`). Hasta el 2026-12-04 cada una tenía su copia |
| **Ordenar por una columna** | Botón `.vt-btn.vt-btn--quiet.vt-table__orden` dentro de `th[scope=col]`, con `aria-sort` en la cabecera activa. Al ordenar, cambiar solo el cuerpo conserva el foco del botón. | Estadísticas |
| **Foto de un jugador** en su círculo de iniciales | `vtFoto.pintar(circulo, id, version)` (`vt-foto.js`), que pone la imagen sobre las iniciales. Con el nombre como cuarto argumento, la foto abre `vtVisor` al tocarla. **Foto propia**: `.vt-foto-editar` con su lápiz abre el visor con las acciones de cámara, galería y quitar. Si falta la imagen, esas acciones se abren en `vtDialogo`. Subirla: `vtFoto.preparar(fichero)` y `vtFoto.guardar(dataUrl)`. Ver [[fotos_de_jugador]] | Comunidad, Cuenta y ficha del jugador |
| Tabla de datos | `.vt-table` (y `.vt-table-wrap` si va en su caja con borde). Sus reglas van en `:where()`: son la base y la página ajusta sus columnas (`.rank-col{text-align:center}`) sin `!important`. En la página, solo columnas, anchos y su sitio; ver [[tabla_de_rating_en_movil]]. **En el móvil tiene que caber en su caja**: por debajo de 720 px las celdas van a `8px 6px` desde `theme.css` (cada pantalla lo hacía a su manera), por debajo de 360 px a `8px 4px`, y por debajo de 560 px la columna que no hace falta para entender la fila lleva `.vt-solo-ancho` y se esconde. La única que se desliza de lado es `/statistics`, a propósito: todas sus columnas son datos que se ordenan, y el nombre se queda fijo. Se mide a 320 px, no solo a 375: el 2026-12-04 los grupos del Apocalipsis cabían a 375 y se salían de la tarjeta a 320. Una rejilla que las ponga lado a lado pide su mínimo con `minmax(min(300px,100%),1fr)`, o no encoge por debajo de él | todas las tablas desde el 2026-11-30: pozo, ranking, rating, estadísticas, historial, torneos, ranking-info, rating-test; las clasificaciones de `/apocalipsis` esconden JF y JC en el móvil |
| Tarjeta de un partido | `vtPartido` (`vt-partido-tarjeta.js`). Un hueco «Sin guardar» (`.vt-plaza--propuesta`, con el rótulo en dos líneas si no cabe) se pinta con `propuestaEn` (yo al apuntarme) o con `propuestas: [{ puesto, nombre }]` (los elegidos en «Apuntar a alguien»). Las condiciones del partido (ranking o amistoso, y los niveles) van en su `.vt-partido__nota`, cada una en un `.vt-partido__condicion` con su icono; el del tipo sale de `vtPartido.iconoDeTipo` | partido, partidos, partidos abiertos, partido nuevo |
| **Partido completo y sin plaza mía** (esperar plaza, salir de la espera, compartirlo) | `vtPartido.botonEspera(partido)` («Avísame si queda plaza» o «Salir de la lista de espera», `.vt-btn--ghost`) y debajo `vtCompartirPartido.boton(id)` (`.vt-btn--whatsapp`), los dos en el mismo `.vt-partido__acciones`; si ya espero, encima `vtPartido.notaEspera()`, que es una `.vt-nota-aviso` con `vtPartido.ESPERA_NOTA`. Antes del 2026-12-03 cada pantalla lo pintaba a su manera (enlace, fila de texto, botón); Adrián lo quiso igual en las tres | partido, partidos, partidos abiertos |
| Nota de aviso o error dentro de una tarjeta | `.vt-nota-aviso` (dorada, para un «hecho» o lo que hay que saber) y `.vt-nota-aviso--error` (un rechazo que hay que leer antes de seguir). Se esconde con `hidden`, o sola si se queda sin texto | partido, partidos abiertos, cuenta (también el rechazo al cambiar un dato de la ficha, antes un texto rojo suelto), enviar resultado, pozo, crear pozo, inscripción (y su «Falta terminar el alta», que era una caja propia, desde el 2026-12-06), valorar (antes un toast que se iba solo, hasta el 2026-12-04) |
| **Error asociado a un campo o grupo** | `errorDeCampo(control, ancla)` (`front/comun/vt-validacion.js`) monta `.vt-nota-aviso--error` junto al control, enlaza el aviso mediante `aria-describedby` y marca `aria-invalid` mientras haya error. | Validación de Inscripción, selectores y calendarios comunes |
| **Texto de estado** («Cargando…», «Enviando…», «No se pudo cargar») | `.vt-estado`: gris, sin caja | todas las que cargan o envían algo; en `/valorar`, «Enviando…» bajo el botón en vez de un toast |
| **Lista vacía** («Todavía no hay avisos», «No hay resultados para los filtros») | `.vt-vacio`: centrado y con aire; en una tabla, en el `<td colspan>` | todas las listas y tablas, desde el 2026-11-30 |
| **Bandeja de avisos personales** | `.vt-avisos__lista` con `.vt-avisos__grupo`, su encabezado `.vt-avisos__titulo` y enlaces `.vt-avisos__item`. Sólo el grupo «Ahora» lleva `--ahora`. `.vt-avisos__estado` aloja el estado del dispositivo, junto a las acciones comunes `.vt-btn--sm.vt-btn--quiet` | `/tablon` |
| **Separación puntual en el marcado** | `.vt-mt-0/xs/sm/md/lg/xl`, `.vt-mb-0/xs/sm`, `.vt-raya` (separación con filo), `.vt-centro` y `.vt-solo-lector`. Si el dibujo pertenece a una pieza concreta, lleva una clase de esa página en vez de sumar utilidades | las 19 pantallas que tenían `style="…"` en el marcado; desde el 2026-11-30 no queda ninguno |
| **El cartel del Apocalipsis** (el cuadro pintado sobre el fondo de Navidad que dio Adrián) | Sus piezas (`.cartel__caja`, `__hueco`, `__medalla`, `__clasificacion`…) viven en el `<style>` de `/apocalipsis-cartel`, **a propósito**: no es un control sino una imagen compuesta, medida en `cqw` para que escale entera, y no la usa ninguna otra pantalla. Los colores son `--vt-*`. Si otra pantalla quisiera una caja de cruce o una medalla, se sacan a `theme.css` entonces. Se entra con «Ver cartel» en el título de la tarjeta «Cuadro» de `/apocalipsis`: `.vt-btn--quiet.vt-btn--sm` con su icono, que se lleva el `?volver=`. Se abre en el visor al tocarlo o activar «Ampliar cartel» | `/apocalipsis-cartel`, desde el 2026-12-04 |

Colores, tipografía y radios: siempre los `--vt-*` del `:root` de
`theme.css` ([[sistema_visual_viper_strike]]); lo vigila `tools/palette.mjs`.
Iconos: solo los de la lista de glifos (`tools/iconos.mjs`).

## Pendiente de unificar

El inventario del 2026-11-30 leyó el `<style>` de las 27 pantallas regla a
regla (unas 920 reglas propias) y lo agrupó en trece filas: botones, cabecera y
«Atrás», avisos del navegador, tablas, campos, mensajes, tarjetas, etiquetas,
casillas, títulos de sección, CSS copiado entre dos pantallas y estilos escritos
desde el JavaScript; la última eran los 98 atributos `style="…"` del marcado.
Las trece se migraron ese día, cada una en su commit (la mayoría con
`interfaz:` en el mensaje).

Lo que **sí queda escrito desde el JavaScript, a propósito**, es lo que sale de
un dato: el ancho y el color calculado de las barras de porcentaje
(`/statistics`, `/cuenta`), el color de estado del panel de jugadores
(`--vt-badge-color`), el zoom del visor y el texto escondido con el que se copia un
partido. Los estilos estáticos que todavía generaban `rating`, `players`,
`partido` y las dos listas de partidos pasaron a clases el 2026-11-30. Y **el
atributo `hidden` esconde
siempre**: `theme.css` lleva `[hidden]{display:none !important}`, así que para
mostrar y esconder se usa `hidden`, nunca `style.display`.

Estadísticas usa `.vt-casillas--compactas` en la fila de tipos. La variante
compacta el grupo por debajo de 720 px y también está disponible para otras
pantallas.

**Peticiones con `fetch` suelto** (revisión del 2026-12-06). La fila «Pedir
algo al API» pide `vtApi`, y todavía no lo usan `/apocalipsis-nuevo`,
`/comunidad`, `/cuenta` (`cuenta.js`, `cuenta-correo.js`, `cuenta-rating.js` y
la carga de `cuenta-perfil.js`), `/history`, `/jugador`, `/players`,
`/pozo-nuevo` y la exportación de `/rating`. Migrarlas cambia qué pasa cuando
falla la red (hoy varias se quedan sin decir nada), así que va en su propio
commit y probando cada pantalla. El lápiz de la ficha de `/cuenta` ya pasó: con
el `fetch` suelto, un fallo de red dejaba «Guardar» desactivado para siempre.
Las de `front/comun/` (`auth-client.js`, `avisos-push.js`, `vt-partido-tarjeta.js`
…) son la base sobre la que montan las demás y se quedan.

Al encontrar una pieza nueva pintada en su página, se apunta aquí antes de
migrarla.

Para migrar una fila: crear la pieza en `theme.css` si falta, cambiar las
pantallas, dejar en ellas solo márgenes, medir en el navegador cada una y
quitar la fila de aquí en el mismo commit.

Relacionado: [[sistema_visual_viper_strike]], [[tablon_de_avisos]],
[[graficas_de_estadisticas]].
