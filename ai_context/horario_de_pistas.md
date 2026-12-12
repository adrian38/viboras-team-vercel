# Horario de las pistas

**De lunes a sábado de 8:00 a 22:00; el domingo de 9:00 a 19:00.** Decisión de
Adrián, 2026-12-07, con los dos cierres corregidos el 2026-12-12. Es la hora de
**uso**: el partido tiene que caber entero dentro. Uno de dos horas un martes
empieza como muy tarde a las 20:00; uno de una hora el domingo, a las 18:00, y
uno de dos, a las 17:00.

## Dónde está la regla: dos copias

| Copia | Para qué |
| --- | --- |
| `api/_horario.js` | El servidor: `horarioDelDia`, `cabe`, `franjasDelDia`, `horarioDice` |
| `front/comun/vt-horario.js` | Las páginas, que son estáticas: `window.vtHorario` con `horarioDelDia`, `horas`, `cabe`, `dice` |

Son dos porque las páginas no importan módulos de `api/`. **Si cambia una,
cambia la otra**, con la tabla `HORARIO` y el texto de `dice`/`horarioDice`
iguales: el mensaje de error de la página y el del servidor tienen que decir lo
mismo. Ninguna guarda lo comprueba.

## Dónde se aplica

- **Crear o editar un partido** (`api/partidos.js`, `/partido-nuevo`): la hora
  en punto y `cabe(fecha, hora, duracion)`. La lista de horas se repinta al
  cambiar la fecha; un partido de dos horas a una hora que sólo cabe con una
  da el error al enviar, no desaparece de la lista.
- **Disponibilidad** (`submitVote` en `api/write.js`, `/day`): una franja es
  una hora de juego, guardada como `"8:00"` sin cero delante. Se marcan de
  `abre` a `cierra - 1h`: la última de un martes es la de las 21:00.
- **Apocalipsis** (`api/_apocalipsis-preparar.js`, `/apocalipsis-nuevo`):
  «Empieza» va de `abre` a `cierra - 1h` y «Acaba» de `abre + 1h` a `cierra`.
  La fecha del evento va en DD/MM/AAAA; `_horario.js` acepta los dos formatos.

## Lo guardado antes se conserva

Un partido o un Apocalipsis con una hora que hoy no cabe **se puede seguir
editando sin tocarla**: si fecha, hora y duración son las guardadas, el
servidor lo acepta y la página añade esa hora a la lista. Cambiar cualquiera
de las tres obliga a cumplir el horario. Así tocar el comentario de un partido
viejo no le mueve la hora por la espalda.

Los votos de disponibilidad guardados fuera del horario (un domingo a las
19:00, por ejemplo) siguen en la base, pero `/day` ya no pinta esa franja.

## Lo que no hace

- **No conoce festivos.** Un festivo entre semana usa el horario de lunes a
  sábado. Si el club abre los festivos como un domingo, habría que decir qué
  días son.
- No mira el club ni la pista: es un horario único para todo el grupo.

## Historia

Hasta el 2026-12-07 cada pantalla tenía su rango y ninguno miraba el domingo:
`/day` de 9:00 a 21:00, crear partido y Apocalipsis de 7:00 a 23:00. Ese día
pasó por 7–23 en todas (revertido), 9–21 en todas, y quedó en 8–21 y
9–18 el domingo.

El 2026-12-12 el cierre pasó a las 22:00 de lunes a sábado y a las 19:00 el
domingo. Fue un malentendido: «la última reserva del domingo es a las 18:00»
quería decir la franja de 18:00 a 19:00, no que a las 18:00 se cerrara, y con
las 21:00 de diario pasaba lo mismo. Lo del domingo lo avisó Jorge S por el
buzón; lo de diario, Adrián al revisar el arreglo. Ante una
hora límite, preguntar si es la de empezar o la de acabar.
