# La transición entre pantallas

Cambiar de pantalla no es un corte: el navegador se queda enseñando la que se
va hasta que la siguiente está pintada, y entonces funde una con otra. Son
tres reglas en `front/comun/theme.css` y **ningún JavaScript**:

```css
@view-transition{navigation:auto}
.vt-nav{view-transition-name:vt-barra}
@media(prefers-reduced-motion:reduce){ @view-transition{navigation:none} }
```

La barra de pestañas tiene nombre propio para que no entre en el fundido:
[[barra_de_navegacion]].

## El cargado se comía el resto del cromo

Lo vio Adrián el 2026-12-07: al pasar de `/pozo` a `/apocalipsis` con la
barra «Pozo / Apocalipsis» de arriba, «el cargado me elimina la transición en
la barra». Las dos pantallas llevan `vt-cargando.js` ([[pantalla_de_carga]]),
y la que entra nace con `vt-cargando-pagina`: todo hijo del `<body>` menos la
barra de abajo pasa a `visibility:hidden`. La instantánea de la pantalla nueva
ya no tenía barra, así que el fundido iba de la barra a la nada y la barra
reaparecía al acabar la carga.

**No era sólo esa barra.** Lo mismo le pasaba a «Atrás» en todas las
secundarias que cargan: está en el mismo sitio en la de salida y en la de
llegada, y desaparecía y volvía en cada salto.

El arreglo, en `theme.css`, junto al `vt-barra`:

- `.vt-volver` y los segmentos que cambian de pantalla
  (`.vt-segmentos--pantallas`, hoy sólo Pozo / Apocalipsis) siguen visibles
  con `vt-cargando-pagina`, **pero debajo del velo**. Mientras dura el fundido
  se ven igual, porque las fotos con nombre propio se pintan por encima de
  todo; al acabar, el cargado queda encima como en el resto de la pantalla.
- Tienen nombre propio de transición (`vt-volver`, `vt-segmentos-pantallas`),
  y la opción elegida el suyo (`vt-segmentos-elegida`): el oro se desliza de
  «Pozo» a «Apocalipsis» en vez de fundirse.

**El título no entra, a propósito**: en `/day`, `/partido-nuevo`,
`/apocalipsis-nuevo` y Administración lo rellena el JavaScript, y enseñarlo
antes de la carga sería pintar un título que luego cambia.

**Primero la transición y luego el cargado encima.** La primera versión del
mismo día los subía también por encima del velo (`z-index` con
`body:has(> .vt-cargando)`) y Adrián lo descartó al verlo: se quedaban
flotando sobre el cargado. Hacer visible es lo que hace falta para la foto;
subir, no.

Una barra de segmentos que cambie de pantalla en otra sección lleva
`.vt-segmentos--pantallas` y hereda todo esto. Sólo puede haber una por
pantalla: un nombre de transición repetido hace que el navegador descarte la
transición entera sin avisar.

Medido el 2026-12-07 en local, en `/apocalipsis`, con la clase
`vt-cargando-pagina` y el velo puestos a mano: la barra, la opción elegida y
«Atrás» calculan `visible` (entran en la foto) y `elementFromPoint` en su
centro devuelve el velo (el cargado va encima); el `h1` calcula `hidden`. En la
página hay seis nombres de transición y ninguno repetido. **No se vio el
fundido moverse**: el panel del navegador estaba oculto, y entonces no hay
transición (ver abajo). Falta mirarlo en el móvil.

## Hubo un fundido a mano, y duró un día

Hasta el 2026-11-02 esto lo hacía `front/comun/vt-transicion.js`, 120 líneas
con un velo, un interceptor de clics, tres redes de seguridad y un `pageshow`.
Se escribió así porque **Firefox no entiende `@view-transition`**, y se había
pedido que funcionara en todos los navegadores.

Lo tiró Adrián el mismo día, al verlo: el velo iba **al color del fondo**, así
que entre las dos pantallas quedaba un rato de fondo liso tan largo como
tardara en cargar la siguiente —con `/rating` o `/players`, varios cientos de
milisegundos—, y eso no lo arregla ninguna curva de animación. Además cobraba
160 ms de retardo a cada clic antes siquiera de empezar a cargar.

El precio de la decisión, que conviene no olvidar: **en Firefox no hay
fundido**. No se rompe nada, la navegación se queda como estaba. Chrome y Edge
lo tienen desde la 126 y Safari desde la 18.2; Firefox lo lleva en Interop
2026, sin fecha. El día que lo soporte, aquí no hay que tocar nada.

## Lo que se gana, además de la suavidad

**Funde toda la navegación, no sólo los enlaces.** El script sólo podía
interceptar clics en `<a>`, y la mayoría de los botones de estas páginas
saltan con `onclick="window.location=..."`, que se le escapaban. El navegador
no distingue: funde igual un enlace, un `location.href` y el botón atrás.

Comprobado el 2026-11-02 en local, guardando `!!e.viewTransition` del evento
`pageswap` en `sessionStorage` y leyéndolo ya en la pantalla siguiente:

| Cómo se navega | ¿Hubo transición? |
| --- | --- |
| Enlace de la barra de pestañas (`/comunidad` → `/rating`) | sí |
| Botón de la portada con `window.location` (Estadísticas) | sí |

## El panel oculto no pinta, y entonces no hay transición

La primera medición dio `hubo: false` en todo. No era el CSS: **con el panel
del navegador oculto el navegador no pinta**, `document.timeline.currentTime`
se queda clavado en 0 y una transición que nadie va a ver se salta entera.
`document.visibilityState` decía `visible` igualmente, así que ese dato no
sirve para descartarlo.

Con el panel a la vista, el reloj avanza y las transiciones ocurren. Es la
misma trampa que ya está apuntada en [[sistema_visual_viper_strike]] para
medir el splash: antes de medir nada que se mueva, enseñar el panel.

## Cómo se ve, y cómo se mira

Para poder verla se alarga a propósito y se quita después:

```css
/* TEMPORAL */
::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation-duration:2.5s !important}
```

Tiene que ir en `theme.css`, no inyectada desde la consola: los
pseudoelementos de la transición viven en el documento que **entra**, y ahí no
se puede inyectar nada antes de que cargue.

Con eso medido el 2026-11-02: a mitad de camino la URL ya es la nueva mientras
la pantalla todavía enseña la vieja —que es justo lo que se quería, el
navegador aguanta la de salida—, el contenido es una mezcla de las dos, y la
barra de pestañas se ve entera y nítida con la pestaña nueva ya encendida.

## Lo que no se comprobó

- **Nada en Firefox**: aquí no hay. Lo que se espera es que no pase nada.
- **Nada en un móvil de verdad**, ni con la app instalada, ni sobre la
  latencia de Vercel. En `localhost` la pantalla siguiente está lista casi al
  instante; con red real, el rato que el navegador aguanta la pantalla vieja
  es más largo, y ése es precisamente el caso que esto viene a mejorar.
- **Que `@view-transition{navigation:none}` dentro de `@media` apague de
  verdad el fundido con «reducir movimiento»**. Lo medido es que la regla se
  analiza: aparece como `CSSViewTransitionRule` dentro de la `CSSMediaRule`.
  No se pudo simular la preferencia en este navegador.

## El efecto secundario: la pulsación del botón no se veía

Lo dijo Adrián el 2026-11-13: «cuando das clic a un botón no parece que estés
dando clic». La causa no era sólo que el estado pulsado fuera flojo —un
`scale(0.97)` sin cambio de color—, sino **cuándo se pintaba**.

`.vt-btn` anima `transform` con `.1s ease`, y esa transición vale también para
la **ida**. Un toque de móvil dura unos 80 ms, así que el dedo se levantaba
antes de que el botón terminara de encogerse. Y como la mayoría de estos
botones saltan de pantalla con `onclick="window.location=..."`, lo que venía
después era justo lo que describe este documento: el navegador congela la
pantalla de salida y la funde con la que entra. La instantánea se tomaba con el
botón a medio camino, y encima quedaba congelada ahí todo el fundido. Pulsar y
cambiar de pantalla se volvían el mismo instante, sin nada en medio.

El arreglo es `transition-duration:0s` dentro del `:active`: la ida deja de
animarse y el estado pulsado se pinta en el primer fotograma; la vuelta sigue
siendo la transición suave de `.vt-btn`, porque al soltar ya no aplica la
regla. Medido el 2026-11-13 sobre el botón «Volver» de `/cuenta` en el entorno
local, leyendo el estilo calculado dentro de los propios manejadores: en
`mousedown`, en el `requestAnimationFrame` siguiente y en `click`, las tres
veces `matrix(0.9, 0, 0, 0.9, 0, 0)` con su fondo y su sombra interior puestos
—o sea, el botón está hundido del todo desde el primer instante y sigue
estándolo cuando se dispara la navegación.

Lo que **no** se comprobó: cómo se siente en un móvil de verdad, y si la
instantánea del fundido llega a recoger el botón hundido o ya en su camino de
vuelta (al soltar, el `:active` se cae y empiezan esos `.1s`). Si hiciera falta
que aguantara hundido durante el fundido, habría que sostenerlo con una clase
desde JavaScript, y eso ya no es sólo CSS.
