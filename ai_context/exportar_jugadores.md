# Exportar jugadores (y las descargas a Excel)

Desde el 2026-10-17, `/rating` tiene un botón «Exportar jugadores» que
descarga `jugadores-AAAA-MM-DD.xlsx`. Lleva el rating, la fiabilidad, la
categoría y los partidos jugados de cada jugador, más su cuenta y lo que
rellenó en la inscripción (nivel BK y demás). Las piezas:

| Fichero | Qué hace |
| --- | --- |
| `api/read.js`, `exportPlayers` | Jugadores y cuentas, **sólo admin** (`exigirAdmin`: 401 sin sesión, 403 si no es admin). |
| `rating-export.js` | Enseña el botón a los admin, cruza los datos con los ratings y descarga el fichero. |

## Por qué en `/rating` y no en el panel de `/cuenta`

El rating **no está en la base**: lo calcula el navegador, y cada página tiene
su copia del motor ([[motor_de_rating_duplicado]]). Exportar desde `/cuenta`
obligaría a meter una cuarta. `rating-export.js` usa las funciones de
`rating.html`: `calculateEngineRatings`, `filterMatchesForCutoff`,
`getFiabilidadConfig` y `TIER_DEFINITIONS`. Las dos últimas salieron de dentro
de `renderTable` para eso: los cortes de categoría siguen en un solo sitio
([[categorias_de_rating]]).

El botón oculto es comodidad. Quien protege los datos es el 403 del servidor.

## El rating es el de la fecha más reciente, sin filtros

Se calcula al **máximo del calendario**, que es la fecha que enseña la tabla al
abrir, con todos los jugadores, sin fijarse en la fiabilidad mínima. No vale
`'latest'`: `calculateEngineRatings` lo toma por fecha y devuelve a todos 1500.
Pasó en la primera versión. Aunque el administrador mire un día anterior, la
exportación sigue usando el máximo y no hereda ese filtro de la pantalla.

Comprobado el 2026-10-17 en local: los 68 jugadores de la tabla («Incluir no
activos», fiabilidad «Cualquiera») coinciden en rating y categoría con la exportación.
Los demás no tienen rating porque no tienen partidos: altas pendientes,
cuentas sin jugador y jugadores de baja que nunca jugaron.

## Filas y estados

Una fila por cuenta, más una por cada jugador sin cuenta. La columna `estado`:

| Estado | Cuándo |
| --- | --- |
| Rechazado | Cuenta rechazada por un administrador. Gana sobre lo demás. La columna «Rechazada» lleva la fecha. |
| Invitado | `active = false` y `invitado = true`: alguien de fuera del grupo que jugó un torneo ([[torneo_apocalipsis]]). Nunca fue del grupo, así que no es una baja. |
| De baja | El jugador tiene `active = false`. |
| Activo / Pendiente / Bloqueado | El `status` de la cuenta. |
| Sin cuenta | Jugador sin ninguna cuenta (o sólo con una rechazada): los antiguos piratas que aún no se han registrado. |

**«Rechazado» existe desde el 2026-10-17**, cuando rechazar pasó a marcar la
cuenta en vez de borrarla ([[cuentas_y_sesiones]]). Las rechazadas antes se
borraron y no salen. Un rechazado que reclamaba un jugador no le cuenta como
cuenta: el jugador sale además en su propia fila, como «Sin cuenta».

Un jugador puede salir dos veces: su cuenta activa y otra pendiente que
reclama el mismo nombre. Es lo que hay en la base.

## La pantalla «Jugadores» del panel lee la misma lista

**Jugadores y cuentas** vive en `/administracion?vista=jugadores`. «Nuevo
jugador» abre su formulario de registro en otra vista. La lista la pinta
`front/pantallas/administracion/admin-jugadores.js` con
`exportPlayers`; por eso las filas llevan `userId`, `playerId`,
`playerActive` y `status`, y la respuesta trae `inscripcion`: las preguntas y
los textos de sus opciones, que salen de `describirInscripcion()` en
`api/_inscripcion.js`. Todo lo pidió Adrián:

- **Todas las cuentas, rechazadas incluidas**, con el estado en color: verde
  activo, amarillo pendiente, rojo rechazado, gris de baja o sin cuenta.
- **Buscador** por nombre, correo, nombre completo o teléfono, y **filtro por
  estado** que sólo ofrece los estados que hay en los datos, con cuántos.
- **«Bloqueado» sólo aparece si alguna fila tiene ese estado.** En el clon
  de dev sí hay cuentas bloqueadas. El desplegable sale de los estados que
  devuelve `exportPlayers`; la paleta de los distintivos sólo les da color.
  La edición enseña ese estado en lectura, igual que antes.

**«Editar» abre su propia pantalla** (en la primera versión se desplegaba
dentro de la fila y era incómodo), con todos los datos, y guarda con
`/api/write?action=updatePlayer`, sólo de admin:

- **Jugador** (si hay ficha): el nombre en las tablas y «En activo» o «Dado
  de baja». Al renombrar se rechaza un nombre que choque con otro jugador sin
  mayúsculas, tildes ni espacios de más. `claveDeNombre` y
  `jugadorConEseNombre` viven en `api/_db.js` desde el 2026-12-28 y las usan
  los cuatro sitios que crean o renombran una ficha: el alta de una cuenta,
  esta edición, el alta de Administración y el invitado del Apocalipsis. Los
  dos últimos comparaban letra a letra y dejaban crear «Adrian C» junto a
  «Adrián C».
  **Al darlo de baja** (`api/_baja.js`, Adrián, 2026-12-28) sale de los
  partidos que no han empezado, de las listas de espera y de los Apocalipsis
  sin empezar. Ver [[partidos_previstos]]. Reactivarlo no se lo devuelve.
  **La ficha y la cuenta se comprueban las dos antes de guardar ninguna**
  (`fichaEditada` y `cuentaEditada`, 2026-12-28): un teléfono repetido dejaba
  al jugador de baja con sus plazas puestas y la pantalla en «No se pudo
  guardar».
- **Cuenta**: **estado** y **tipo de usuario** editables; correo, nombre que
  pidió (si no tiene ficha), correo confirmado y fechas, sólo para ver.
  Nadie cambia el estado ni el tipo de su propia cuenta: un admin podría
  quedarse fuera (la pantalla lo enseña sin desplegable y el servidor lo
  rechaza igual).
  - **El estado se edita desde el 2026-10-18** (lo pidió Adrián; antes sólo se
    veía). Pendiente → Activo o Rechazado; Activo → Pendiente; Rechazado →
    Pendiente o Activo. **Activo → Rechazado no se ofrece**: rechazar es
    negar el alta y manda «Tu solicitud no ha sido aprobada»; a un activo se
    le devuelve a Pendiente.
  - **Aprobar y rechazar no se duplicaron**: la pantalla llama a
    `approveUser` y `rejectUser` de `auth.js`, igual que `/cuenta`, y eso crea
    la ficha, comprueba que el jugador esté libre y en activo, fija el rating
    de partida y manda el correo. El tipo elegido es el que se da al aprobar.
    Rechazado → Activo pasa antes por Pendiente.
  - **Volver a Pendiente** es lo único nuevo en el servidor
    (`volverAPendiente`, en `write.js`, vía `updatePlayer` con
    `status: 'pending'`): cierra sus sesiones, borra las fechas de aprobado y
    rechazado y conserva la ficha. No manda correo.
  - Primero se guarda el resto del formulario y después el estado: si se
    reactiva la ficha y se aprueba a la vez, la aprobación ya la ve en activo.
    Si la aprobación falla, lo demás queda guardado y sale el motivo.
- **Inscripción**: las ocho respuestas, editables, con las mismas reglas que
  el alta (`validarInscripcion`, todas obligatorias) y un teléfono que no
  esté en otra cuenta (`telefonoLibre`, sin contar la propia). Si están todas
  vacías, como en las cuentas anteriores al formulario, no se manda nada.

Sustituye al botón «Eliminar», que daba de baja: ahora eso es «Dado de baja»
dentro de Editar. `deleteName` sigue en `write.js`, sin nadie que lo llame.
Los textos de las opciones están en tres sitios: `inscripcion.html`,
`cuenta.html` (`TEXTO_INSCRIPCION`) y `api/_inscripcion.js`.

## Es un Excel, y lo escribe `excel-export.js`

Desde el 2026-10-17 las dos descargas de la app son `.xlsx`: esta y
«Descargar resultados» de `/history` y, desde el 2026-12-28, el de
`/tournaments`. Las tres fueron CSV con `;` y BOM. Las tres usan `vtExcel.descargar(fichero, hoja, filas)` de `excel-export.js`.

**Sin librerías.** Un `.xlsx` es un zip con seis XML. `excel-export.js` lo
escribe a mano, sin comprimir (zip *store*, con su CRC32). Una librería como
SheetJS ocuparía cientos de KB y vendría de un CDN ajeno.

Lo que hace por su cuenta:

- **Un número de JavaScript sale como número**, y cualquier otra cosa como
  texto. Por eso `rating-export.js` pasa el rating como `Number` (con formato
  `0.00`) y `history.html` convierte los juegos, que el API manda como texto.
- **El texto nunca es fórmula** (`inlineStr`). Un nombre que empiece por `=`
  sale tal cual y no se ejecuta, así que ya no hace falta el `'` delante que
  llevaba el CSV.
- Cabecera en negrita, fija al desplazarse y con filtros. Anchos de columna
  según el contenido, con un tope de 50.

Comprobado el 2026-10-17: un fichero generado con tildes, `<&>`, comillas,
`=HYPERLINK(…)` y celdas vacías se abre con openpyxl sin avisos. Las descargas
reales, leídas en el navegador, coinciden con la tabla (73 jugadores) y con
`getResults` (35 partidos). **Excel de escritorio no se ha probado**: no hay
uno en el equipo donde se hizo.

Las respuestas de la inscripción van con sus **códigos** (`avanzado`,
`tardes-findes`), no con los textos de la página: esos textos están copiados
en `cuenta.html` y no hacía falta una tercera copia.
