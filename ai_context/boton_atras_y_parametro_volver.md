# El botón «Atrás» y el parámetro `?volver=`

## Dónde se muestra

Solo prescinden de «Atrás» las pantallas enlazadas directamente desde la barra
inferior: Inicio (`/`), Avisos (`/tablon`), Partidos (`/partidos`), Comunidad
(`/comunidad`) y Perfil (`/cuenta`). Una pantalla secundaria lleva «Atrás»
aunque la barra marque su sección o el destino del botón sea una pestaña.
La regla anterior ocultaba el botón según el destino y dejaba pantallas como
Jugadores sin regreso al entrar desde Inicio.

La cabecera lleva `.vt-volver` con `aria-label="Atrás"`, `data-volver` y la
flecha de la app. El área táctil mide 44 × 44 px y comparte fila con el título.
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

En `/cuenta` el parámetro `volver` pertenece al flujo de autenticación:
se usa al terminar de iniciar sesión.
