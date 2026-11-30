# Catálogo de componentes: qué usar para cada cosa

Fecha: 2026-11-30. **Leer antes de maquetar cualquier control.**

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

Las clases de página que se quedan junto a las de `theme.css`
(`class="vt-segmentos__opcion cat-tab"`) son **ganchos del JavaScript**, no
estilo: `cat-tab`, `view-btn`, `lado__op`, `tipo`, `pestana` ya no tienen
reglas. Los `#filtros` de las tres pantallas, igual: el `id` es del
JavaScript, el aspecto es de `.vt-filtros`. No volver a darles aspecto.

## Tabla

| Para… | Clase o pieza | Dónde se ve |
| --- | --- | --- |
| Acción principal | `.vt-btn` (dorado) | todas; desde el 2026-11-30 no queda ningún botón pintado en su página (eran `.btn`, `.back-btn`, `.small-btn`, `.update-btn`, `.info-btn`, `.nav-btn`… en nueve pantallas) |
| Acción secundaria | `.vt-btn--ghost` | todas |
| Acción discreta, enlace con forma de botón | `.vt-btn--quiet` | portada, partido, pozo, páginas de info |
| Borrar, quitar | `.vt-btn--danger` | tablón, gráficas |
| Mandar al grupo de WhatsApp | `.vt-btn--whatsapp` | partidos, partido |
| Tamaños | `.vt-btn--sm`, `.vt-btn--icon`, `.vt-btn--ancho` | |
| Botón que se esconde | atributo `hidden` en el `.vt-btn` (`.vt-btn[hidden]` lo oculta; hasta el 2026-11-30 el `inline-flex` le ganaba y se seguía viendo) | tablón, rating |
| **Elegir una de 2 a 4 opciones fijas** | `.vt-segmentos` + `.vt-segmentos__opcion`; la elegida con `aria-selected` (pestañas) o `aria-pressed` (valor que se guarda). **Siempre sale con una elegida, y la elegida por defecto va la primera por la izquierda** (Adrián, 2026-11-30: en `/buzon` «Sugerencia» estaba elegida y a la derecha); si no, lo primero que se ve es un error (en `/buzon` se entraba sin tipo y «Enviar» fallaba; ahora sale «Sugerencia»). Excepción: `/valorar`, donde no elegir es no votar | `/statistics`, `/tournaments`, `/ranking`, `/cuenta` (Entrar/Crear cuenta y lado de pista), `/buzon`; con icono encima, `.vt-segmentos--apilado`: `/valorar` |
| **Filtrar una lista, con su cuenta** («Todos (12)», «Drive») | `.vt-filtros` + `.vt-filtro` con `aria-pressed`; cuántos salen depende de los datos, se reparten la fila y saltan de línea si no caben | `/partidos`, `/comunidad`, `/tablon` |
| Volver atrás | `.vt-cabecera` + `.vt-volver` | ver [[boton_atras_y_parametro_volver]] |
| Bloque de contenido | `.vt-card`, `.vt-card--accent` (filo dorado arriba) | todas |
| Etiqueta de categoría o estado | `.vt-badge` | tablón, buzón, cuenta, jugador |
| Dato corto al lado de un título | `.vt-chip`, `.vt-chip--gold` | cuenta, jugador, comunidad, pozo |
| Campo de formulario | `.vt-field` con `.vt-input`, `.vt-select`, `.vt-textarea` | |
| Elegir un jugador de una lista larga | `vtCombo.montar(select)` (`vt-combo.js`) | subir resultado, partido, partidos |
| Pregunta de sí/no antes de algo serio | `<dialog class="vt-dialogo">` | portada (borrar torneo) |
| Ver una foto o gráfica a pantalla completa con zoom | `vtVisor.enlazar(img)` (`vt-visor.js`) | tablón, gráficas |
| Confirmar que algo se hizo | `vtToast('…')` (`pwa.js`) | |
| Esperar mientras carga | `vtCargando.arranque(fn, 'texto')` | ver [[pantalla_de_carga]] |
| Tabla de datos | `.vt-table-wrap` + `.vt-table` | ver [[tabla_de_rating_en_movil]] |
| Tarjeta de un partido | `vtPartido` (`vt-partido-tarjeta.js`) | partido, partidos, partidos abiertos, partido nuevo |
| Nota de aviso o error dentro de una tarjeta | `.vt-nota-aviso`, `.vt-nota-aviso--error` | partido, partidos abiertos |

Colores, tipografía y radios: siempre los `--vt-*` del `:root` de
`theme.css` ([[sistema_visual_viper_strike]]); lo vigila `tools/palette.mjs`.
Iconos: solo los de la lista de glifos (`tools/iconos.mjs`).

## Pendiente de unificar

Inventario del 2026-11-30: el `<style>` de las 27 pantallas leído regla a
regla (unas 920 reglas propias) y agrupado por lo que hace. Está ordenado de
más a menos visible. Cada fila dice qué pantallas lo pintan a su manera y
contra qué pieza común se cambia; donde no hay pieza común, hay que crearla
antes.

| # | Qué | Dónde se pinta aparte | Pieza común |
| --- | --- | --- | --- |
| 2 | **Volver atrás y cabecera de pantalla** (analizado el 2026-11-30, sin hacer). Regla, sacada de `c6b4475` y de [[barra_de_navegacion]]: (a) una pantalla con pestaña en la barra —Inicio, Avisos, Partidos, Comunidad, Perfil— no lleva logo ni «Atrás»; (b) un «Atrás» cuyo destino es una de esas cinco pestañas sobra, porque la barra ya lo hace (`/cuenta?alta` no es la pestaña: es otro destino); (c) el logo solo en la portada, porque en cabeceras pequeñas se veía diminuto y no dice dónde estás. Modelo: `.vt-cabecera` = «Atrás» arriba a la izquierda si procede + `h1` dorado con el nombre de la pantalla + `.vt-label` opcional. Plan: un `front/comun/vt-volver.js` común (`?volver=` válido o `data-volver`; se esconde si el destino es una pestaña) que sustituye a `goBack`/`volverAtras`/`volver()` de day, rating, group-normativa, players, partido, partido-nuevo, jugador y valorar; quitar «Atrás» de statistics, ranking, history, tournaments, submit-result, partidos-abiertos y el «Volver al inicio» de tablón; el `atrasBtn` de pozo usa `history.back()` y hay que decidir si pasa a la regla | todas menos `/portada`, `/cuenta` y `/comunidad`, que ya cumplen (a) | `.vt-cabecera` + `.vt-volver`, a rehacer como se describe |
| 3 | **Avisos del navegador**: `alert()` y `confirm()` salen con la pinta del navegador, no de la app. Unos 35 `alert` y 9 `confirm` | `/portada` (16), `/history` (10), `/players`, `/partidos`, `/pozo`, `/tablon`, `/buzon`, `/statistics`, `/day`, `/rating`, `/tournaments` | `vt-dialogo` para preguntar y `vtToast` para avisar; falta una función común que monte el diálogo, como hace `portada.js` para borrar un torneo |
| 4 | **Tablas propias**: cada una con su `th`/`td` (cabecera de 10 u 11 px, relleno de 8 a 12 px, espaciado .06 u .08) | `/history`, `/ranking`, `/ranking-info`, `/rating`, `/rating-test`, `/statistics`, `/tournaments` | `.vt-table-wrap` + `.vt-table`, que hoy solo usan las tres del pozo. Ojo con `/rating` y `/statistics`: [[tabla_de_rating_en_movil]] |
| 5 | **Desplegables y campos propios**: `.select`, `select` a pelo, `.register-input`, `.input`, `.score`, `textarea`, cada uno con su flecha, fondo y foco | `/history`, `/tournaments`, `/players`, `/rating`, `/submit-result`, `/portada` (panel de admin), `/rating-test` | `.vt-select`, `.vt-input`, `.vt-textarea` dentro de `.vt-field` |
| 6 | **Mensajes**: el texto gris de estado (`.estado` en 5 pantallas, `.graficas__estado`), la lista vacía (`.vacio`, `.empty-state`) y la caja de error (`.aviso` copiada igual en `/cuenta` y `/submit-result`, `#aviso` en los dos del pozo, `.error` en `/inscripcion`) | `/buzon`, `/comunidad`, `/jugador`, `/tablon`, `/valorar`, `/statistics`, `/partidos`, `/partidos-abiertos`, `/rating-test`, `/cuenta`, `/submit-result`, `/pozo`, `/pozo-nuevo`, `/inscripcion` | error: `.vt-nota-aviso--error`. Estado y vacío: no hay pieza; crear `.vt-estado` y `.vt-vacio` |
| 7 | **Tarjetas propias**: `.card`, `.block`, `.team-card`, `.filter-box`, la caja de `.controls`, y `.resumen`/`.pregunta` de `/valorar` con radio de 20 px y sombra a mano | `/players`, `/portada`, `/rating-test`, `/submit-result`, `/history`, `/tournaments`, `/ranking`, `/rating`, `/valorar` | `.vt-card`, `.vt-well` o `.vt-panel` |
| 8 | **Etiquetas pequeñas**: `.tag`, `.badge`, `.voto__nivel`, `.periodo`, `.chip-verde`, `.pos-badge` | `/history`, `/tournaments`, `/rating-info`, `/valorar`, `/ranking`, `/cuenta` | `.vt-badge` o `.vt-chip`; la de categoría de nivel sale en tres sitios con tres aspectos |
| 9 | **Elegir con casillas o radios**: `.duracion` de `/partido-nuevo` es elegir una de pocas (va a `.vt-segmentos`); `.event-checkbox` de `/statistics`, `.opciones label` de `/inscripcion`, `.nivel` de `/partido-nuevo` y `.admin-format-option` de `/history` son casillas, cada una con su caja | `/partido-nuevo`, `/statistics`, `/inscripcion`, `/history` | `.vt-segmentos` para la primera; para las casillas no hay pieza, crear `.vt-casilla` |
| 10 | **Títulos de sección con marca**: `.doc h2` con su barrita dorada está copiado igual en las 4 páginas de información; las marcas de otras secciones son un punto (`/submit-result`, `/rating`) o un cuadrado (`/valorar`) | `/group-normativa`, `/pozo-info`, `/ranking-info`, `/rating-info`, `/submit-result`, `/rating`, `/valorar` | no hay pieza: crear `.vt-doc` y una sola marca de sección |
| 11 | **CSS copiado entre dos pantallas**: no diverge todavía, pero cambiar una deja la otra atrás. `/cuenta` y `/jugador` comparten unas 20 clases del perfil (`.identidad`, `.inicial`, `.medidor`, `.estrellas`…); `/history` y `/tournaments`, otras tantas (`.set-list`, `.date-day`, `.tag`…) | esas cuatro | una hoja común para cada pareja, en `front/comun/` |
| 12 | **Estilos escritos desde el JavaScript** (`.style.x =`, `style="…"` en plantillas): `/portada` hace 64 asignaciones; `/statistics` monta el panel de la tabla en línea y por eso su hoja lleva `!important` | `/portada`, `/statistics`, `/tournaments`, `/history` | clases en la hoja; es lo que más esconde una pieza de este catálogo |

Para migrar una fila: crear la pieza en `theme.css` si falta, cambiar las
pantallas, dejar en ellas solo márgenes, medir en el navegador cada una y
quitar la fila de aquí en el mismo commit.

Relacionado: [[sistema_visual_viper_strike]], [[tablon_de_avisos]],
[[graficas_de_estadisticas]].
