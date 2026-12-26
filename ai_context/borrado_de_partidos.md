# Borrar un partido: participantes y administradores

Desde el 2026-11-01 pueden eliminar un partido sus cuatro participantes y los
administradores. Antes los participantes podían editar el resultado, pero el
botón «Eliminar» sólo se añadía para un administrador y `deleteResult` también
exigía ese rol.

**El motivo son los duplicados.** Si dos de los cuatro suben el mismo
partido, cualquiera de ellos tiene que poder quitar la copia sin esperar a
un administrador. Adrián lo confirmó el 2026-12-06, cuando se planteó dejar
el borrado solo a los administradores: se queda como está. El riesgo que se
acepta es que un jugador borre un partido que perdió, porque borrar cambia
el rating de los cuatro.

Si se borra el resultado que cerró una convocatoria, el borrado conserva el
cierre y lo enlaza a otra revancha del mismo envío si queda alguna. Cuando se
borra la última, se reabre y vuelve a «Jugados», desde donde se puede registrar
el resultado correcto o indicar «No se jugó» ([[partidos_previstos]]).

La pantalla aplica la misma condición que para editar: `isAdmin || juegaEn(m)`.
No es la barrera de seguridad. `api/write.js` resuelve los cuatro nombres a sus
ids y exige que `user.player_id` esté entre ellos, salvo que la sesión tenga rol
`admin`; los demás reciben 403.

El borrado identifica la fila por `matches.id`, comprueba fecha y jugadores y
bloquea la fila antes de cambiar el vínculo. `_borrar-resultado.js` instala la
función de Postgres desde el esquema de lotes. La función actualiza el vínculo
y borra el marcador en una transacción. Dos bajas simultáneas se serializan
para que la segunda vea a qué resultado apunta la convocatoria tras la primera.
La instalación también repara las convocatorias que ya quedaron cerradas sin
resultado. El primer uso del esquema de lotes o el cron instala la función.

El envío original queda registrado para impedir duplicados. Si falta uno de
sus resultados, repetirlo da 409 y pide revisar Historial. Un lote intacto
devuelve sus mismos identificadores aunque se haya perdido la respuesta inicial.

Los amistosos se eliminan con la misma regla desde el 2026-12-26, por su
propia acción porque viven en otras tablas ([[amistosos]]). No hay rating que
recalcular.

Relacionado: [[cuentas_y_sesiones]], [[valoraciones_y_avisos]].
