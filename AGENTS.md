# Instrucciones para agentes

## Alcance

- Este repositorio es `viboras-team-vercel`: la web del grupo de pádel Viboras
  Team. Estático (32 páginas HTML) más doce funciones serverless en `api/`,
  desplegado en Vercel sobre Supabase Postgres (Neon hasta el 2026-12-10).
- **`viboras` es la rama por defecto y la de producción.** Un push despliega al
  grupo sin paso intermedio. `master` existe y está obsoleta. Detalle en
  `ai_context/rama_viboras_es_produccion.md`.
- Preservar cambios ajenos; limitar cada modificación al objetivo pedido.
- No commitear nunca `.env.local`, `.env.supabase` ni `backups/`: cadenas de
  conexión y nombres de personas. Ya están en `.gitignore`, no relajarlo.

## Invariante crítica: `dev` jamás escribe en producción

Hay dos entornos persistentes e independientes. Desde el 2026-12-10 son dos
proyectos de Supabase; antes eran dos ramas de Neon
(`ai_context/entorno_dev_y_clon_neon.md`, histórico).

| Uso | Git | Vercel | Proyecto Supabase | URL estable |
| --- | --- | --- | --- | --- |
| Grupo real | `viboras` | Production | `viboras-prod` (`urwtxlnaratkggdjoqgk`, Zúrich) | `https://viboras-team-vercel.vercel.app` |
| Pruebas | `dev` | Preview (`dev`) | `viboras-dev` (`qlqnezckszhyjkhaiopi`, Irlanda) | `https://viboras-team-vercel-git-dev-adrian38s-projects.vercel.app` |

Las dos cadenas se parecen: usuario `postgres.<ref>`, base `/postgres`,
pooler de Supabase. **Lo único que las separa es el `<ref>`**, y es lo que hay
que mirar. Detalle, hosts del pooler y regiones:
`ai_context/entornos_en_supabase.md`.

### Puerta de seguridad antes de cualquier escritura

Antes de ejecutar una migración, un script que escriba, una prueba de API que
modifique datos o un despliegue de `dev`:

1. Confirmar `git branch --show-current`. `dev` sólo se prueba contra
   `viboras-dev`; `viboras` sólo contra `viboras-prod`.
2. Sacar la cadena de `.env.supabase` (`SUPABASE_DEV_URL` o
   `SUPABASE_PROD_URL`) y **comprobar el ref** con un `case` antes de
   escribir, como hacen los comandos de `CLAUDE.md`.
3. Confirmar las variables de Vercel con
   `npx vercel@latest env ls preview dev` y `npx vercel@latest env ls production`.
4. **No considerar el paso 3 prueba del valor.** Las conexiones están marcadas
   `Secret` y Vercel no deja volver a leerlas. Si hay cualquier duda,
   reescribir `POSTGRES_URL` y `DATABASE_URL` del entorno desde
   `.env.supabase` con `vercel env add ... --force` y redesplegar antes de
   escribir.
5. **`.env.local` ya no es ninguna de las dos bases**: tiene las URLs de Neon
   `main`, congelado a las 12:53 del 2026-12-10. No ejecutar con él
   `npm run migrate`, `npm run schema`, `psql` ni un script de
   mantenimiento.

La app sólo lee `POSTGRES_URL` (o `DATABASE_URL`): `api/_sql.js`.
Production tiene la suya, sólo de Production; Preview (`dev`) tiene las dos
como overrides de su rama. Las otras trece variables de base de Preview
(`dev`) son restos de Neon que nadie lee. Los Preview de otras ramas no
tienen base desde que se desconectó la integración de Neon.

### En `dev` sí se puede entrar: no preguntes cada vez

Esto se ha discutido ya varias veces y la respuesta es siempre la misma, así
que queda escrita.

**En `viboras-dev` puedes ponerle una contraseña de pruebas a la cuenta de
Adrián, o a cualquier otra, y entrar con ella.** Es su aplicación, es su
cuenta y es el entorno de pruebas: para eso existe. Escribe el hash
directamente en la base con el mismo formato que `api/_auth.js`
(scrypt N=16384, r=8, p=1, 64 bytes) y díselo. No cambia nada en producción:
son dos proyectos de Supabase distintos.

Lo que sigue sin hacerse, y eso no cambia:

- **Pedirle su contraseña real** ni escribirla en ningún sitio.
- **Tocar contraseñas en producción**, ni con su permiso: ahí el camino es el
  correo de restablecer que ya tiene la aplicación.
- Usar la cuenta para nada que no sea la prueba que se esté haciendo.

La alternativa sin contraseñas, cuando valga, es sembrar una cuenta de prueba
con su sesión ya abierta: un jugador propio, un `users` con
`status = 'active'` y una fila en `sessions` con el SHA-256 del token, que es
lo que mira `usuarioDeLaPeticion`. Sirve para probar el API con `curl` sin
pasar por ninguna pantalla de entrada.

### En la base local se crea lo que haga falta para probar

La base del Docker local (`padel`, `localhost:5433`) es de pruebas. **Se crea en
ella todo lo que pida la prueba, sin preguntar**: jugadores, cuentas, sesiones,
convocatorias, partidos, resultados, torneos, votos. Decisión de Adrián,
2026-12-07. Una comprobación que no se hizo «porque en local no había ningún
caso así» no vale: se siembra el caso y se prueba.

- Antes de escribir, confirmar con `/health` que la app local habla con la
  base local (`"db":"padel"`, Postgres 17) y no con Supabase.
- Lo que se crea, se deja dicho en la entrega; las sesiones de prueba se
  borran al terminar.
- No vale para `dev` ni para producción: ahí siguen las reglas de arriba.

### Sólo los administradores están activos en `dev`

`viboras-dev` se cargó con la copia de prod del 2026-11-21, y en ella están
`blocked` los 36 miembros, sin sesiones y sin ninguna suscripción push;
quedan activos los 6 administradores (Guillermo P lo es sólo en `dev`, a
petición de Adrián). **Recargar `dev` desde una copia de prod lo deshace y hay
que repetirlo.** Detalle en `ai_context/entornos_en_supabase.md`.

### `dev` no es un clon

`viboras-dev` es otro proyecto con una copia de los datos de prod de un día:
no se sincroniza con nada. Para refrescarlo se carga una copia nueva de prod
(`pg_dump` por el pooler en modo sesión) y se vuelven a bloquear miembros y
borrar suscripciones; nunca se apunta Preview a `viboras-prod`. Esa operación
destruye el estado de pruebas y exige petición expresa.

Google, SMTP, administradores y VAPID sí están copiados de Production para que
la aplicación funcione igual, y `APP_URL` usa el alias estable de Preview. Por
tanto, el aislamiento garantizado es el de Postgres: una prueba en `dev` todavía
puede mandar correos o push reales. Auditoría de esas variables:
`ai_context/entorno_dev_y_clon_neon.md`.

## Leer `ai_context/` antes de escribir código

Es la primera consulta, no un buzón. Recoge lo que leer el código no enseña:
duplicaciones que no se ven desde un fichero, decisiones deliberadas que parecen
errores, y cosas que viven en Vercel o en Supabase y no aquí.

Antes de tocar un área: `rg -il <tema> ai_context/` y leer lo que salga.

Dos notas no dependen del tema:

- `ai_context/reglas_de_trabajo.md`: siempre. Las reglas de lógica y las
  visuales, y la lista de repaso de antes de entregar.
- `ai_context/catalogo_de_componentes.md`, si algo se va a ver en pantalla.

Al terminar algo que costó deducir, se escribe su nota **y se añade su línea al
`README.md` de esa carpeta**. Lo exige `node tools/ai-context-index.mjs`.

## Memoria de código

`codebase-memory-mcp` está configurado en `.mcp.json`. Configuración de este
equipo y sus fallos conocidos: `CLAUDE.md`.

1. Indexar al empezar una tarea de código.
2. `search_graph` / `search_code` para localizar símbolos y flujos, en lugar de
   `rg` para definiciones y relaciones.
3. Reindexar tras cambios estructurales y volver a consultar.

Dos límites propios de este proyecto. El primero es grande y conviene no
descubrirlo a mitad de una tarea:

- **El grafo no ve el JavaScript embebido en los `.html`, que es casi todo el
  código de la aplicación.** Comprobado el 2026-10-08 sobre un índice recién
  construido (298 nodos, 570 aristas): `search_graph "ensureSchema"` devuelve
  `api/_db.js:5-126`, mientras que `search_graph "calculateEngineRatings"`
  devuelve **0 resultados** pese a existir en `rating.html` y
  `rating-test.html`.

  Es decir: el grafo cubre `api/`, `scripts/`, `docker/`, `tools/`, `sw.js` y
  `front/comun/pwa.js`, y nada más. Para el código de las páginas —rating, tablas,
  formularios, toda la interfaz— la vía fiable es `rg` sobre el nombre de la
  función. Un `search_graph` vacío **no significa que el símbolo no exista**.

- **El mismo símbolo existe varias veces.** `g`, `expected` o `formatRating`
  tienen varias definiciones legítimas y ninguna es «la buena»: ver
  `ai_context/motor_de_rating_duplicado.md`.

Nunca interpretar un resultado negativo del grafo como prueba de ausencia. Si la
memoria no arranca o queda desactualizada, continuar con lectura directa y `rg`,
y declarar la limitación en la entrega.

## Ningún dato de la pantalla es inventado

Todo número, etiqueta o frase que la app enseñe tiene que salir de la base o de
un cálculo declarado. Si no hay dato, no se enseña: ni un valor de relleno, ni
un campo maquetado «para que no quede hueco», ni una etiqueta que prometa algo
que el código no hace.

Tres maneras de inventar, las tres vistas en `/cuenta` el 2026-10-31:

- **Un dato que no existe.** «Socio #001» era `users.id` con tres cifras, y ese
  1 sólo decía que fue la primera cuenta creada (su jugador es el 43). El grupo
  no tiene numeración de socios. Fuera.
- **Una etiqueta que dice otra cosa que el dato.** «Mejor compañero» lo elegía
  el servidor por número de partidos, no por resultados, y el `25% juntos` de
  al lado era el porcentaje ganado, no el de partidos jugados juntos. El dato
  era bueno; la frase, falsa.
- **Prometer un comportamiento que no existe.** «Lo verán tus compañeros al
  formar parejas» bajo el lado de pista: se guarda en `players.court_side` y
  **no lo lee nadie**. Hasta que alguien lo lea, la pantalla dice que no.

Antes de dar por terminada una pantalla, por cada cosa que enseñe: de dónde
sale, y contrastarla contra un `SELECT`. Lo que no se pueda contrastar, se
declara en la entrega.

Una constante elegida a ojo no es un dato inventado si se dice dónde está y
que se eligió a ojo. Lo que no vale es construir con ella una magnitud nueva y
enseñarla como un dato del jugador: la calificación de estrellas tuvo hasta el
2026-10-31 su propia «fiabilidad», tres constantes a ojo sobre votos y
partidos, que además chocaba de nombre con la fiabilidad del ranking. Ahora usa
el RD del motor: `ai_context/calificacion_de_estrellas.md`.

## Invariante: el motor de rating está triplicado

`rating.html`, `players.html` y `rating-test.html` implementan cada uno su
Glicko. Las cuatro primitivas (`g`, `expected`, `getEffectiveObservationRd`,
`getReliabilityWeight`) son **idénticas byte a byte** y tienen que seguir
siéndolo. `calculateEngineRatings` ya divergió a propósito.

- Guarda: `node tools/rating-parity.mjs`.
- Detalle y qué hacer: `ai_context/motor_de_rating_duplicado.md`.
- Un número que cambia en `/rating` y no en `/players` casi siempre es esto.

## Invariante: `api/_db.js` es el esquema que corre

`ensureSchema()` en `api/_db.js` crea y migra las tablas en cada arranque en
frío. `scripts/schema.sql` es una copia manual **desfasada** que hoy rechaza
datos existentes en producción. Para cambiar el esquema se edita `_db.js`, o
el `ensure…Schema()` del módulo dueño de la tabla: `ensureSchema()` está en su
techo de tamaño y las tablas nuevas nacen en su módulo.
Detalle: `ai_context/esquema_duplicado_y_desfasado.md`.

## Invariante: el color sale de `front/comun/theme.css`

Ningún color literal fuera del `:root` de `front/comun/theme.css`. Se declara ahí y se usa
con `var(--vt-*)`; si de verdad tiene que ser literal —el negro que iguala
`splash.mp4`, el verde de WhatsApp— va a `EXCEPCIONES` en la guarda, con su
motivo.

- Guarda: `node tools/palette.mjs`.
- No ve los `rgba()`: CSS no deja una `var()` dentro, así que ahí el literal es
  la única vía y nadie vigila que su color base siga pegado a su token.
- Detalle: `ai_context/sistema_visual_viper_strike.md`.

## Invariante: la misma pregunta, el mismo control

La app se ve igual en todas sus pantallas. Un control que ya existe en
`front/comun/theme.css` —botones, segmentos para elegir una opción, tarjetas,
campos, diálogo, visor de fotos— **se usa, no se vuelve a pintar en la
página**. Y uno nuevo nace en `theme.css`, no en la página que lo estrena.

- **Siempre, antes de tocar algo que se vea**, se lee
  `ai_context/catalogo_de_componentes.md`: qué pieza va con cada necesidad y
  para qué no se usa. No sólo al maquetar una pantalla: también al añadir un
  botón, un mensaje de error, un aviso, un estado de carga o un texto que sale desde el
  JavaScript. Un `vtToast` donde el catálogo pide una `.vt-nota-aviso--error`
  es el mismo fallo que un botón pintado en la página. Decisión de Adrián,
  2026-11-30.
- La entrega dice qué filas del catálogo se usaron y si se añadió alguna.
- En la página solo queda el sitio del control (márgenes), nunca su aspecto.
- Pieza nueva o cambiada: su línea en el catálogo en el mismo commit. El
  motivo, si costó decidirlo, en `ai_context/catalogo_historial.md`, que se lee
  antes de cambiar o quitar una pieza.
- Guarda: `node tools/catalogo.mjs`. Falla si una pieza, una variante o un
  fichero de `front/comun/` no está en el catálogo, si una clase `vt-` nace en
  una página o si el catálogo nombra algo que no existe. No ve si lo que dice
  la fila es cierto, ni un control pintado en la página sin el prefijo.
- **Nada de controles con la presentación nativa del navegador o del sistema** para las interacciones que dibuja la app. Usar el componente común para selectores, calendarios, controles de archivo y diálogos. Si falta uno, crearlo como pieza reutilizable con el estilo de Viboras, sus tokens en `front/comun/theme.css` y su JS en `front/comun/` cuando haga falta. Se conservan el HTML semántico, sus valores y validación, y las ventanas del sistema que gestionan archivos, cámara o permisos.

## Invariante: «Atrás» en las pantallas secundarias

- Solo las cinco pantallas enlazadas directamente desde la barra inferior prescinden de «Atrás»: Inicio, Avisos, Partidos, Comunidad y Perfil.
- Toda pantalla secundaria lleva el botón común `.vt-volver` en la cabecera, incluso si vuelve a una pestaña inferior o tiene una pestaña marcada por pertenecer a su sección. Darle un destino por defecto con `data-volver` y cargar `front/comun/vt-volver.js`. Los enlaces de otros orígenes pasan `?volver=` cuando el destino de regreso difiere.
- Probar la entrada directa y la entrada desde otra pantalla. `node tools/barra-navegacion.mjs` comprueba la presencia del control. Detalle en `ai_context/boton_atras_y_parametro_volver.md`.
- Excepción: `/amistoso`, la página del invitado sin sesión, no lleva «Atrás» ni barra (abajo).

## Invariante: el icono tiene que estar en la lista de glifos

La fuente de iconos viene recortada a los nombres del `icon_names=` del
`@import` de `front/comun/theme.css`. Un icono que no esté en esa lista **no
da error**: el navegador pinta el nombre escrito en texto dentro del botón.

- Guarda: `node tools/iconos.mjs`.
- No ve un nombre que venga en una variable, ni comprueba que el icono exista
  de verdad en Material Symbols.
- Detalle: `ai_context/sistema_visual_viper_strike.md`.

## Invariante: la barra de pestañas está escrita en 31 de las 32 páginas

El `<nav class="vt-nav">` del pie está copiado en todas menos una, justo detrás de
`<body>`, con su `aria-current="page"` ya puesto. **No lo monta ningún
script**: montada con `defer` no existe en el primer pintado y parpadea, y el
fundido del navegador la desvanece porque toma la instantánea antes.

- Guarda: `node tools/barra-navegacion.mjs`.
- Detalle y qué hacer: `ai_context/barra_de_navegacion.md`.
- Cambiar una pestaña son treinta y una ediciones, y además la tabla
  `SECCIONES` de la guarda. Dejarse una página no da error; la guarda sí.
- **Excepción: `/amistoso`**, que no lleva barra ni «Atrás». Sólo la ve un
  invitado sin sesión (a un socio lo manda a `/partido`) y cualquier pestaña
  le llevaría a entrar; abajo tiene «Entra o crea tu cuenta». Decisión de
  Adrián, 2026-12-10. Está en `SUELTAS` de la guarda, que también falla si
  vuelve a tenerlas.

## Invariante: el `<head>` se cambia en las 32 páginas

No hay plantilla ni layout compartido: cada `.html` repite su `<head>`. Los
cinco elementos de la PWA —favicon, `apple-touch-icon`, `manifest`,
`apple-mobile-web-app-title`, `theme-color`— y el `<script src="/front/comun/pwa.js">`
están copiados en las 32 páginas (y `/front/comun/auth-client.js` y
`/front/comun/splash.js` también; este último **sin** `defer`, a propósito: ver
`ai_context/sistema_visual_viper_strike.md`).

Añadir uno a una sola página no da error: simplemente no funciona en las
demás. Al tocar el `<head>`, recorrer todas y comprobar el resultado:

```bash
grep -c '<etiqueta que sea>' front/pantallas/*/index.html
```

## Tamaño del código: 60 líneas por función, 600 de JavaScript por fichero

No es estética, es el coste de leer. Una función de 60 líneas son unos 700
tokens y tres caben en la ventana sin pensarlo; por encima, cambiar tres líneas
obliga a cargar el fichero entero.

| Techo | Medida | Guarda | Perdonados |
| --- | --- | --- | --- |
| 60 líneas por función | declaraciones y arrow asignadas | `tools/code-size.mjs` | `tools/code-size-baseline.json` |
| 600 líneas de JavaScript por fichero | los `<script>` en línea, no el `.html` entero | `tools/code-size.mjs` | `tools/code-size-baseline.json` |

En un `.html` se mide **el JavaScript, no el fichero**: `players.html` tiene
1061 líneas pero 738 de código. El marcado es presentación y trocearlo no
abarata nada; el número baja cuando el JavaScript sale a un fichero propio, que
es el refactor que de verdad reduce el coste de leer.

**El baseline nació con 34 funciones y 6 ficheros perdonados**, que es el estado
del repositorio el día que se puso la guarda. Eso no es deuda que pagar antes de
seguir: está grabado para que lo nuevo no se esconda entre lo viejo.

- **Lo nuevo cumple.** Función o fichero nuevo por encima del techo: se parte.
  No se añade al baseline; la guarda no ofrece esa puerta.
- **El baseline sólo encoge.** `--write` escribe `min(actual, registrado)` sobre
  las entradas que ya había: nunca añade una ni sube un número, y una regresión
  sigue fallando después de ejecutarlo.
- **Una entrada caducada falla.** Lo perdonado que encoge, desaparece o baja del
  techo obliga a `node tools/code-size.mjs --write`. Así el trinquete aprieta.
- **La guarda no lo ve todo**: ni métodos de objeto, ni funciones anónimas, ni
  nada dentro de una plantilla. Un resultado vacío no prueba que no haya código.
- **No reescribir una página entera de paso.** Un refactor y un cambio de
  comportamiento nunca van en el mismo commit; y en estas páginas un refactor
  amplio no se puede verificar, porque no hay pruebas que lo respalden.
- **Antes de partir un fichero, buscar las guardas que lo nombran**
  (`rg -l <fichero> tools/`). `rating-parity.mjs` lee tres páginas por su
  nombre: partir una sin tocarlo la dejaría pasando mientras comprueba la mitad.

Detalle: `ai_context/tamano_del_codigo_y_trinquete.md`.

## El código no se edita a ciegas por el shell

Reescribir con un script de Node está bien —así se añadieron las etiquetas a las
dieciséis páginas— pero:

- Nada de heredocs para texto con `\n`, comillas o `$`. El texto se escribe con
  la herramienta de edición o, dentro de un script, leyendo y escribiendo el
  fichero.
- **Después de cualquier reescritura por script, leer el diff.** Es lo único que
  caza una sustitución que pilló de más.
- Un reemplazo que debía tocar 16 ficheros y toca 15 no avisa: el script tiene
  que **contar** lo que cambió y decirlo.

## Verificación

**Casi no hay pruebas automáticas.** No existe framework de test ni CI. La
única excepción es el motor del Apocalipsis (`tools/apocalipsis.mjs`, que
juega torneos en memoria); todo lo demás —páginas, API, base— se verifica a
mano. Fingir lo contrario es la peor trampa de este repositorio, así que la
verificación está descrita aquí.

1. **Guardas mecánicas**, siempre antes de commitear:

   ```bash
   npm run check
   ```

   Ejecuta `tools/ai-context-index.mjs`, `tools/rating-parity.mjs`,
   `tools/code-size.mjs`, `tools/palette.mjs`, `tools/barra-navegacion.mjs`,
   `tools/iconos.mjs`, `tools/catalogo.mjs`, `tools/cargando.mjs`,
   `tools/amistosos-paridad.mjs` y `tools/apocalipsis.mjs`.

2. **Entorno local**, que replica Vercel con Postgres propio. **Se actualiza
   al terminar cada corrección, antes de comprobar nada**:

   ```bash
   docker compose up -d --build
   # -> http://localhost:3001   /health dice si la base responde
   ```

   No es ceremonia. `docker-compose.yml` monta `./front` entera, con
   `comun/` y `pantallas/` dentro, así que el código recarga en caliente; lo que no
   está en `volumes:` —los iconos, `splash.mp4`, `site.webmanifest`— vive
   dentro de la imagen. Editas uno de esos y el contenedor sigue sirviendo la
   copia vieja **sin dar ningún error**.

   Eso no es una molestia, es una comprobación que miente. Pasó el
   2026-10-16: `/group-normativa` no redirigía al cerrar la app y el fichero
   en disco estaba bien; lo que respondía era la copia de la imagen. Medir
   contra un contenedor desactualizado da por roto lo que funciona, o al
   revés, que es peor.

   Un fichero estático nuevo también necesita `--build`; si no, da 404 sólo
   en local (`ai_context/entorno_local_docker_y_proxies_neon.md`). Y para que
   un fichero nuevo recargue en caliente hay que darle su línea en
   `volumes:`, además de reconstruir.

3. **Comprobar en el navegador, midiendo, no mirando.** Para layout, medir
   desbordes en el DOM; para datos, contrastar la respuesta del API contra un
   `SELECT` en la base. Una captura de pantalla no prueba que algo cabe.

4. **Lo que no se puede probar en local se prueba en producción y se dice.** Los
   service workers no se registran sobre `http://localhost`; para eso está el
   arnés descrito en `ai_context/service_worker.md`.

Si una comprobación no se pudo hacer, se declara en la entrega. No se da por
buena por parecerlo.

## Definición de terminado y entrega

Una tarea no está terminada hasta que `npm run check` queda verde, el entorno
local se ha reconstruido con lo que se acaba de cambiar, el diff se ha leído y
cada cambio está en su commit. La entrega indica:

- commits creados, y **si se hizo push o no** — recordando que push es desplegar;
- qué se comprobó y cómo, con los números concretos;
- qué no se pudo comprobar y por qué;
- qué le toca hacer al usuario (ajustes en el panel de Vercel, avisar al grupo,
  rotar credenciales);
- estado del árbol: limpio, o qué cambios ajenos permanecen.
