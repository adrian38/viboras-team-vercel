# Fotos de jugador

Fecha: 2026-11-30. Pedido por Adrián: «agregar la capacidad de agregar una
foto de avatar».

## Qué hace

En Comunidad y en la ficha de un jugador, tocar el avatar con foto abre el visor compartido con zoom.
Tocar el resto de la tarjeta abre la ficha del jugador. Las iniciales sin
foto siguen la navegación de la tarjeta.

En `/cuenta`, el círculo con lápiz abre la foto con una fila de acciones
«Cámara», «Galería» y «Quitar foto». El visor usa el mismo pellizco de hasta 4×
y arrastre que el tablón. El botón de zoom amplía a 2× o vuelve al encuadre
completo. Tocar la foto no cierra el editor. Si la imagen no está disponible,
`vtDialogo.elegir` presenta las acciones de edición. La pieza es
`.vt-foto-editar` de `theme.css`. La foto sale encima del círculo de
iniciales en estas pantallas:

| Pantalla | Círculo | De dónde sale la versión |
| --- | --- | --- |
| `/cuenta` | `#pInicial`, y los pequeños de compañero y rival | `api/perfil.js` (`cuenta.foto`, `companero.foto`, `rival.foto`) |
| `/jugador` | `#pInicial`, compañero y rival | `api/perfil.js?action=jugador` |
| `/comunidad` | `.vt-inicial` de cada tarjeta | `api/read.js?action=getComunidad` |
| `/partido`, `/partidos`, `/partidos-abiertos` | La plaza de cada jugador, también la propuesta «sin guardar» (desde el 2026-12-28) | `api/partidos.js`: `plazas[].foto`, `yoFoto` y `elegidos[].foto`, con `conFotos()` de `api/_foto.js` |

Las iniciales siguen debajo: si la imagen no llega, se ven ellas. Sin
jugador asignado (cuenta sin enlazar) el círculo queda inerte y sin lápiz,
porque la foto cuelga de `players.id` y no habría dónde guardarla.

**Dos `<input type=file>`, no uno.** En Android, el de sólo
`accept="image/*"` abre el selector de fotos del sistema, que **no ofrece la
cámara**: Adrián lo vio en su móvil el 2026-11-30, con sólo la galería. El
otro lleva `capture="user"` y abre la cámara directamente, en frontal, que es
la de un avatar. En el ordenador `capture` no hace nada y los dos abren el
explorador de ficheros.

El selector se abre con `.click()` desde la acción del visor, o tras
resolver la respuesta del diálogo de edición dentro del mismo toque. Así
se conserva la activación de usuario que exige el navegador.
Si algún día el diálogo esperase algo más (una petición), el selector dejaría
de abrirse en Safari sin dar error.

## Por qué así

- **En la base, como data URL**, igual que las fotos del tablón: el proyecto
  no tiene almacenamiento de ficheros ([[tablon_de_avisos]]). Si algún día
  hay Blob, cambian `guardarFoto` y `servirFoto` de `api/_foto.js` y nada más.
- **En tabla propia, `player_photos`**, y no en una columna de `players`: así
  ningún `SELECT` de jugadores arrastra el base64. Se crea en
  `ensureFotoSchema()`, fuera de `ensureSchema()`, que está en el techo de
  tamaño ([[tamano_del_codigo_y_trinquete]]). `ON DELETE CASCADE` con
  `players`.
- **Las listas llevan sólo la versión** (`updated_at` en milisegundos, o
  `null`), y cada `<img>` pide la imagen a
  `/api/perfil?action=foto&id=N&v=<versión>`. El servidor la devuelve **en
  bytes**, con su `content-type`, y con `&v=` la marca
  `private, max-age=31536000, immutable`: la URL cambia cuando cambia la
  foto, así que el navegador la guarda un año sin volver a preguntar.
  `/comunidad` con cuarenta jugadores no baja cuarenta fotos en cada visita.
- **La cookie de sesión viaja sola** con el `<img>` (mismo origen), así que
  la foto sólo la ve quien ha entrado, como el resto del perfil.
- **En `api/perfil.js` y no en una función nueva**: Vercel Hobby admite 12
  funciones y ya hay 12. `action=foto` por GET es la imagen; por POST, la
  propia (`{ foto: dataURL }` la pone, `{ foto: '' }` la quita).
- **La página recorta y reduce antes de subir** (`vtFoto.preparar`, en
  `front/comun/vt-foto.js`): el centro de la foto, cuadrado, a 384 px y en
  JPEG. El círculo recorta igual (`object-fit:cover`), así que lo que se ve es
  lo que se sube. 384 px cubre el círculo de 56 px en pantallas de densidad 3
  con margen. El tope del servidor, `FOTO_MAXIMA` (300 000 caracteres), es la
  red; si cambia, cambia `SUBIDA_MAXIMA` en `vt-foto.js`.
- **`vtFoto.pintar()` va siempre después de escribir las iniciales**:
  `innerText` borra los hijos, `<img>` incluido.

## Lo que no hace todavía

- **No hay moderación.** Un administrador no puede quitar la foto de otro
  desde la app; hoy sería un `DELETE FROM player_photos WHERE player_id = N`
  a mano.
- **Sin foto en `/valorar`, `/ranking` y `/rating`**, que listan jugadores
  sólo por su nombre.
- **La página pública `/amistoso` no la enseña, a propósito**: quien la abre
  no tiene sesión, y `vistaDe()` (`api/_invitados-api.js`) no manda ni la foto
  ni el id de los socios.
- **Al clonar `viboras_dev` en local**, `player_photos` va en la lista de
  tablas de `CLAUDE.md`.

Relacionado: [[comunidad_de_jugadores]], [[perfil_publico_de_jugador]],
[[catalogo_de_componentes]].
