# El entorno local necesita dos proxies para imitar a Neon

`docker compose up -d --build` levanta cinco contenedores, y dos de ellos
existen sólo porque `@vercel/postgres` **no habla con un Postgres normal**:

| Servicio | Para qué |
| --- | --- |
| `postgres` | Postgres 17 de verdad. Puerto **5433** en el host, para no chocar con uno instalado. |
| `wsproxy` | Traduce WebSocket (protocolo Neon) a TCP. |
| `neon-http` | Implementa el API HTTP de Neon (`POST /sql`) sobre ese Postgres. **Es el que de verdad usa la app**: el tag `sql` de `@vercel/postgres` va por HTTP, no por WebSocket. |
| `app` | Express que imita a Vercel: sirve los `.html` y enruta `api/*.js` como si fueran funciones. Cada endpoint nuevo necesita su línea en `FUNCTIONS` de `docker/server.js`. |
| `mailpit` | Buzón de pruebas: recoge los correos de la app y no los manda fuera. Se leen en `http://localhost:8025`, y por API en `/api/v1/search?query=to:…` ([[cuentas_y_sesiones]]). |

La app se publica en **`http://localhost:3001`** (el proceso sigue escuchando
en el 3000 dentro del contenedor). Se cambió el 2026-11-04 porque otro proyecto
del equipo ya ocupa el 3000. `APP_URL` usa también el 3001 para que los enlaces
de los correos locales apunten al origen que realmente sirve Docker.

El servidor local está en `docker/server.js` y **no modifica** los ficheros de
`api/`: los importa tal cual, replicando el contrato que esperan
(`req.query`, `req.body`, `res.status().json()`). `extensions: ['html']` de
`express.static` reproduce el `cleanUrls` de `vercel.json`, que es lo que hace
que `/day` resuelva a `day.html`.

## La trampa del `-pooler.`

En `docker-compose.yml` la URL es:

```
postgres://postgres:padel_local@padel-pooler.local:5432/padel
```

Ese host no existe y el driver lo ignora —todo va por el proxy—, pero el
`-pooler.` **no es decorativo**: `@vercel/postgres` valida la cadena con
`connectionString.includes("-pooler.")` y si no aparece rechaza la conexión con
`invalid_connection_string`. Es el mismo motivo por el que en producción hay que
usar la URL *pooled* de Neon.

## Los ficheros se montan uno a uno

`docker-compose.yml` monta cada `.html` por separado, más `api/`, `docker/` y
`data/`. Consecuencia: **un fichero estático nuevo no aparece en el contenedor**
hasta que se reconstruye la imagen.

```bash
docker compose up -d --build app
```

Pasó al añadir `site.webmanifest`, los iconos y `sw.js`: servían 404 en local y
200 en producción. Si algo que acabas de crear da 404 sólo en local, es esto, no
una ruta mal escrita.

Borrar un fichero montado sin quitar su línea del `docker-compose.yml` es peor:
Docker crea un directorio vacío en su lugar.

## Un POST sin `Content-Type` llega vacío en local

`docker/server.js` sólo lee cuerpos `application/json` (`express.json()`).
Vercel, en cambio, entrega como texto un `text/plain` y `readBody` lo parsea.
Un `fetch` con `body: JSON.stringify(...)` y sin cabecera funciona en
producción y en local llega vacío: hasta el 2026-10-17 votar desde `/day`
fallaba en local con «missing data» sin que la página dijera nada. Todo
`fetch` que mande JSON lleva `Content-Type: application/json`.

## `cleanUrls` también hay que imitarlo: el 308 de las URL con `.html`

`vercel.json` lleva `"cleanUrls": true`, y eso no es sólo que las rutas se
sirvan sin extensión: Vercel **redirige con un 308** cualquier URL acabada en
`.html` a la versión sin ella, exista el fichero o no, y lo hace antes de mirar
el sistema de ficheros y antes de las reescrituras. Medido el 2026-11-03 contra
el despliegue de `dev`:

| URL | Vercel |
| --- | --- |
| `/submit-result.html` | 308 → `/submit-result` |
| `/noexiste.html` | 308 → `/noexiste` (y después 404) |
| `/front/pantallas/history/index.html` | 308 → `/front/pantallas/history` |
| `/index.html` | 308 → `/` |

El servidor local no hacía nada de eso y daba 404. Se notó porque siete botones
de la portada siguen navegando a `history.html`, `rating.html` y compañía: en
Vercel funcionan dando un salto de más, y en local no funcionaban. **El 404 era
del entorno local, no de los botones**, y por eso se arregló aquí y no en la
portada.

`docker/server.js` tiene ahora ese 308, delante de los estáticos. Con una
excepción deliberada: **`/index.html` lo sigue sirviendo la ruta de la portada**,
porque `sw.js` precachea ese nombre y `cache.addAll` falla entero si una de sus
URL responde con una redirección. Que en Vercel sea un 308 está medido; lo que
eso le hace al precaché en producción **no está comprobado** y se mira con el
arnés de [[service_worker]].

## Los service workers no se pueden probar en local

El navegador integrado no registra service workers sobre `http://localhost`
(`An unknown error occurred when fetching the script`). Sobre HTTPS en
producción funciona. Para validar `sw.js` sin desplegar está el arnés de Node
descrito en [[service_worker]].

## Probar los flujos destructivos de administración

`tools/admin-flujos-local.mjs` (`npm run probar:admin-local`) los recorre por
la API real del contenedor: aprobar, bloquear y rechazar cuentas, volver a
pendiente, dar de baja, borrar un resultado, borrar un torneo con sus
partidos, crear y borrar en el tablón y en las gráficas, cancelar un partido
previsto y procesar el buzón. Cada paso se contrasta con un `SELECT`.

- **Sólo local.** Se niega si `/health` no dice `padel`, y escribe con el
  `psql` del contenedor `padel-postgres`, nunca contra Neon.
- **Sin credenciales en el repositorio.** Entra con la primera cuenta de
  `ADMIN_EMAILS` de `.env` (o `VT_ADMIN_EMAIL`) y la contraseña de pruebas que
  tenga en la base local, pasada en `VT_ADMIN_PASSWORD`.
- **Se limpia sola.** Sus filas llevan el prefijo `__admin_flujos_local__` (o
  fecha de 2099, o un id posterior al máximo que había al empezar en
  `avisos`, `tablon` y `graficas`) y se borran en un `finally`. Termina con
  error si queda alguna.
- Los correos de aprobar y rechazar caen en Mailpit (`localhost:8025`) y se
  quedan allí; no los borra.
- `buzon?action=enviar` responde sólo `{ok:true}`, sin id: la herramienta lo
  lee de la base. No es un fallo de la API.

Relacionado: [[neon_en_produccion]], [[esquema_duplicado_y_desfasado]].
