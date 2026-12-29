# AI context

Contexto persistente para agentes que trabajan en `viboras-team-vercel`. Recoge
las trampas que leer el código no enseña: decisiones deliberadas que parecen
errores, duplicaciones que no se ven desde un fichero, y cosas que viven en
Vercel o en Neon y no en el repositorio.

**Este índice está completo y hay una guarda que lo exige**
(`node tools/ai-context-index.mjs`). Al añadir una nota, añadir aquí su línea.
Un índice a medias es peor que ninguno: quien lo lea creerá que ya ha visto lo
que hay.

`AGENTS.md`, en la raíz, contiene el flujo de trabajo y de verificación.

## Leer siempre

- `reglas_de_trabajo.md`: **antes de empezar cualquier tarea**. Las reglas de
  lógica (dónde va cada cosa, el patrón del API, la base, fechas de Madrid, las
  copias que hay que cambiar a la vez) y las visuales (los cinco estados de una
  pantalla, medidas, textos, accesibilidad, añadir una pantalla), y la lista de
  repaso de antes de entregar.

## El código

- `pantalla_de_administracion.md`: rutas de jugadores, torneos y buzón, y
  cómo se reutiliza el buscador en listas y selectores.

- `tamano_del_codigo_y_trinquete.md`: los techos de 60 líneas por función y 600
  de JavaScript por fichero, por qué en un `.html` se mide el JavaScript y no el
  total, cómo el baseline perdona lo que ya existía y sólo encoge, y qué no ve
  la guarda.

- `catalogo_de_componentes.md`: **leer antes de cualquier cambio que se vea**,
  también un mensaje, un aviso o un estado, no sólo al maquetar. Un índice
  por necesidad, las parejas que se confunden (toast o nota, segmentos o
  filtros, badge o chip…), y por cada pieza para qué se usa, para qué no y una
  pantalla de ejemplo; qué fichero cargar, marcado para copiar y lo que queda
  pendiente de unificar.
- `catalogo_historial.md`: por qué cada pieza del catálogo es como es, con sus
  fechas y medidas. Se lee antes de cambiar o quitar una pieza, no para elegirla.

- `sistema_visual_viper_strike.md`: `theme.css` es la única copia de los
  tokens del tema oscuro y por qué no se tomaron de las maquetas, que se
  contradicen entre sí; qué trae la exportación de Stitch que se descartó a
  propósito —una barra lateral inventada en inglés— y qué páginas se quedaron
  sin maqueta; y la pantalla de bienvenida: el vídeo del grupo recortado, por
  qué se cierra si no arranca en 1,5 s y por qué `sw.js` deja pasar los
  `Range`.
- `barra_de_navegacion.md`: la barra de pestañas inferior de las veinte
  páginas; por qué el marcado vive en `vt-nav.js` y el hueco en el `body` de
  `theme.css`, a dónde lleva cada pestaña y en qué páginas se enciende, por qué
  cuatro páginas no encienden ninguna y por qué no se portó el punto de avisos
  del buzón.
- `transicion_entre_pantallas.md`: el fundido al cambiar de pantalla, hoy tres
  reglas de CSS y ningún JavaScript; por qué duró un día el fundido a mano que
  iba al color del fondo, qué se gana (funde también los saltos con
  `window.location`), qué se paga (en Firefox no hay fundido) y por qué con el
  panel del navegador oculto no ocurre ninguna transición. Y por qué «Atrás» y
  los segmentos que cambian de pantalla siguen visibles mientras carga.
- `pantalla_de_carga.md`: el velo no se quita hasta que está pintado todo,
  cálculos incluidos; por qué lo que la tarea de arranque no espera aparece
  después y se ve como un flashazo, y cómo se mide en milisegundos. Todo
  `await` al servidor lleva su cargando, y por qué al volver con el gesto del
  móvil la pantalla salía con los datos de antes.
- `boton_atras_y_parametro_volver.md`: sin router, el botón de atrás va a donde
  diga su `onclick`, y escribir `/` deja de valer en cuanto una pantalla tiene
  dos entradas; la convención `?volver=` y su regla contra el redirect abierto,
  por qué `history.back()` no sirve en una pestaña abierta con `target="_blank"`
  y por qué la etiqueta «Volver al inicio» tiene que cambiar con ella. Y cómo
  los filtros de una pantalla sobreviven a «Atrás»: en su URL
  (`vt-estado-url.js`) y el referrer en `vt-volver.js`.

## El rating

- `motor_de_rating_duplicado.md`: el motor Glicko estaba implementado tres
  veces y desde el 2026-10-31 vive en `vt-glicko.js`; qué se quedó en cada
  página (el bucle de días), cuál era la única diferencia escondida, por qué
  en `players.html` los nombres van con `let`, y cómo /players reparte el
  cambio del día entre sus partidos sin tocar el motor. También describe los
  días civiles de la gráfica y cómo se limpia al abrir un mes sin datos.
- `valoraciones_y_avisos.md`: valorar a los compañeros tras un partido
  (ambiente y nivel), cómo los votos de nivel mueven el RD sin tocar el motor
  por dentro, quién puede editar un resultado y el aviso a los demás, y por
  qué sus tablas no están en `ensureSchema()`.
- `calificacion_de_estrellas.md`: la calificación de 1 a 5 del perfil no se
  vota, se calcula con las opiniones de ambiente y la fiabilidad del ranking
  (el RD del motor); por qué la proporción de opiniones a secas daba un 5,0 a
  todo el grupo, por qué se calcula en el navegador y en dos mitades, y qué
  fiabilidad inventada se quitó de en medio.
- `ranking_tres_categorias.md`: `/ranking` son tres clasificaciones
  —Actividad, Fair play y Revelación—; qué puntúa cada una, por qué un torneo
  vale un punto y no sus partidos, por qué el periodo está escrito a mano y
  nadie lo reinicia, y por qué la columna «Ligas» del sistema anterior siempre
  fue cero.
- `los_torneos_no_puntuan_para_el_rating.md`: un partido de torneo no da rating
  ni mueve la fiabilidad; qué movía antes (24 de 42 jugadores, hasta 125
  puntos), por qué el filtro está en `calcularRatings` y no al pedir los
  partidos, por qué `/players` tiene el suyo, y cómo se sacaron los votos de
  nivel de los torneos.
- `rating_en_el_servidor.md`: el rating, que sólo existía mientras una
  pantalla lo calculaba, ahora también se guarda; cómo el servidor corre el
  MISMO motor en un `vm` sin que haya un segundo motor, las tres cosas que
  hacen que el número coincida con el de `/rating` y es fácil romper, y el
  filtro de nivel de los partidos.
- `rating_de_partida.md`: las altas nuevas arrancan en el rating de su nivel BK
  (Entreno en 2000,01, no 2000), sólo si no tenían partidos, y por qué un alta
  sin partidos no sale en `/rating` por defecto.
- `categorias_de_rating.md`: las cuatro categorías, a qué categoría pertenece un
  límite exacto y por qué una categoría nueva sin su CSS no falla, sólo se ve
  gris.
- `tabla_de_rating_en_movil.md`: por qué la tabla lleva `table-layout: fixed`,
  qué hace la media query de 560 px y cómo se mide un desborde en el DOM en vez
  de mirarlo a ojo. También por qué `/statistics` se desplaza de lado con el
  nombre fijo y cómo se ordenan sus columnas sin perder el foco.
- `exportar_jugadores.md`: el Excel de jugadores de los administradores, por
  qué sale de `/rating`, a qué fecha calcula el rating y cómo el filtro del
  panel saca sus estados del API. También cómo `excel-export.js`
  escribe los `.xlsx` sin librerías, que usan las dos descargas de la app.
- `exportar_encuestas_desde_el_escritorio.md`: la carpeta `exportar-encuestas/`,
  que saca a Excel y CSV quién votó a quién en cada partido y se le puede dar a
  alguien para que la ejecute en su ordenador; el protocolo de Postgres a mano
  que la deja sin dependencias, cómo se ata a sólo lectura, por qué 210 filas son 171 opiniones
  y qué no lleva (el rating no está en la base).

## Datos y base de datos

- `esquema_duplicado_y_desfasado.md`: el esquema está escrito en `api/_db.js` y
  en `scripts/schema.sql`, sólo el primero se ejecuta, y el segundo rechaza
  datos que ya existen en producción.
- `neon_en_produccion.md` (histórico, hasta 2026-12-10): por qué tenía que ser
  Neon y no otro Postgres, el
  prefijo de variables que no se rellena, la región de las funciones y cómo se
  restaura un volcado sin que aborte.
- `cuentas_y_sesiones.md`: la app entera va detrás de la sesión desde el
  2026-10-16, con correo o con Google; qué está cerrado y qué no, por qué el
  redirect del navegador no es la cerradura, por qué las tablas no están en
  `ensureSchema()`, cómo un jugador antiguo se enlaza escribiendo su nombre,
  por qué rechazar marca la cuenta y no la borra, por qué `league-admin.js` se partió y qué se quedó dentro, de
  dónde sale el primer administrador, la campanita, y los correos de aprobar,
  restablecer y confirmar (y por qué los enlaces nunca salen de la cabecera Host).
- `marcador_incompleto_se_rechaza.md`: qué cuenta como partido terminado, por
  qué la regla vive sólo en `api/_score.js` y no en las tres páginas que suben
  resultados, por qué los torneos quedan fuera, y qué límite aplican los
  calendarios y el servidor a la fecha del registro manual. Formulario
  compartido de alta y edición, reintento sin duplicados y edición de
  resultados históricos a un set.
- `disponibilidad_quien_la_ve.md`: quién ha votado cada hora sólo lo ve un
  administrador; la restricción está en `getSlots` (`api/read.js`), no en el
  HTML; y por qué `/results`, que dejó de enlazarse desde `/day`, acabó
  borrada. Las casillas de hora y la serialización de guardados simultáneos
  por jugador y día.
- `contar_partidos_de_un_jugador.md`: por qué `count(*)` sobre `matches` da un
  número equivocado: en los torneos las columnas de marcador son juegos y no
  sets, y un partido organizado y sin jugar está ahí con 0-0, que no es NULL.
  Con los números que salían de cada cuenta.
- `pozo_americano.md`: el pozo de `/pozo`, reproducido del Excel del grupo:
  cómo se siembra la primera ronda y cómo se mueven las pistas, por qué el
  desempate pone por delante a quien empezó abajo (y por qué las dos versiones
  de la hoja dicen lo contrario), el empate a juegos que la hoja se quedaba en
  silencio, por qué las rondas no existen hasta que se pueden formar, quién
  puede corregir qué, cómo se confirman las pérdidas sobre una revisión del
  cuadro y cómo Torneos protege la clasificación oficial si
  falla el listado de pozos.
- `torneo_apocalipsis.md`: el Apocalipsis de `/apocalipsis` (parejas fijas,
  dos grupos, semifinales y una jornada final en la que todas juegan por su
  puesto): dónde vive cada pieza, el CHECK de `events.type` y la columna JSONB
  que se añadieron, por qué el calendario de grupos de 4 cuenta en binario,
  cómo se sortean las parejas por mitades, cómo se corrige un resultado sin perder el
  cuadro, por qué cada escritura lleva un número de revisión, y cómo el
  listado lee conjuntamente los partidos de todos los torneos.
- `partidos_de_torneo_no_se_editan_como_sueltos.md`: un partido de pozo es una
  fila de `matches` como las demás, así que `submitResult` y `deleteResult` lo
  alcanzaban y sus cuatro jugadores se saltaban el «lo sube un administrador»;
  cómo se cierra por tipo de evento, qué sigue igual, lo que ninguna guarda
  vigila, y por qué editar `api/` en caliente no basta para probarlo.
- `borrar_un_torneo.md`: el «Borrar torneo» del panel de administración: qué se
  lleva por delante y qué no, por qué sólo los tipos de torneo y sólo
  administradores, por qué los dos `DELETE` van en una sola sentencia contra un
  `ON DELETE RESTRICT`, y por qué el aviso es un `<dialog>` y no un `confirm()`.

## Entorno y despliegue

- `entornos_en_supabase.md`: prod y dev desde el 2026-12-10, dos proyectos de
  Supabase; sus refs, regiones y hosts del pooler (cambian por proyecto), qué
  variables tiene cada entorno en Vercel, qué hay en cada base, en qué se nota
  el cambio respecto a Neon y qué sigue apuntando a Neon.
- `data_api_de_supabase_cerrada.md`: Supabase da por defecto todos los permisos
  de `public` a `anon` y `authenticated`, y aquí no hay RLS; cómo los quita el
  cron (`api/_permisos.js`), por qué una tabla nueva nace cerrada, qué queda
  para el panel y cómo comprobarlo.
- `copia_diaria_de_produccion.md`: el servicio `backup` de Docker que copia prod
  y dev al cierre del día en `backups/diarias`; por qué una copia sólo vale si se
  restaura entera, cuáles borra y cuáles no toca, y qué no cubre (equipo
  apagado, avisar, otro disco).
- `entorno_dev_y_clon_neon.md` (histórico, hasta 2026-12-10): la separación
  obligatoria entre `viboras` +
  Production + Neon `main` y `dev` + Preview + el clon `viboras_dev`; por qué
  `/neondb` no identifica la rama, la trampa de las variables Preview
  heredadas de producción, el incidente donde los overrides listados no se
  aplicaban y la sonda de esquema que demostró el destino real, la auditoría
  reproducible y qué servicios externos siguen compartidos.
- `organizacion_de_carpetas.md`: una carpeta por pantalla dentro de `front/`,
  con `comun/` al lado; por qué la URL no cambió nunca y los 21 rewrites de
  `vercel.json` que lo sostienen; por qué `/index.html` tiene regla propia y
  `sw.js` no se puede mover; los cuatro botones que esto rompió; y qué guardas
  miraban a la raíz y habrían pasado verde vigilando la nada.
- `conexion_postgres_sin_neon.md`: `api/_sql.js` sustituye a `@vercel/postgres`
  desde el 2026-12-10; por qué (Neon cortó por cuota: el cron no dejaba dormir
  la base), qué forma ofrece, la cadena del pooler de Supabase y el TLS.
- `entorno_local_docker_y_proxies_neon.md`: los tres contenedores locales, por
  qué ya no hay proxies de Neon, por qué un fichero
  estático nuevo da 404 hasta reconstruir la imagen; y cómo probar en local los
  flujos destructivos de administración con `tools/admin-flujos-local.mjs`.
- `rama_viboras_es_produccion.md`: qué publica Vercel (todo lo versionado,
  salvo `.vercelignore`) y cómo comprobarlo tras desplegar;
  `viboras` es la rama por defecto y un push
  despliega a producción sin paso intermedio; `master` está obsoleta.

## La app en el móvil

- `service_worker.md`: por qué la estrategia es red primero, por qué `/api`
  queda fuera del service worker, cómo se invalida la caché y cómo se prueba sin
  poder registrarlo en local.
- `iconos_pwa.md`: qué iconos hay y por qué, por qué el maskable va al 72 %, la
  limitación de reescalar desde 256 px, cómo la rama `dev` instala un icono
  violeta sin tocar las veinte páginas —y por qué el manifiesto tuvo que salir
  de la raíz para conseguirlo— y qué mirar cuando Chrome dice «Instalando…» y
  no aparece nada.
- `instalar_la_app.md`: por qué no existe ni puede existir un botón «abrir en
  la app» desde el navegador, qué pide a cambio `handle_links` en el
  manifiesto, la fila que ofrece instalar en la portada, por qué la ausencia
  de `beforeinstallprompt` ya dice que está instalada y por qué en iPhone no
  se ofrece nada —Safari no deja saberlo—, y por qué el manifiesto no recarga
  en caliente en Docker.
- `prioridad_de_avisos.md`: prioridades, agrupación, caducidad y cancelaciones de convocatorias sustituidas.
- `avisos_push.md`: los avisos de la campanita como notificación del móvil, con títulos por tipo;
  qué manda push y desde dónde, por qué la pregunta sale una vez por cuenta y
  dispositivo y el permiso sólo desde un clic, el iPhone sin instalar, las
  variables VAPID de Vercel, la activación verificada con una entrega real, el
  acuse de todos los avisos y el diagnóstico de aceptado/recibido/mostrado/
  pulsado, la herramienta segura para mandarse plantillas en `dev`; y el caso
  de Nothing OS que retenía el trabajo de Chrome por un estado térmico severo
  atascado.

## Lo que escriben los miembros

- `buzon_de_quejas.md`: el buzón de quejas y sugerencias de `/buzon`; por qué
  no es anónimo, por qué «leído» es de cada administrador, por qué el push no
  lleva el texto, el límite de cinco por hora y cómo se corrige y reenvía una
  respuesta.
- `borrado_de_partidos.md`: por qué pueden eliminar un partido sus cuatro
  participantes y los administradores, y cómo la API comprueba la sesión y la
  identidad exacta de la fila antes de borrarla. Cómo se reabre la convocatoria
  o se enlaza a la revancha y qué devuelve el reintento de un lote borrado.
- `recordatorios_y_cron.md`: los seis avisos de un partido convocado y el
  primer cron del proyecto; por qué los de dos horas llevan dos avisos de
  reserva, por qué el aviso de «se abre la reserva» va la tarde antes en los
  partidos de las 10:00 o antes, las tres reglas que evitan mandar
  veinte pushes de golpe, por qué `vercel.json` no tiene `crons`, y por qué
  el reloj no es el `schedule` de GitHub, que corrió cada ocho horas en vez
  de cada cinco minutos. Hoy es el lanzador, con cron-job.org de respaldo.
- `lanzador_del_cron.md`: el servicio `lanzador` de Docker, que mira en la base
  si hay trabajo antes de gastar CPU de Vercel; la vista `cron_pendientes` y de
  dónde salen sus reglas, cómo sabe que el rating está viejo sin fechas y qué
  no ve, por qué se le quita a `anon`, y cómo arrancarlo, actualizarlo y leer
  sus registros en el servidor (sólo con `backup`, sin la web).
- `horario_de_pistas.md`: de lunes a sábado de 8:00 a 22:00 y el domingo de
  9:00 a 19:00, con el partido entero dentro; sus dos copias
  (`api/_horario.js` y `front/comun/vt-horario.js`), dónde se aplica, por qué
  una hora guardada antes se conserva al editar y que no conoce festivos.
- `partidos_previstos.md`: convocar un partido antes de jugarlo; por qué va en
  tabla propia y no en `matches` a 0-0, por qué la fecha es `TIMESTAMPTZ`, por
  qué aquí no se puede crear en el pasado y en el resto de la app sí, de dónde
  salen las tres sedes de Bilbao Kirolak, y por qué la carrera de las plazas la
  arbitra el índice y no el código. Edición y bajas en una sola sentencia y
  cierre desde el guardado por lotes. Cómo Historial conserva el vínculo, cómo
  se recuperan las plazas inactivas y qué acciones comparten las vistas.
- `deuda_empates.md`: **deuda técnica**. «Terminó en empate» hace hoy lo mismo
  que «No se jugó»; qué queda guardado, qué hay que decidir y qué sitios
  tocar el día que un empate tenga valor.
- `anadir_al_calendario.md`: el botón de un partido completo en `/partido`;
  Google Calendar o `.ics` según el móvil, por qué el evento no lleva nombres
  ni se actualiza solo, qué avisos lo recuerdan, y lo que falta por probar en
  un iPhone.
- `amistosos.md`: por qué un amistoso vive entero en sus propias tablas y no
  en `partidos_previstos` ni `matches` (los invitados y el rating que calcula
  el navegador); cambio de tipo en las cuatro situaciones, marcador a medias,
  Historial, subida a mano, invitados con token, contacto y asociación a un
  socio. Por fases, con cuál está hecha.

## Lo que lee el grupo

- `tablon_de_avisos.md`: el tablón de `/tablon`; por qué publicar avisa al
  grupo y editar no, por qué la foto va como data URL dentro de la fila y se
  pide aparte, los tres estados de la foto al editar y cómo «Atrás»
  recupera la categoría al volver desde un aviso personal.
- `comunidad_de_jugadores.md`: el directorio de `/comunidad`; de dónde sale
  cada casilla de la tarjeta, qué tres datos de admin se abrieron al grupo y
  qué no (las horas de `/day`), y por qué no enseña rating ni estrellas.
- `perfil_publico_de_jugador.md`: `/jugador`, el perfil de solo lectura que
  abre la tarjeta de `/comunidad`; qué sale y qué no (contactos y ficha fuera),
  por qué el clic de la tarjeta es JavaScript y no un `::after`, y por qué sus
  `id` tienen que seguir siendo los de `/cuenta`.
- `fotos_de_jugador.md`: la foto del círculo de `/cuenta`, `/jugador` y
  `/comunidad`; por qué va en su propia tabla y no en `players`, por qué se
  sirve en bytes con `&v=` y caché de un año, por qué vive en `api/perfil.js`
  (el cupo de 12 funciones) y qué no hace todavía (moderar, otras pantallas).
- `graficas_de_estadisticas.md`: la pestaña «Gráficas» de `/statistics`,
  imágenes que suben los administradores y se abren con el visor del tablón;
  por qué sus acciones viven en `api/tablon.js` (el cupo de 12 funciones),
  por qué un fichero que cabe se sube sin recodificar, el lote al revés para
  que salga en orden, cómo se reintenta la carga y por qué subir no avisa al grupo.
- `seguir_jugadores.md`: seguir a alguien desde `/comunidad` y recibir un aviso
  cuando abre o entra en un partido al que puedes apuntarte; quién ve los
  seguidores, por qué el aviso no dice cuántas plazas quedan y por qué salir y
  volver a entrar no avisa dos veces.
- `reservar_pista_desde_un_partido.md`: pedir la pista al bot desde
  un partido completo. Hecha la parte de Viboras, falta la de `Scraping`. El
  buzón entre las dos apps, qué petición sigue valiendo y cómo se entera el otro
  que también podía reservarla.
- `app_hermana_de_reservas.md`: el panel de reservas (repositorio `Scraping`)
  entra con estas cuentas leyendo la base de producción; para qué es
  `users.booking_role`, la vista de Administración que da y quita el acceso (y
  por qué no da el de administrador), el usuario `panel_reservas` y qué cambios
  de aquí lo rompen.

---

Actualizar estos documentos cuando cambien invariantes, contratos de datos o
decisiones que costaría volver a deducir. No guardar secretos, cadenas de
conexión ni datos personales del grupo.
