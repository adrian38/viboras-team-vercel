# Deuda técnica: el empate todavía no vale nada

Desde el 2026-12-26 una convocatoria terminada con los cuatro ofrece
**«Terminó en empate»**, al lado de «No se jugó». Decisión de Adrián: por ahora
hace lo mismo que «No se jugó», y más adelante se podrán asignar valores al
empate. Esta nota es lo que falta.

## Qué hace hoy

- El partido sale de «Jugados» para los cuatro, sin aviso a nadie. No entra en
  `matches` ni en `amistoso_partidos`: ni ranking, ni rating, ni estadísticas,
  ni Historial. El diálogo lo dice antes de aceptar.
- Es la misma acción `cancelar`, con `empate: true`, y los mismos permisos:
  quien lo creó, los apuntados y los administradores.
- **Se guarda cuál de las dos fue**: `cancelado_at` y además `empate = true`, en
  `partidos_previstos` y en `amistosos`. Sin esa marca, los empates de estos
  meses no se podrían distinguir después de los que no se jugaron. Sólo se pone
  si el partido ya terminó y tenía las cuatro plazas ocupadas
  (`cancelarPartido`).
- Al abrir su enlace, `/partido` y `/amistoso` dicen «Este partido terminó en
  empate» en vez de «se canceló».

**No se guarda el marcador**, porque no se pregunta. De los empates de ahora se
sabrá quién jugó, el día y el puesto de cada uno, pero no los juegos ni si las
parejas se cambiaron.

Los que hay guardados:

```sql
SELECT id, empieza_at FROM partidos_previstos WHERE empate ORDER BY empieza_at;
SELECT id, empieza_at FROM amistosos WHERE empate ORDER BY empieza_at;
```

## Qué hay que decidir (Adrián)

1. Qué es un empate: un set por pareja y sin tiempo para el tercero, o también
   otros casos.
2. Cuánto vale en el ranking y si mueve el rating.
3. Si se pide el marcador al apuntarlo.
4. Si los empates guardados hasta entonces cuentan, y desde qué fecha.

## Qué hay que tocar

- **Marcador**: `validateBo3Score` (`api/_score.js`) rechaza un 1-1 en sets:
  «falta el tercero para que el partido esté terminado».
- **Rating**: `partidoDelApi` (`front/comun/vt-glicko.js`) descarta el partido
  con los mismos sets por pareja, y su `score` sólo vale 1 o 0. Es el motor de
  todas las pantallas ([[motor_de_rating_duplicado]]).
- **Perfil**: `api/perfil.js` cuenta como ganado sólo tener más sets, así que un
  empate saldría como derrota.
- **Ranking, estadísticas e Historial**: revisar cómo cuentan y pintan un
  partido sin ganador antes de meter el primero en `matches`.
- **Amistosos**: ya admiten un marcador a medias, como 6-4 4-6, que sí sale en
  el Historial. Decidir si «Terminó en empate» debe acabar ahí
  ([[amistosos]]).
- **La acción**: dejar de cancelar y pasar a guardar un resultado. Entonces
  `cancelado_at` ya no puede ser lo que lo quite de «Jugados».

Relacionado: [[partidos_previstos]], [[marcador_incompleto_se_rechaza]].
