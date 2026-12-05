# Prioridad de los avisos personales

`/tablon` separa «Ahora», «Pendientes» y «Otros avisos». `_avisos-prioridad.js`
comprueba la convocatoria al leer. «Ahora» ordena cambios y cancelaciones,
plazas libres, aperturas en los próximos 30 minutos y partidos en las próximas
dos horas. La plaza exige estar en espera, cumplir el nivel y tener el horario
libre. El plazo de la reserva sólo describe la apertura de la franja. El reloj
en `auth-client.js` vuelve a consultar al cruzar el próximo límite con la
pantalla visible, y como máximo cada minuto mientras haya avisos sujetos a
plazo o tareas pendientes. Así se detecta, por ejemplo, que alguien ocupó una
plaza aunque quien esperaba no reciba un push. Volver a la app o recibir un
push también refresca la lista.

La caducidad se aplica al consultar la bandeja. La apertura se quita al llegar
la hora de reserva, los avisos de convocatoria al empezar o cancelarse el
partido, y la oferta de plaza en cuanto deja de ser accesible. «Partido
completo» se quita si deja de haber cuatro. El aviso de cancelación conserva
su plazo hasta la hora a la que habría empezado el partido. La misma lista
filtrada alimenta los contadores.

Desde la creación del aviso, un marcador publicado se muestra hasta 7 días
y una corrección de marcador hasta 14. Un recordatorio antiguo para subir el
resultado sin id de convocatoria dura 24 horas. Los comunicados del tablón
usan el límite general de 30 días de los avisos guardados. Las valoraciones
siguen el plazo de 14 días desde la fecha del partido. Si sólo quedan avisos
con caducidad por antigüedad, la pantalla espera al primer vencimiento.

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
