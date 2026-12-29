# Partidos previstos: convocar antes de jugar

Hasta el 2026-11-21 la app sólo sabía de partidos **ya jugados**:
`/submit-result` los registra y `/history` los lista. Organizarlos pasaba
entero fuera, en el grupo de WhatsApp, y la app no se enteraba. Lo único que
existía era un botón «Compartir partido» en `/results` que abría
`https://wa.me/?text=…` con un texto compuesto a mano: no guardaba nada, no
llevaba ningún enlace de vuelta, y a esa pantalla ya no enlazaba nadie.

`partidos_previstos` es lo contrario: la convocatoria vive en la base, se
comparte con un enlace que vuelve a la app, y quien se apunta empieza a
recibir avisos.

## Por qué una tabla propia y no `matches`

Es la decisión de diseño más importante y la que más fácil sería deshacer por
parecer un atajo.

`matches` tiene los `set*_team*` nulables, así que una fila sin marcador «ya
funciona» como partido sin jugar — el pozo lo hace. **Y es una trampa**:
`ai_context/contar_partidos_de_un_jugador.md` cuenta que seis de los
veintiséis partidos del jugador 43 eran partidos organizados y sin jugar
guardados a 0-0, y que contarlos le bajaba el porcentaje de victorias del 70 %
al 54 %. Esa trampa la pagan hoy cinco lecturas distintas (perfil, comunidad,
ranking, rating, estadísticas), cada una con su propio `sets1+sets2 > 0`.

Meter aquí las convocatorias habría multiplicado el problema: un partido que
quizá no se juegue, con jugadores que pueden cambiar hasta el último minuto.
Con tabla propia, `matches` no recibe ni una fila nueva sin resultado y nada
de lo que ya cuenta sobre `matches` se entera de que esto existe.

Desde `/submit-result` se puede registrar más de un partido completo por
convocatoria. Cada tarjeta tiene sus propias parejas y marcador. Las parejas
del partido anterior aparecen como punto de partida y se pueden cambiar.

`submitResults` valida todos los marcadores con la misma regla del resultado
individual. Una sentencia guarda los partidos y cierra la convocatoria. El
primer resultado queda en `partidos_previstos.match_id` y la tabla
`resultados_lote` enlaza todos los resultados nuevos con la convocatoria.
El envío usa un identificador que permite reintentar sin duplicar partidos.
La acción individual se conserva para el Historial y los clientes anteriores.
El cierre de la convocatoria pertenece al guardado del lote. La acción
independiente `cerrar` se retiró el 2026-12-06 porque ya no tenía consumidores
y omitía comprobar el permiso sobre esa convocatoria.

**Un resultado subido sin convocatoria también la cierra** (2026-12-06). La
convocatoria sólo se enteraba si el resultado entraba por «Meter resultado»,
que pasa `?previsto=`. Subido desde la portada o desde `/submit-result`
directamente, seguía en «Jugados» pidiendo resultado, y quien la viera lo
subía otra vez: un partido duplicado. Ahora `cerrarConvocatoriaDe`
(`api/_resultados-lote.js`) cierra la convocatoria abierta **del mismo día y
con los mismos cuatro**, en cualquier orden y pareja, y le pone el
`match_id`. Lo llaman `submitResults` sin `previsto` y el `submitResult`
individual de `write.js`. Cierra como mucho una, la que antes empieza, y en
un lote las revanchas del mismo cuarteto cuentan como un solo partido, así
que una segunda convocatoria ese día con los mismos cuatro sigue abierta.
Ambas vías de cierre exigen que la convocatoria sea de ranking, tenga cuatro
plazas ocupadas y haya terminado según la hora de inicio más la duración.
Un fallo al cerrar no tumba la petición: el resultado ya está guardado.
Probado en local con los cuatro casos: lote sin convocatoria, individual,
lote con `previsto` y dos revanchas.

**Y lo subido antes también, en cada pasada del cron** (2026-12-07). El
cierre al subir sólo vale desde que se despliega: la convocatoria 3 de
producción (03/12, 17:00, San Inazio) tenía su resultado desde el día 3 (el
partido 86, mismos cuatro) y seguía en «Jugados» con «Meter resultado».
`cerrarConvocatoriasYaJugadas` (`api/_resultados-lote.js`) aplica la misma
regla hacia atrás y la llama `api/cron-partidos.js` antes de los
recordatorios, así que tampoco sale el aviso de `resultado`. Sólo toma
partidos sueltos (evento 1) con marcador, ninguno que ya cierre otra
convocatoria ni que venga de un lote con la suya; cada partido cierra una
sola, la que antes empieza. Un fallo no para los recordatorios. La respuesta
del cron dice cuántas cerró (`cerradas`). Probado en local: mismo día y
cuatro en otro orden, fecha ISO, cerradas; segunda del día con un solo
partido, amistoso, otros cuatro, 0-0 y revanchas de un lote, abiertas; la
segunda pasada cierra 0.

**Y con `previsto`, el resultado tiene que ser de esa convocatoria**
(2026-12-07): el mismo día y los mismos cuatro, en cualquier pareja, la regla
de `cerrarConvocatoriaDe` al revés. Hasta entonces sólo se miraba el estado de
la convocatoria y que quien sube estuviera en ella; en `/submit-result` los
nombres y la fecha se pueden cambiar, así que un resultado de otros cuatro u
otro día la cerraba. Ahora `ajenoALaConvocatoria` responde 400 con el
`indice` de la tarjeta que no cuadra. Probado en local: otro día y otro
jugador, 400; los mismos cuatro con otras parejas, guardado y cerrada.

El editor de Historial aplica esa misma comprobación al cambiar fecha o
jugadores. Busca tanto el primer resultado en `partidos_previstos.match_id`
como las revanchas en `resultados_lote`. Un cambio de marcador puede guardar
también en resultados históricos que ya tenían un vínculo incoherente.
La convocatoria y las plazas se leen de nuevo al abrir Enviar resultado.
Se pueden seleccionar las cuatro plazas aunque alguna ficha esté inactiva.
El detalle abierto por enlace y la lista comparten «Meter resultado»,
«No se jugó» y «Quitarlo de aquí» con los mismos permisos.

## `TIMESTAMPTZ`, y no el `TEXT` de `matches.date`

`matches.date` arrastra dos formatos conviviendo, `DD/MM/YYYY` y
`YYYY-MM-DD` — `seValoraTodavia` en `api/_avisos.js` prueba las dos
expresiones—, y así ni ordena ni compara. Aquí hace falta exactamente eso:
`empieza_at > now()` para «aún no jugado», orden cronológico en la lista y
aritmética de intervalos para los recordatorios. Es tabla nueva y no hay
herencia que respetar.

Se guarda el **instante absoluto**, calculado desde la hora de pared
peninsular al insertar:

```sql
((${fecha}::date + ${hora}::time) AT TIME ZONE 'Europe/Madrid')
```

y el puente a `matches` al cerrar vuelve a `DD/MM/YYYY` con
`to_char(empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY')`.

## Los niveles, y los mismos cuatro nombres en tres sitios

Lo que el convocante declara es **qué niveles pueden venir**. Ahí había un
campo de comentario libre y lo sustituyó, porque el comentario era «para
cualquier cosa» y esto es la condición que de verdad importa al mirar un
partido del grupo.

**No hay escala nueva.** Son los mismos cuatro nombres que la aplicación ya
usa: Iniciación, Intermedio, Avanzado y Entreno. Y ahí está la trampa: esos
cuatro nombres viven ya en **dos** sitios que no son el mismo dato.

| Dónde | Qué es |
| --- | --- |
| `TIER_DEFINITIONS` (`front/comun/vt-categorias.js`) | la categoría que sale del **rating de hoy** |
| `RATING_DE_PARTIDA` (`api/_inscripcion.js`) | el nivel de la prueba de **Bilbao Kirolak**, declarado al darse de alta |
| `NIVELES` (`api/_partidos.js`) | los que el convocante **deja venir** a su partido |

Hoy el tercero es **una declaración, no un filtro**: nadie comprueba el nivel
de quien se apunta, igual que nadie comprueba nada al apuntarse. Si algún día
filtra de verdad, lo primero que hay que decidir es **cuál de los dos
primeros manda**, porque un jugador puede ser Intermedio por rating y haber
declarado Avanzado en el alta, o al revés.

`niveles` a NULL quiere decir «todos», y es lo normal. Hay **una sola** forma
de decirlo: marcar los cuatro guarda NULL igual que no marcar ninguno, para
que no convivan dos representaciones de lo mismo.

En la pantalla, «Todos los niveles» no es una casilla más: es la ausencia de
filtro, y por eso **esconde** las otras cuatro en vez de marcarlas.
Destildarla y no marcar ninguna no es «ningún nivel», es no haber terminado
de elegir, y se dice en vez de guardar un partido al que no puede venir
nadie.

El nivel se enseña **siempre** en la tarjeta y en el mensaje de WhatsApp,
también cuando es «todos»: un hueco donde a veces hay algo y a veces no se
lee como que ese partido no tiene nivel, no como que admite a cualquiera.

**Al editar, los niveles nuevos tienen que dejar jugar a los que se quedan**
(2026-12-07), igual que al crear no se aceptan unos que dejen fuera a quien
convoca. Antes `editar` no lo miraba. Sólo se comprueba si los niveles
cambian: la categoría de un apuntado se mueve con su rating, y por eso no se
le echa al tocar la hora. Si cambian, sale de la lista de espera quien ya no
entraría (`limpiarEspera` en `api/partidos.js`), sin aviso: si no, se le
avisaba de una plaza que `apuntarme` le negaba. El filtro de nivel en sí está
en [[rating_en_el_servidor]].

## Ranking o amistoso (2026-12-01)

Dani lo echó en falta al compartir un partido: el mensaje no decía si era de
ranking o amistoso. Hasta entonces el partido previsto **no lo sabía**: no
había columna, y todo partido acababa esperando su resultado.

- `partidos_previstos.tipo`, `'ranking'` o `'amistoso'`, con `'ranking'` por
  defecto. Los partidos de antes quedan como ranking, que es como se
  comportaban. Sin `CHECK`, como el resto de topes: lo valida
  `leerFormulario` (`TIPOS` en `api/_partidos.js`, la única lista).
- Se elige al crear y al editar con `.vt-segmentos` de radios; Ranking va
  marcado y el primero. Una página vieja que no mande `tipo` no lo cambia al
  editar (`COALESCE`), y al crear pone el de por defecto.
- Sale en la tarjeta (`.vt-partido__condicion`, delante del nivel) y en el
  mensaje de WhatsApp («🏆Partido de ranking» / «🤝Amistoso, no se sube el
  resultado»). Cambiarlo al editar avisa a los apuntados, igual que la hora o
  la sede.

**La regla es de Adrián: de un amistoso no se sube el resultado.** Así que en
cuanto termina, `misPartidos` deja de devolverlo (no queda nada que hacer con
él, ni «Meter resultado»), y el cron marca su aviso de `resultado` sin
mandarlo. Si alguien lo sube a mano por `/submit-result`, entra como un
resultado más: esa pantalla no sabe de tipos.

**Desde el 2026-12-10 los amistosos nuevos ya no viven aquí**, sino en sus
propias tablas, con ids desde 1.000.000, y la regla de arriba cambia: el
marcador se podrá apuntar, fuera de todo lo que cuenta. Lo de esta sección
vale para los amistosos que ya estaban en `partidos_previstos`. Ver
[[amistosos]].

## La hora es en punto, y por eso es una lista

Las pistas se reservan **por franja horaria**, así que las y veinte no son una
hora rara: son una hora que no se puede reservar. El servidor exige la hora
en punto y que el partido quepa entero en el horario de las pistas: de lunes
a sábado de 8:00 a 22:00, el domingo de 9:00 a 19:00 (`horaPermitida` en
`api/partidos.js`, que usa `api/_horario.js`). La página ofrece un `<select>`
con las horas de esa fecha, con 19:00 por defecto si está. Son las mismas que
se marcan en `/day` (Adrián, 2026-12-07; hasta entonces los partidos iban de
7:00 a 23:00). Un partido guardado antes a otra hora la conserva al editarlo,
en la página y en el servidor. Detalle: `horario_de_pistas.md`.

Era un `<input type="time">` y dio dos problemas a la vez. El primero es que
dejaba poner las 19:20. El segundo lo vio Adrián en su móvil: en Android ese
campo abre **el reloj del sistema**, un diálogo que la página no puede
maquetar, y ahí el botón «Establecer» salía cortado por el borde. No hay CSS
que arregle eso; lo que lo arregla es no abrir ese diálogo.

Al editar, una hora que no esté en la lista **se añade a la lista** en vez de
perderse: tocar el comentario de un partido viejo no puede moverle la hora
por la espalda.

## La asimetría de las fechas, que no es un error

**En esta pantalla no se puede crear un partido en el pasado**: el servidor
exige `empieza_at >= now() + interval '15 minutes'` al crear y al editar.

El registro manual admite hoy y fechas pasadas. La precarga depende de ello:
el resultado que se mete es el de un partido ya jugado.

No es una incoherencia que arreglar. `matches` registra lo que ya pasó;
`partidos_previstos` convoca lo que va a pasar. Un partido previsto con fecha
pasada no es un dato histórico: es un partido al que nadie puede apuntarse y
cuyos recordatorios nacen todos vencidos.

Los 15 minutos no son 0 ni una hora. Para dentro de diez minutos no da tiempo
a que nadie vea el aviso y se apunte, que es para lo que existe la pantalla;
pero «hoy más tarde» es el caso normal del grupo —alguien monta a mediodía el
partido de esa tarde— y prohibirlo devolvería a WhatsApp. Además absorbe el
desfase de reloj entre el móvil, que valida el formulario, y Neon, que valida
de verdad: sin margen, un reloj adelantado un minuto daría un 400
inexplicable.

El formulario calcula ese margen y la nota de reserva con la hora de Bilbao
(`Europe/Madrid`), incluida la diferencia de verano, igual que Postgres.

## Las sedes

`SEDES` en `api/_partidos.js` es la **única copia**. La página no escribe los
`<option>` en su HTML: los construye con lo que venga en la respuesta del API.
No cabe un fichero compartido entre `front/` y `api/` sin bundler, porque
`api/` es ESM y las páginas cargan `<script>` planos.

Son los polideportivos de Bilbao Kirolak con pista de pádel, comprobados ficha
a ficha en `bilbaokirolak.eus` el 2026-11-21: **San Inazio** (8 cubiertas, el
valor por defecto), **Artxanda** (4 cubiertas y 2 descubiertas) y **Zorrotza**
(2 cubiertas). De los once polideportivos, son los tres únicos que listan
pistas de pádel.

Atxuri, San Mamés, Miribilla y La Peña **mencionan «pádel»** en el texto
genérico de accesibilidad de su ficha, pero no en su listado específico de
instalaciones. Se dejaron fuera a propósito; si alguien confirma que las
tienen, añadirlas es una línea y ninguna migración.

`otro` existe porque el grupo también juega fuera de Bilbao Kirolak, y una
lista cerrada que no cubre un caso real acaba con la sede verdadera escrita en
el comentario, donde ni se filtra ni sale en el mensaje de WhatsApp. Obliga a
`sede_libre`, que tiene que ser NULL en cualquier otra sede.

El número de pistas **no se guarda**: es texto de la constante, para pintar
«San Inazio · 8 pistas cubiertas». No es un dato del partido.

## El esquema no está en `ensureSchema()`

`api/_db.js:ensureSchema` está clavado en 122 líneas en
`tools/code-size-baseline.json` y el trinquete no deja que crezca. Las cuatro
tablas se crean en `ensurePartidosSchema()`, memoizado, igual que ya hacen
`avisos`, `buzon`, `tablon` y `push_subscriptions`.

Los topes (`duracion_min` de 60 o 120, la sede en la lista, el comentario)
**no son `CHECK`**: `CREATE TABLE IF NOT EXISTS` no migraría un `CHECK` nuevo
sobre una tabla que ya existe, la misma razón por la que `tipo` en `_buzon.js`
y `categoria` en `_tablon.js` tampoco lo tienen. Los valida la función.

## La carrera de las plazas la arbitra el índice

El `sql` de `@vercel/postgres` ejecuta sentencias sueltas. Apuntarse usa una
sola sentencia que toma
la plaza libre más baja, y la clave primaria `(partido_id, puesto)` hace de
candado: si dos se apuntan a la vez, el segundo choca con un **23505**, se
reintenta una vez y, si vuelve a chocar, es que ya no hay sitio.

Es la misma lectura de `err.code === '23505'` que ya hacen
`api/league-admin.js` y `api/_pozo-api.js`.

## Los cuatro puestos son dos parejas y dos lados (2026-11-22)

Los puestos **1 y 2 son el Equipo 1**, y el **3 y 4 el Equipo 2**. Dentro de
cada pareja, el impar es el **drive** y el par el **revés**. Eso es lo que
rotula la tarjeta (`front/comun/vt-partido-tarjeta.js`, `LADOS` y `EQUIPOS`)
y lo que mira el servidor al dar una plaza.

**Hasta el 2026-11-22 el puesto no significaba nada**: era el hueco libre más
bajo, y el convocante caía siempre en el 1. Ahora:

- **Al entrar, se busca primero una plaza del lado del jugador.** El lado es
  `players.court_side`, el que eligió en `/cuenta`. Es la misma columna que
  hasta ahora sólo leían `/comunidad` y `/pozo-nuevo`.
- **Es una preferencia, no una regla.** Si no queda ninguna de su lado, entra
  en la libre más baja: el lado no puede dejar a nadie fuera de un partido
  con hueco. Con `ambos` —o NULL, o cualquier otro valor— todas empatan y
  gana la más baja, que es lo de siempre.
- **El convocante tampoco va fijo al 1.** `crearPartido` llama a
  `intentarPlaza`, así que quien juega al revés empieza en el 2 de su propio
  partido.
- **Y cualquiera puede moverse** a un hueco libre del mismo partido, con la
  acción `moverme`. Un partido se monta entre cuatro conocidos: el que quiera
  cambiar de lado o de pareja tiene que poder hacerlo sin borrarse y volver a
  apuntarse, que además le haría perder la plaza si entra alguien.

`moverme` es un `UPDATE` sobre la fila que ya es tuya, con el destino libre
comprobado en la misma sentencia; la misma clave primaria arbitra la carrera.
Pero aquí **no se reintenta**: en `tomarPlaza` el destino es «cualquier
hueco» y otro intento encuentra otro, mientras que aquí el destino lo ha
elegido una persona, y moverla a un sitio distinto del que tocó sería peor
que contestarle `taken`.

`moverme` **no avisa al grupo**. Apuntarse y borrarse cambian quién juega;
cambiarse de hueco no, y un push por cada baile de sitio sería ruido.

**La regla del lado está escrita dos veces.** Una en el `ORDER BY` de
`intentarPlaza`, que es la que da la plaza, y otra en `puestoQueTomaria`, que
la acción `uno` devuelve como `propuesto` para que `/partido` pinte el nombre
«sin guardar» en ese hueco. Hasta el 2026-11-27 la pantalla elegía ella el
hueco más bajo, y a quien juega al revés le enseñaba un sitio y el servidor le
metía en otro. Si se toca una de las dos, se toca la otra.

Desde el 2026-11-30 `puestoQueTomaria` también da el hueco de **cada
candidato** de `a-quien-apuntar`, con el lado de ese jugador: al elegir a
alguien en «Apuntar a alguien», `/partido` y `/partidos` le pintan «sin
guardar» en ese hueco antes de pulsar (decisión de Adrián). Sigue siendo la
misma copia de la regla, no una tercera.

Dos cosas que el rótulo **no** dice, y conviene no leer de más: las plazas de
los que ya estaban apuntados antes de este cambio siguen donde las dejó el
orden de llegada, y a quien tiene `ambos` el rótulo le sale igual aunque no
haya elegido nada. La pareja tampoco se guarda en ninguna parte: son dos
filas con puestos contiguos, no una entidad.

## Apuntar a otro: quien lo creó y los que ya juegan (2026-11-22, ampliado 2026-11-30)

Quien convoca suele haber quedado ya con alguien. `apuntar-a` le deja meterlo
sin esperar a que entre por el enlace, y al incorporado le llega un aviso
diciéndole que le han apuntado.

**Desde el 2026-11-30 también puede cualquiera que ya tenga plaza** en el
partido, no sólo quien lo creó (decisión de Adrián): el que juega también
queda con gente. La regla es `puedeApuntarA` en `api/partidos.js`, la misma
para la lista (`a-quien-apuntar`), para la acción y para lo que ofrece la
pantalla (`puedoApuntar` en `uno`; en `/partidos` se deduce de
`soyElCreador || estoyDentro`).

Es **una acción aparte** y no un parámetro de `apuntarme`, a propósito: así
sigue siendo imposible apuntar a otro por descuido o añadiendo un campo al
cuerpo de la petición. **Los administradores, por serlo, no**: lo que esta
acción dice es «he quedado con éste», y eso lo sabe quien está en el
partido, no quien lo modera. Un admin que juega en él sí, como cualquier
apuntado.

Al incorporado se le aplican **las mismas reglas** que si se apuntara él: el
solape con otro partido suyo y el filtro de nivel. No es burocracia — quien
le apunta no sabe si el otro ya tiene partido a esa hora, y el filtro no se
lo salta nadie.

Se hace desde `/partido` y desde cada tarjeta de `/partidos`, con el mismo
panel (`front/comun/vt-apuntar-a.js`). El botón principal es «Apuntar y
compartir en WhatsApp»: el mensaje sale del partido que devuelve el servidor
**después** de apuntar, y empieza por «Silvia ha apuntado a Oti, ya sois 3»,
no por «Se ha apuntado Oti», que sería falso. Hay «Apuntar sin compartir»
para cuando no hace falta.

Y salen **dos avisos distintos**: al incorporado, «te ha apuntado»; a los
demás, «ha apuntado a Marta». Uno solo con el texto de «se ha apuntado»
sería falso para el incorporado, que no se apuntó.

**Varios de una vez (2026-11-30, decisión de Adrián).** El buscador sigue
abierto tras cada elección hasta llenar los huecos; cada elegido sale como
chip con su ✕ y la tarjeta lo pinta «sin guardar» en su hueco. El hueco del
segundo depende de dónde entra el primero, así que `a-quien-apuntar` acepta
`&ya=12,7` y calcula los huecos en cadena en el servidor (`huecosEnCadena`),
para no copiar la regla del lado en la pantalla. `apuntar-a` recibe
`playerIds` (hasta cuatro: si quien organiza no tiene plaza, caben los cuatro) y los apunta de uno en uno en ese orden, con las
reglas de siempre: si uno no entra, los demás sí, y la pantalla avisa de
quién faltó y por qué. Avisos: cada incorporado, su «te ha apuntado»; los que
ya estaban, **uno** con todos los nombres («ha apuntado a Oti y a Dani»). Si
con ellos se llena, quien los apuntó recibe además su «¡Partido completo!»
([[anadir_al_calendario]]).

Se ofrece sólo a quien tiene cuenta activa: sin cuenta no hay a quién avisar,
y apuntar a alguien que no se va a enterar es peor que no apuntarlo.

**Fuera de ahí, apuntar a otro sigue siendo imposible por construcción**: la acción no acepta ningún
parámetro de jugador, el `player_id` sale siempre de la sesión. No añadir ese
parámetro «por comodidad».

## Quitar a alguien: quien lo creó y los administradores (2026-11-27)

Hasta aquí nadie podía sacar a otro: si alguien se apuntaba por error, o no
iba a venir y no se borraba, la plaza quedaba ocupada hasta que él quisiera.
La acción `sacar` lo deja hacer a **quien creó el partido y a los
administradores**. Decisión de Adrián.

La asimetría con `apuntar-a` es a propósito: incorporar dice «he quedado con
éste», y eso sólo lo sabe quien convocó; quitar es poner orden, que es lo que
hace un administrador.

- **Uno mismo siempre puede quitarse**, también desde aquí y sin ser quien lo
  creó ni administrador: `sacar` con tu propio `playerId` es una baja, con el
  aviso de «se ha borrado» y no el de «te ha quitado». La lista de la
  pantalla te incluye, marcado «(tú)».
- **La plaza queda libre**, y si el partido estaba lleno se avisa a la lista
  de espera igual que en una baja.
- **Dos avisos**: al quitado, «te ha quitado del partido»; a los que quedan,
  «ha quitado a Marta». A quien lo hace, ninguno.
- La pantalla pregunta al servidor si puede (`puedoQuitar` en `uno`), con la
  misma regla que aplica `sacar`, y elige a quién entre las plazas pintadas.
- **También desde «Editar partido»** (2026-11-30, a petición de Adrián: Dani,
  organizando desde «Mis partidos», no encontró cómo quitar a alguien que
  había apuntado por error). Sección «Jugadores» con un chip con ✕ por
  apuntado, menos uno mismo. La ✕ lo aparta hasta guardar, y la petición
  `editar` manda la lista en `quitar`. Desde el 2026-12-06 una sentencia
  bloquea la convocatoria y sus plazas, comprueba los solapes de quienes
  se quedan y guarda la edición, las bajas y el eventual cambio de
  organizador o cancelación. Si una baja ya no procede o hay un solape, no
  cambia nada. Los avisos salen después y usan las bajas devueltas por SQL.
- **El administrador está por encima** (Adrián, 2026-11-30): «Editar» y
  «Cancelar partido» de «Mis partidos» salen a quien lo creó **y a los
  administradores**, la misma regla que ya aplicaban `editar`, `sacar` y
  `cancelar` en el servidor. Hasta entonces solo salían al creador, y un
  administrador no podía quitar a nadie desde un partido de otro. Desde el
  2026-12-28 salen también en `/partido`, que es donde llevan los avisos y el
  enlace de WhatsApp: los tres sitios usan `vtPartido.enlaceEditar` y
  `enlaceCancelar`.
- «Mis partidos» sigue limitado a las convocatorias que creaste, a las que
  estás apuntado y a aquellas en las que esperas plaza, que desaparecen al
  empezar (desde el 2026-12-28; antes salían en «Jugados», sin ninguna
  acción, hasta que alguien metía el resultado). Para editar una
  convocatoria ajena, el administrador tiene «Editar» en las tarjetas de
  «Partidos abiertos del grupo». El enlace pasa el filtro en `volver`, de
  modo que «Atrás» conserva «Con sitio» o «Completos».
- Al editar, el botón es **«Guardar cambios y compartir en WhatsApp»**, y es
  el único: **no hay «Guardar sin compartir»**. Se puso y se quitó el mismo
  2026-11-30 (Adrián y Silvia): un cambio que no se manda deja en el grupo de
  WhatsApp un mensaje del partido desactualizado, y no se le da a nadie ese
  margen. Si se cierra la hoja de compartir, lo guardado se queda guardado. El mensaje empieza por
  lo que de verdad cambió: las frases de `cambios()` que `editar` devuelve,
  las mismas del aviso («ha cambiado el partido: ahora es el …»), y a quién
  se quitó. Si no cambió nada que contar, va sin cabecera.

## Si se va el organizador, organiza otro (2026-11-30)

Lo decidió el grupo en WhatsApp, a raíz de uno que abrió partido, entraron
dos y se fue del grupo: el partido se quedaba sin nadie que lo llevara.

- **Si el organizador se borra** y queda alguien apuntado, la organización
  pasa a **uno de los que quedan, al azar** (`pasarOrganizacion` en
  `api/_partidos.js`, que cambia `creador_player_id`).
- **Si no queda nadie, el partido se cancela solo** (`cancelarSiVacio` en
  `api/partidos.js`, Adrián, 2026-11-30): antes se quedaba ahí y había que
  eliminarlo a mano. Pasa al borrarse el último o al quitarle. Quien
  esperaba plaza recibe «se ha cancelado: no queda nadie apuntado», sin
  decir que nadie lo canceló. La respuesta lleva `cancelado: true` y las
  pantallas lo dicen; antes de irse, el organizador lo ve en la confirmación.
- **Dar de baja a un jugador le saca de todo lo que no ha empezado**
  (`api/_baja.js`, Adrián, 2026-12-28): plazas y esperas, de ranking y de
  amistosos, y los Apocalipsis en preparación (con sus parejas deshechas, como
  al quitarlo de la lista). Su ficha, su rating y lo ya jugado se conservan.
  Cada partido se trata como al quitar a alguien: otro organizador, cancelado
  si queda vacío, aviso a la espera si estaba lleno. A los demás les llega «X
  ya no juega el partido…», sin decir el motivo. Hasta ese día seguía ocupando
  la plaza y recibiendo recordatorios. Una cuenta que vuelve a pendiente o se
  bloquea deja también los partidos, pero no los torneos: a un torneo se apunta
  a gente sin cuenta. Dado de baja y con la cuenta abierta no puede crear,
  apuntarse ni esperar plaza (`estaDeBaja`).
- **Un administrador puede quitar al organizador**, y pasa lo mismo. Nadie
  más puede: los que no lo crearon no quitan a nadie, y el organizador
  quitándose a sí mismo es una baja.
- **Al nuevo, un aviso**: «Ahora eres el organizador del partido del …:
  Adrián C se ha borrado» (o «Silvia ha quitado a Adrián C»). Ese aviso
  sustituye para él al de «se ha borrado» o «ha quitado», que reciben los
  demás. Las plazas de esos avisos se cuentan con todos (`excepto` en
  `avisarBaja` y `avisarQuitado`): sacarle de la lista restaría una.
- **Antes de irse se dice**: al organizador, «Borrarme» le pregunta en las
  dos pantallas (y también «Quitar a alguien» eligiéndose a sí mismo) y le
  dice que organizará otro, o que se cancelará. Al terminar, el toast dice
  quién organiza (`nuevoOrganizador` en la respuesta de `borrarme`), y el
  mensaje de «Borrarme y avisar al grupo» lo añade: «Ahora organiza Silvia».
- En «Editar», la ✕ de un jugador pide confirmación (Silvia: faltaba aceptar o
  volver), y si es quien organiza dice lo que pasará.
- Desde el 2026-12-29 las tres pantallas sacan ese texto de
  `vtPartido.alSalirTexto`. Vale para cualquiera que salga, no sólo para quien
  organiza: el último socio cancela el partido aunque lo lleve otro y aunque
  queden invitados. «Quitar a alguien» de `/partido` también lo pregunta antes
  (hasta entonces cancelaba sin avisar). Si no cambia nada, no pregunta.

`admiteCambios` expresa que aún no ha llegado la hora de inicio y que la
convocatoria sigue abierta. El detalle y «Mis partidos» lo usan para
ocultar cambios de plaza, bajas y altas en cuanto empieza el horario, aunque
`jugado` solo se activa cuando termina. El detalle de un enlace compartido
sigue mostrando la convocatoria cerrada o cancelada.

## El que pasó sin los cuatro: a mano o solo (2026-11-27)

Un partido que ya terminó con menos de cuatro no se jugó y no tiene
resultado que meter. En «Mis partidos» sale con «Se quedó sin los cuatro» y
dos salidas:

- **A mano**, «Quitarlo de aquí»: es `cancelar`. Para uno así, además de
  quien lo creó y los administradores, lo puede quitar **cualquiera de los
  apuntados** (decisión de Adrián); a uno futuro, no. `mios` manda
  `soyAdmin` para que la pantalla aplique la misma regla. `cancelar` lo
  acepta con `partidoPasado`, porque `partidoVivo` rechaza todo lo
  que ya empezó. **Hasta el 7ae4f17 el botón siempre
  contestaba «Ese partido ya no existe»** por eso. No manda aviso.
- **Solo**: a las 24 h de terminar, `misPartidos` deja de devolverlo. Sólo
  se oculta, la fila sigue sin `cancelado_at`. Las 24 h son a ojo.

Un completo de ranking ya terminado se cierra metiendo el resultado. Si es
amistoso, ni eso: deja de salir en cuanto termina (ver «Ranking o
amistoso»).

Al borrar un resultado que cerró una convocatoria, se enlaza a otra revancha
del mismo envío si queda alguna. Borrar la última vuelve a abrirla para
«Meter resultado» o «No se jugó». El lote conserva sus filas y rechaza el
reintento que devolvería un resultado borrado. Ver [[borrado_de_partidos]].

## El completo que al final no se jugó: «No se jugó» (2026-12-06)

Lo contó Dave: un partido de ranking con los cuatro que luego no se juega
**no se iba nunca**. Seguía en «Mis partidos», pestaña «Jugados», con «Meter
resultado» para siempre, y nadie podía quitarlo, ni un administrador:
`partidoVivo` rechaza lo que ya empezó y el de los pasados sólo aceptaba
menos de cuatro. En `dev` había dos así, de 4 y 6 días.

Ahora, debajo de «Meter resultado», sale el enlace **«No se jugó»**
(`quitarSinResultado` en `front/pantallas/partidos/partidos.js`). Es el
mismo `cancelar` que «Quitarlo de aquí», con su misma regla (quien lo creó,
un administrador o cualquiera de los apuntados), sin aviso a nadie y sin
tocar `matches`. Para eso `partidoPasadoIncompleto` pasó a ser
`partidoPasado` y ya no mira cuántos hay. Al quedar con `cancelado_at`, el
cron no manda el recordatorio de resultado y la campanita lo oculta.

Desde el 2026-12-26, al lado sale **«Terminó en empate»**. Hace lo mismo y
además deja `empate = true` en la convocatoria. Lo que falta para que un
empate valga algo está en [[deuda_empates]].

No hay borrado automático de estos: decisión de Adrián, que prefirió el
botón a ocultarlos solos a los X días.

**Un apuntado sólo puede quitarlo cuando ha terminado**, no cuando ha
empezado (2026-12-07): `partidoPasado` devuelve los empezados, y hasta
entonces cualquier apuntado podía cancelar uno que se estaba jugando. La
pantalla ya ofrecía los dos enlaces a partir de `termina_at`; quien lo creó y
los administradores siguen pudiendo en cuanto empieza.

## El `sql` no compone fragmentos

En `_partidos-lista.js` la lista de columnas está repetida en las tres
consultas. No es descuido: el `sql` de `@vercel/postgres` convierte cada `${}`
en un parámetro, así que una constante con el trozo de SELECT dentro no
pegaría texto, pasaría una cadena como valor y rompería la consulta. Para
componer hay que bajar a `sql.query(texto, valores)`, que sólo se usa en
`api/_partidos-cron.js` y por un motivo que su nota explica
(`ai_context/recordatorios_y_cron.md`).

## Desde el PC el mensaje se copia, no se manda (2026-11-22)

Los emojis **no llegan a WhatsApp desde Windows por ninguna vía automática**.
Comprobado con el mismo chat abierto en el mismo WhatsApp: el mensaje mandado
desde el móvil pinta los seis emojis y el mandado desde el PC los pinta como
rombos. Y no es el traspaso a la aplicación: la propia página de
`api.whatsapp.com` a la que redirige `wa.me` ya los enseña rotos, antes de
entregar nada.

Así que `compartir` se bifurca por dispositivo:

| Dónde | Qué hace | Por qué |
| --- | --- | --- |
| Móvil | `navigator.share` | La hoja del sistema lleva al grupo, y los emojis llegan |
| Escritorio | Copia al portapapeles y avisa | Pegado va por el camino de un mensaje escrito y se ve bien |

Dos detalles que cuestan de encontrar:

- **`navigator.clipboard.writeText` no basta.** Se niega en cuanto el
  documento no tiene el foco, y entonces hace falta el `<textarea>` oculto
  con `document.execCommand('copy')`, que está obsoleto y es el que funciona.
  Con los dos puestos, el respaldo final sigue siendo `wa.me`: con los emojis
  rotos, pero con algo.
- **El botón cambia de texto**, no sólo de comportamiento: en escritorio dice
  «Copiar para WhatsApp». Un botón que dice «Compartir por WhatsApp» y lo que
  hace es copiar promete lo que no hace.

`navigator.share` existe también en Edge y Chrome de Windows, pero lo que abre
es la hoja del sistema, donde WhatsApp no aparece aunque esté instalado. Y
como la promesa se resuelve bien, el respaldo no llegaba a correr nunca.

## `/partidos-abiertos`: compartir cualquiera, y filtro por sitio (2026-12-03)

Hasta aquí esa pantalla no compartía: se pensó que lo que se comparte es un
partido tuyo. Silvia pidió lo contrario el 2026-12-02 —pasar al grupo un
partido al que le falta gente aunque no juegues ni lo organices— y Adrián lo
quiso **debajo** de la acción de la tarjeta («Apuntarme» o «Avísame si queda
plaza»). El servidor no cambió: `uno` ya devolvía cualquier partido a quien
tenga ficha. El mensaje sale sin cabecera, porque nadie se ha movido.

Pidió también filtrar completos y con sitio. Son las mismas pestañas que
«Por jugar / Jugados» de `/partidos`: `.vt-segmentos`, las dos siempre, con
su cuenta, y siempre una elegida, de entrada «Con sitio». Primero salieron
como `.vt-filtros`, pastillas sueltas, y Adrián las rechazó porque no se
parecían a los segmentos del resto de la app; con ellas cambió también
`/partidos`, que las tenía así desde el 2026-11-30. El dato es `libres`, el
mismo que pinta «Completo» en la tarjeta. El subtítulo decía «y aún tienen
sitio» y enseñaba completos; ahora dice lo que hace la consulta: los del
grupo en los que no estás.

Ese mismo día quedó igual en las tres pantallas el partido completo en el
que no tengo plaza: botón de esperar (o de salir de la espera) y debajo el
de compartir, con la nota «Te avisamos si queda plaza» si ya espero. Antes
`/partido` ponía compartir arriba y la espera como enlace, `/partidos` una
fila de texto sin compartir, y `/partidos-abiertos` botones. Las piezas
están en `vtPartido.botonEspera` y `vtCompartirPartido.boton`, para que no
vuelvan a separarse (catálogo, fila «Partido completo y sin plaza mía»).

Desde el 2026-12-06 el servidor exige lo mismo que pinta el botón: solo se
espera plaza en un partido **lleno** y **de tu nivel** (`esperarme` en
`api/partidos.js`). Con hueco libre respondía que sí y el aviso nunca
llegaba, porque «ha quedado una plaza» solo sale al vaciarse una de un
partido completo; y sin el filtro de nivel se avisaba de una plaza que
luego `apuntarme` negaba. Ahora contesta `not_full` («apúntate») o
`bad_level` con el mismo texto que al apuntarse.

Desde el 2026-12-28 **los que juegan saben quién espera**, para que nadie se
sienta obligado a ir si le surge algo (Adrián). Al entrar alguien en la lista
les llega un aviso con su push (`avisarEnEspera`, evento `espera`), una vez
por persona: salir y volver a entrar no manda otro. Y la tarjeta dice «En
lista de espera: …» con los nombres por orden de llegada. Los nombres
(`esperando`, `conEspera` en `api/_partidos-lista.js`) solo salen del servidor
para quien juega o lo organiza; quien espera lo sabe, se lo dice la nota. Se
llama «lista de espera» y no «reserva» porque en la app la reserva es la de la
pista. Igual en los amistosos.

Desde el mismo día, **quien espera se entera de que el partido cambia de hora,
de duración o de sitio** (Adrián): con otros quizá ya no le venga bien. Le
llega el mismo «ha cambiado el partido del …» que a los que juegan, sin la
frase del calendario (`avisarCambio` en `api/_partidos-editar.js`, una sola
para ranking y amistosos), y sigue en «Ahora» mientras espere. Un cambio sólo
de tipo no se le avisa. Si en la misma edición queda una plaza, recibe sólo el
de la plaza, que ya lleva la hora y el sitio nuevos.

Entrar o salir de la espera comparte `vtPartido.cambiarEspera` en las tres
pantallas. Después de recargar se muestra un rechazo en la nota de la
tarjeta. Si la recarga la ha sacado de la lista, se muestra en el diálogo
común para que el motivo siga visible.
