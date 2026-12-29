# Administración y búsqueda

La entrada de la portada lleva a `/administracion`. Se muestra al resolver
`vtMe` como administrador. La ruta también comprueba el rol antes de cargar
listas. Las acciones conservan sus propios permisos en la API.

- **Jugadores y cuentas** presenta la búsqueda por nombre, correo o teléfono y
  cruza la búsqueda con el filtro de estado. Los recuentos se calculan sobre
  las filas de `exportPlayers`. Al abrir una ficha se guarda una entrada del
  historial y se conserva la lista detrás, con sus filtros. Registrar un jugador
  tiene su propia vista.
- **Torneos** enlaza Pozo y Apocalipsis y separa crear, importar CSV y borrar.
  Importar conserva las operaciones de `league-admin.js`. Borrar muestra el
  recuento de partidos de `getTournaments` y pide confirmación.
- **App de reservas** enseña quién puede entrar en la aplicación hermana y da o
  quita el acceso. Ver [[app_hermana_de_reservas]].
- **Buzón** abre directamente Recibidos mediante `?vista=recibidos` para un
  administrador. El formulario público se sigue abriendo en `/buzon`.

Las vistas de Administración comparten un documento y se pueden abrir por URL
con `?vista=`. La página desplaza con el documento, también en móvil. Su ruta
está en `vercel.json`. El servidor de Docker la descubre por la carpeta.

El inicio y las importaciones abren destinos con `.vt-fila-enlace`. El
directorio abre la ficha al tocar la fila y muestra sus votos de ambiente
dentro de la ficha. Las acciones de Pozo y Apocalipsis se agrupan por tipo;
las secciones de torneos e importaciones se apilan hasta 720 px.

`vt-busqueda.js` envuelve campos de búsqueda de listas visibles y conserva el
evento `input` al limpiarlos. Comunidad, el selector de jugadores del Pozo
nuevo y el directorio administrativo usan el mismo campo. Los diálogos de
selección muestran ese buscador cuando tienen más de 20 opciones. Para
autocompletar un jugador en un formulario sigue `vtCombo`.
