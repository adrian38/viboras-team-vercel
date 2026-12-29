# Prioridad de los avisos personales

`/tablon` separa «Ahora», «Pendientes» y «Otros avisos». `_avisos-prioridad.js`
comprueba la convocatoria al leer. «Ahora» ordena cambios y cancelaciones,
plazas libres, aperturas en los próximos 30 minutos y partidos en las próximas
dos horas. Un cambio lo ve también quien espera plaza. La plaza exige estar en espera, cumplir el nivel y tener el horario
libre. El plazo de la reserva sólo describe la apertura de la franja. El reloj
en `auth-client.js` vuelve a consultar al cruzar el próximo límite con la
pantalla visible, y como máximo cada minuto mientras haya avisos sujetos a
plazo o tareas pendientes. Así se detecta, por ejemplo, que alguien ocupó una
plaza aunque quien esperaba no reciba un push. Volver a la app o recibir un
push también refresca la lista.

La caducidad se aplica al consultar la bandeja. La apertura se quita al llegar
la hora de reserva, los avisos de convocatoria al empezar o cancelarse el
partido, y la oferta de plaza en cuanto deja de ser accesible. «Partido
completo» se quita si deja de haber cuatro. «X está en lista de espera» se
quita cuando X deja de esperar, queda una plaza o dejas de jugarlo. El de
un jugador al que sigues dura mientras puedas entrar en ese partido, y sale uno
por partido ([[seguir_jugadores]]). El aviso de cancelación conserva
su plazo hasta la hora a la que habría empezado el partido, salvo que el
jugador ya esté apuntado a otro partido vivo que se pise con él: un cancelado
no se reabre, se crea otro a la misma hora, y entonces la cancelación pasa a
«Otros avisos». La misma lista
filtrada alimenta los contadores.

Si el jugador está en una convocatoria creada después de la cancelación para
la misma sede, hora y duración, la anterior sigue en «Otros avisos», marcada
como «Convocatoria anterior», aunque también se cancele la nueva. El
2026-12-07, Oti canceló la convocatoria #21 a
las 14:53 y Adrián canceló la #23 a las 19:50. Las dos eran para el 9 de
diciembre, de 17:00 a 19:00 en San Inazio. La segunda cancelación sí se
avisó a los demás con el nombre de Adrián. En su propia bandeja reapareció en
«Ahora» el aviso anterior de Oti porque ya no había otro partido vivo.

Cada aviso tiene un máximo de 7 días desde su creación, incluidos resultados,
comunicados, altas y mensajes del buzón. Los recordatorios de valoración toman
como origen la medianoche peninsular de la fecha del partido, que es el dato
disponible. El plazo para votar en `/valorar` sigue siendo de 14 días. Un
recordatorio antiguo para subir el resultado sin id de convocatoria dura 24
horas. Si sólo quedan avisos con caducidad por antigüedad, la pantalla espera
al primer vencimiento y el contador baja según caduque cada aviso.

El aviso de subir un marcador sigue pendiente mientras la convocatoria siga
abierta, se mantengan las cuatro plazas y el jugador esté apuntado. Lo siguen
valoraciones y tareas de administración cuando proceden. «Limpiar otros»
descarta los informativos. Los descartes anteriores siguen valiendo para esos
avisos y para las tareas generadas por el sistema que ya se habían descartado.
Los contadores cuentan las filas que se muestran tras agrupar.

`avisos.contexto` guarda el evento y, cuando procede, el id de la convocatoria o
del resultado. Los recordatorios antiguos se reconocen por el texto del cron
y se vinculan por el id guardado o, si sólo guardaron el enlace, por
`/partido?id=…`. Los recordatorios de reserva y de
inicio se agrupan por convocatoria y clase. Los avisos nuevos de marcador se
agrupan por `matches.id`, con la última publicación o edición como representante
incluso después de leerla. Dos partidos de la misma fecha siguen separados.
