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

Es también la salida para un resultado subido de un partido que al final no
se jugó. «No se jugó» en «Mis partidos» ya no sirve en ese caso, porque al
subir el resultado la convocatoria queda cerrada y desaparece de la lista
([[partidos_previstos]]). Borrar el resultado no la reabre.

La pantalla aplica la misma condición que para editar: `isAdmin || juegaEn(m)`.
No es la barrera de seguridad. `api/write.js` resuelve los cuatro nombres a sus
ids y exige que `user.player_id` esté entre ellos, salvo que la sesión tenga rol
`admin`; los demás reciben 403.

El borrado sigue identificando la fila por `matches.id` y confirma fecha y los
cuatro jugadores en el propio `DELETE`. Así, una pestaña antigua no borra una
fila que otro usuario haya cambiado y una petición no puede autorizarse con un
partido para borrar otro distinto.

Relacionado: [[cuentas_y_sesiones]], [[valoraciones_y_avisos]].
