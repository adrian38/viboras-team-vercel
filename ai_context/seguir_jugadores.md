# Seguir a un jugador

Fecha: 2026-12-29, pedido por Adrián. Desde `/comunidad` o `/jugador` se sigue
a alguien. Cuando esa persona abre un partido o entra en uno, a quien la sigue
le llega un aviso, **sólo si puede apuntarse**.

Tabla `seguidores` y todo el servidor en `api/_seguir.js`. El botón es
`vtSeguir` (`front/comun/vt-seguir.js`).

## Quién ve qué

| Dato | Quién lo ve |
| --- | --- |
| Cuántos siguen a un jugador | todo el grupo, en `/comunidad` y `/jugador` |
| Quiénes son | sólo el seguido, en `/cuenta` y en el aviso de seguidor nuevo |
| A quién sigo yo | sólo yo: el botón «Siguiendo» y el filtro de `/comunidad` |

Los nombres no salen en la respuesta pública de `/api/perfil?action=jugador`:
no basta con esconderlos en la página. Los jugadores de baja no cuentan.

## El aviso al seguido

«Oti ha empezado a seguirte», con push, y lleva al perfil de Oti. Lo pidió
Adrián el mismo día; la primera versión no avisaba. Sale **una vez por
persona**: dejar de seguir y volver no lo repite. Al dejar de seguir, el aviso
sin leer se da por visto y se va de la campana; no se borra, porque es lo que
`avisadosDe` mira para no repetirlo.

## Cuándo se avisa a quien sigue

Los avisos salen de `api/_partidos-avisos.js` (`avisarAbierto`,
`avisarApuntado`, `avisarIncorporados`), por donde pasan los partidos de
ranking y los amistosos. Vale también que a uno le apunte otro: el texto dice
«juega el partido» y no «se ha apuntado».

`puedeEntrar` (`api/_avisos-prioridad.js`) decide si el seguidor puede entrar:
partido vivo y sin empezar, plaza libre, nivel suficiente y ningún otro
partido a esa hora. Es la misma condición con la que el aviso **se queda** en
la bandeja: si el partido se llena o se cancela, desaparece.

## Decisiones que parecen errores

- **El aviso no dice cuántas plazas quedan.** El push no se puede corregir, y
  «quedan 3» sería falso en cuanto entrara el primero.
- **Salir y volver a entrar no avisa otra vez.** `porContar` mira en
  `avisos.contexto` si a ese seguidor ya se le contó ese jugador en ese
  partido. Las mudanzas entre ranking y amistoso mueven el `partidoId`.
- **Si un partido lleno recupera un hueco, no sale aviso nuevo** para
  seguidores: de eso se encarga la lista de espera. El que ya tenían vuelve a
  verse en la bandeja.
- **En la bandeja sale uno por partido**, el último, aunque entren varios
  seguidos uno detrás de otro. Al móvil sí llega un push por cada entrada.
- **`avisarSeguidores` nunca lanza.** La plaza ya está guardada: un fallo del
  aviso no puede devolver un error a quien se apuntó.
- **La petición dice cómo tiene que quedar** (`seguir: true | false`), no
  «cámbialo»: repetirla no le da la vuelta.

Relacionado: [[prioridad_de_avisos]], [[avisos_push]],
[[comunidad_de_jugadores]], [[perfil_publico_de_jugador]].
