# Prioridad de los avisos personales

`/tablon` separa «Ahora», «Pendientes» y «Otros avisos». `_avisos-prioridad.js`
comprueba la convocatoria al leer. «Ahora» ordena cambios y cancelaciones,
plazas libres, aperturas en los próximos 30 minutos y partidos en las próximas
dos horas. La plaza exige estar en espera, cumplir el nivel y tener el horario
libre. El plazo de la reserva sólo describe la apertura de la franja. El reloj
en `auth-client.js` vuelve a consultar al cruzar el próximo límite con la
pantalla visible. Volver a la app o recibir un push también refresca la lista.

El aviso de subir un marcador sigue pendiente mientras la convocatoria siga
abierta, se mantengan las cuatro plazas y el jugador esté apuntado. Lo siguen
valoraciones y tareas de administración cuando proceden. «Limpiar otros»
descarta los informativos. Los descartes anteriores siguen valiendo para esos
avisos y para las tareas generadas por el sistema que ya se habían descartado.
Los contadores cuentan las filas que se muestran tras agrupar.

`avisos.contexto` guarda el evento y, cuando procede, el id de la convocatoria o
del resultado. Los recordatorios anteriores al cambio ya tienen el id de la
convocatoria y se reconocen por los prefijos que generaba el cron. El resto de
la bandeja anterior queda como informativa. Los recordatorios de reserva y de
inicio se agrupan por convocatoria y clase. Los avisos nuevos de marcador se
agrupan por `matches.id`, con la última publicación o edición como representante
incluso después de leerla. Dos partidos de la misma fecha siguen separados.
