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
| Acción principal | `.vt-btn` (dorado) | todas |
| Acción secundaria | `.vt-btn--ghost` | todas |
| Acción discreta, enlace con forma de botón | `.vt-btn--quiet` | portada, partido, pozo, páginas de info |
| Borrar, quitar | `.vt-btn--danger` | tablón, gráficas |
| Mandar al grupo de WhatsApp | `.vt-btn--whatsapp` | partidos, partido |
| Tamaños | `.vt-btn--sm`, `.vt-btn--icon`, `.vt-btn--ancho` | |
| **Elegir una de 2 a 4 opciones fijas** | `.vt-segmentos` + `.vt-segmentos__opcion`; la elegida con `aria-selected` (pestañas) o `aria-pressed` (valor que se guarda). **Siempre sale con una elegida**; si no, lo primero que se ve es un error (en `/buzon` se entraba sin tipo y «Enviar» fallaba; ahora sale «Sugerencia»). Excepción: `/valorar`, donde no elegir es no votar | `/statistics`, `/tournaments`, `/ranking`, `/cuenta` (Entrar/Crear cuenta y lado de pista), `/buzon`; con icono encima, `.vt-segmentos--apilado`: `/valorar` |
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

Lo que hoy sigue pintándose en su página y es la misma pieza en varias:

Nada por ahora.

Relacionado: [[sistema_visual_viper_strike]], [[tablon_de_avisos]],
[[graficas_de_estadisticas]].
