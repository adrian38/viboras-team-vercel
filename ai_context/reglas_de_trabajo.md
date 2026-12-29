# Reglas de trabajo: lógica y visual

Fecha: 2026-12-28. La lista corta de cómo se trabaja en este repositorio, para
leerla entera antes de empezar y repasarla antes de entregar. Cada regla dice
qué hacer; el motivo está en la nota enlazada.

`AGENTS.md` manda sobre esta nota: allí están las invariantes, los entornos y
la definición de terminado. Aquí no se repiten enteras, se ordenan por el
momento en que hacen falta.

## Antes de escribir

1. `git branch --show-current`: se trabaja en `dev`. Un push a `viboras`
   despliega al grupo.
2. `rg -il <tema> ai_context/` y leer lo que salga.
3. Si algo se va a ver en pantalla, [[catalogo_de_componentes]].
4. Buscar si ya existe: `front/comun/` para las páginas, `api/_*.js` para el
   servidor. La segunda copia de una regla es la que se queda vieja.
5. Las reglas del pádel y del grupo **se preguntan a Adrián**. Que haya un dato
   guardado así no prueba que sea la regla.

## Lógica

### Dónde va cada cosa

| Qué | Dónde |
| --- | --- |
| Una regla: quién puede, qué vale, qué límite hay | En el servidor, en un `api/_*.js`. La página sólo evita ofrecer lo que se va a rechazar |
| Un endpoint nuevo | Una **acción** dentro de un `api/*.js` que ya exista. Hay 12 funciones y el plan admite 12 ([[recordatorios_y_cron]]) |
| Código que usan dos pantallas | `front/comun/` |
| Código de una pantalla | `front/pantallas/<nombre>/<nombre>.js`, no dentro del `.html` ([[organizacion_de_carpetas]]) |
| Una tabla o columna nueva | El `ensure…Schema()` de su módulo, siempre repetible (`IF NOT EXISTS`). `ensureSchema()` de `api/_db.js` está en su techo de tamaño y no puede crecer |

### El API

El patrón a copiar es `api/buzon.js`: una tabla `ACCIONES` con método, función
y si es sólo de administradores.

- **Todo exige sesión** con `exigirSesion(req, res)`, salvo lo que ya es público
  a propósito. El permiso se comprueba en el servidor aunque el botón esté
  escondido ([[cuentas_y_sesiones]]).
- Respuesta buena: `{ ok: true, … }`. Rechazo: `{ ok: false, error, message }`,
  con `error` para el código y `message` en castellano para la persona. **La
  frase la escribe el servidor** y la página la enseña tal cual.
- Códigos: 400 dato malo, 401 sin sesión, 403 sin permiso, 404 no existe, 405
  método, 409 alguien se adelantó o cambió, 429 demasiadas veces, 500 fallo
  nuestro (con `console.error`, sin contar el detalle a la persona).
- Validar **antes** de escribir nada. Los identificadores, con `toInt`.
- Leer va por GET; cambiar algo, por POST.

### La base

- Los valores entran por el literal `sql`, que los convierte en parámetros. En
  `sql.query` van en su lista. **Nunca se pega un dato en el texto del SQL.**
- Cada `sql` puede salir por una conexión distinta: un `BEGIN` suelto no abre
  una transacción. Si dos escrituras tienen que ir juntas, van en **una sola
  sentencia** (CTE, o una función con su cerrojo).
- Dos personas a la vez: que lo decida la base (índice único, `FOR UPDATE`,
  comparar la versión de la fila en el propio `UPDATE`), no un «leo y luego
  escribo». Quien pierde recibe 409.
- Reintentar no duplica: el envío lleva su identificador, como
  `vtResultados.prepararLote`.
- Los avisos y el recálculo del rating van después de guardar, y si fallan no
  tumban lo guardado (`recalcularSinRuido`).

### Partidos, torneos y rating

- `matches` no se cuenta con `count(*)`: hay filas a 0-0 sin jugar y torneos
  con juegos en vez de sets ([[contar_partidos_de_un_jugador]]).
- Los torneos no puntúan para el rating ni cuentan en el perfil. La lista es
  `EVENTOS_DE_TORNEO` ([[los_torneos_no_puntuan_para_el_rating]]).
- Un marcador se valida en `api/_score.js` y en ningún otro sitio
  ([[marcador_incompleto_se_rechaza]]).
- El motor de rating es `front/comun/vt-glicko.js`, también para el servidor.
  Los cortes de categoría, `vt-categorias.js`
  ([[motor_de_rating_duplicado]], [[categorias_de_rating]]).

### Fechas

- El día y la hora son **los de Madrid**, no los del móvil ni los del servidor:
  `vtCuando` y `vtHorario.hoy()` en las páginas, `hoyEnMadrid()` en el API.
- Las horas de juego salen del horario de pistas, con el partido entero dentro
  ([[horario_de_pistas]]).

### Copias que hay que cambiar a la vez

| Si cambias… | Cambia también | Lo vigila |
| --- | --- | --- |
| `api/_horario.js` | `front/comun/vt-horario.js` | nadie |
| `EVENTOS_DE_TORNEO` en `api/_db.js` | `TORNEOS` en `vt-glicko.js` | nadie |
| `FOTO_MAXIMA` en `api/_foto.js` | el tope de `vt-foto.js` | nadie |
| Una acción o un error de `api/partidos.js` | `api/_amistosos-api.js` | `tools/amistosos-paridad.mjs` |
| La barra o el `<head>` de una página | todas las demás | la barra, `tools/barra-navegacion.mjs`; el `<head>`, nadie |

### El código

- 60 líneas por función y 600 de JavaScript por fichero. Lo nuevo cumple; no
  se añade a los perdonados ([[tamano_del_codigo_y_trinquete]]).
- Un refactor y un cambio de comportamiento, en commits distintos.
- El comentario cuenta el porqué, no lo que ya dice la línea.
- Nombres y textos en castellano, como el resto.

## Visual

### Lo que se ve

- **La misma pregunta, el mismo control.** Se elige en
  [[catalogo_de_componentes]]; en la página sólo queda su sitio.
- **Una acción principal por bloque**, en dorado. Lo que borra, en rojo, y
  pregunta antes.
- **Ningún dato inventado.** Todo número, etiqueta o frase sale de la base o de
  un cálculo declarado. Sin dato, no se enseña nada; ni un cero, ni un hueco
  maquetado.
- La etiqueta dice lo que el dato es: «mejor compañero» no vale si se eligió
  por partidos jugados.
- Nada con la pinta del navegador: ni desplegables, ni calendarios, ni
  `alert()`.
- Lo que no se toca no parece un botón.

### Los estados de cada pantalla

Una pantalla que pide datos no está terminada hasta tener los seis:

| Estado | Con qué |
| --- | --- |
| Cargando | `vtCargando.arranque`, que espera a que esté **todo** pintado |
| Esperando al servidor | **Todo `await` al servidor lleva su cargando**: lo ponen `vtApi` y `vtPartido.llamar`. Nunca un `fetch` suelto (`tools/cargando.mjs`, [[pantalla_de_carga]]) |
| Con datos | su contenido |
| Sin datos | `.vt-vacio`, con una frase que dice qué falta |
| No se pudo cargar | `vtCargando.fallo`, con «Reintentar» |
| Se rechazó lo que envié | `.vt-nota-aviso--error`, con lo escrito todavía en el formulario |

### Medidas

- **Nada pegado a nada.** El hueco lo pone el contenedor (`.vt-page`,
  `.vt-campos`, `.vt-lista`), no un margen en cada pieza. Se mide entre
  controles, también en los paneles que se abren: 8 px como mínimo.
- Se diseña para el móvil. Se mide a **320, 375 y escritorio**: nada desborda
  de lado y ningún nombre queda cortado sin poder leerse.
- Se mide en el DOM (`scrollWidth` contra `clientWidth`), no a ojo
  ([[sistema_visual_viper_strike]]).
- Lo que se toca mide 44 px; 34 si va dentro de una fila.
- Los campos, letra de 16 px o más: por debajo, el iPhone amplía la página.
- En las tablas, los números van centrados.
- Colores, espacios, radios y capas, siempre `var(--vt-*)`.
- Un `:hover` va dentro de `@media (hover:hover)` y con su `:active` detrás. Si
  no, en el móvil se queda pegado.

### Los textos

- En castellano, de tú, cortos y con tildes. La frase dice qué pasa y qué hacer.
- El botón dice lo que hace: «Guardar cambios», «Borrar torneo», no «Aceptar».
- Singular y plural bien hechos: «1 partido», «2 partidos».
- Un error no culpa ni enseña códigos.

### Que lo pueda usar cualquiera

- Botón para actuar, enlace para ir a otro sitio. Nada de `<div onclick>`.
- Cada campo con su etiqueta; cada grupo de opciones, `fieldset` con `legend`;
  cada botón de sólo icono, `aria-label`.
- El color no es la única pista: lleva también texto o icono.
- Se llega a todo con el teclado y el foco se ve.

### Añadir una pantalla

1. `front/pantallas/<nombre>/index.html`, copiando el `<head>`, la barra y la
   cabecera de una que ya exista, y su `<nombre>.js` al lado.
2. Su reescritura en `vercel.json`, hacia `/front/pantallas/<nombre>`, **sin**
   `index.html`. Con él, da 404 sólo en Vercel ([[organizacion_de_carpetas]]).
3. Si pertenece a una pestaña, su nombre en `SECCIONES` de
   `tools/barra-navegacion.mjs`.
4. «Atrás», con su `data-volver` ([[boton_atras_y_parametro_volver]]).

## Antes de entregar

- [ ] `npm run check` en verde.
- [ ] `docker compose up -d --build` y probado en `http://localhost:3001`, con
      `/health` diciendo que la base es la local.
- [ ] Volver a la pantalla de antes, con «Atrás» y con el gesto del móvil: sale
      lo que se acaba de cambiar.
- [ ] El caso normal, el vacío, el rechazo y la carga que falla.
- [ ] Sin sesión, como miembro y como administrador, si cambia un permiso.
- [ ] A 320, 375 y escritorio, si cambia algo que se ve.
- [ ] Cada número de la pantalla, contra un `SELECT`.
- [ ] El diff leído, y los finales de línea de cada fichero como estaban.
- [ ] La nota de `ai_context/` y la fila del catálogo, en el mismo commit.
- [ ] La entrega dice qué se comprobó, qué no y por qué, y **si hubo push**.
      Sólo se hace push cuando Adrián lo pide.

Un cambio que sólo toca documentación pide las guardas y releer el diff; el
resto de la lista no aplica.

Relacionado: [[catalogo_de_componentes]], [[catalogo_historial]].
