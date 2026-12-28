# El botón «Atrás» y el parámetro `?volver=`

## Dónde se muestra

Solo prescinden de «Atrás» las pantallas enlazadas directamente desde la barra
inferior: Inicio (`/`), Avisos (`/tablon`), Partidos (`/partidos`), Comunidad
(`/comunidad`) y Perfil (`/cuenta`). Una pantalla secundaria lleva «Atrás»
aunque la barra marque su sección o el destino del botón sea una pestaña.
La regla anterior ocultaba el botón según el destino y dejaba pantallas como
Jugadores sin regreso al entrar desde Inicio.

**La única excepción es `/amistoso`** (Adrián, 2026-12-10): la ve sólo un
invitado sin sesión, para quien «Atrás» sin historial lleva a entrar. No
lleva «Atrás» ni barra; está en `SUELTAS` de la guarda. Detalle en
[[barra_de_navegacion]].

La cabecera lleva `.vt-volver` con `aria-label="Atrás"`, `data-volver` y la
flecha de la app. El área táctil mide 44 × 44 px y comparte fila con el título. La flecha va siempre arriba (16 px del borde en el móvil) y el título se centra en esa fila de 44 px; el subtítulo, si lo hay, va debajo y no la mueve (2026-12-07).
Cada página carga `front/comun/vt-volver.js`. La guarda
`node tools/barra-navegacion.mjs` comprueba la presencia del control.

## Destino

1. La ruta local del parámetro `?volver=`, si quien enlazó la indicó.
2. El `data-volver` del botón, con el destino por defecto de esa pantalla.
3. Inicio, si no hay una ruta válida.

Al enlazar desde otro lugar, pasar el destino con `encodeURIComponent` o
`URLSearchParams`. Ejemplos: la cuenta enlaza a `/rating?volver=%2Fcuenta`;
la ficha de un jugador pasa su URL completa al enlazar a `/players`;
Mis partidos pasa `/partidos` al abrir Enviar resultado.

Probar también por URL directa. Un enlace copiado, un push o una pestaña
recién abierta pueden carecer de historial. Una pantalla con un destino
dinámico puede llamar a `vtVolver.poner(boton, ruta)`: por ejemplo, el detalle
de Valoraciones vuelve a `/valorar`, y la edición de un Apocalipsis vuelve
al torneo correspondiente. En la ficha de Administración sí se puede usar
`history.back()` porque la misma pantalla creó antes esa entrada.

## Los filtros sobreviven a «Atrás»

Hasta el 2026-12-07 «Atrás» iba a la ruta madre a secas: se marcaba «Jugados»
en `/partidos`, se subía un resultado, y al volver salía otra vez «Por
jugar». Lo mismo con el filtro de `/comunidad`, el mes de `/history`, el
torneo de `/tournaments`, la pestaña de `/ranking` y los filtros de
`/rating`. Dos piezas lo arreglan:

1. **La pantalla guarda lo elegido en su propia URL** con
   `front/comun/vt-estado-url.js`: `vtEstadoUrl.leer(clave)` al arrancar,
   `vtEstadoUrl.poner({ clave: valor })` al cambiar. Usa `replaceState`, no
   `pushState`: cambiar de filtro no es otra pantalla, y el «atrás» del móvil
   no debe ir deshaciendo filtros. El valor de entrada se pasa como `null` y
   no se escribe, para que la barra inferior siga abriendo la pantalla limpia.
   Un valor de la URL que ya no existe (una categoría vacía, un torneo
   borrado) se ignora y vale el de entrada.
2. **`vt-volver.js` vuelve a la URL entera de la pantalla de antes** si su
   ruta es la del destino (`document.referrer`). Así funcionan sin tocarlos los
   enlaces con un `?volver=` fijo y los que no llevan ninguno. Los enlaces que
   pueden encadenar otra pantalla por medio (`/comunidad` → `/jugador` →
   `/players`) pasan además `?volver=` con `vtEstadoUrl.aqui()`, porque ahí
   el referrer ya es la pantalla de en medio.

Claves en uso: `/partidos` y `/partidos-abiertos` `filtro`; `/comunidad`
`filtro` y `q`; `/history` `tipo`, `anio`, `mes` y `jugador`; `/tournaments`
`torneo`, `jugador` y `vista`; `/statistics` `vista`; `/ranking` `categoria`; `/rating` `fecha`,
`inactivos`, `fiabilidad` y `rd`; `/tablon` `filtro`. Los avisos personales
que abren pantallas secundarias indican el Tablón como destino de vuelta.

En `/cuenta` el parámetro `volver` pertenece al flujo de autenticación:
se usa al terminar de iniciar sesión.
