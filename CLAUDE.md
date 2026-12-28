# CLAUDE.md

@AGENTS.md

Las reglas de trabajo están en `AGENTS.md`, y resumidas para el día a día, con
su lista de repaso, en `ai_context/reglas_de_trabajo.md`: lógica y visual, se
lee antes de empezar. Aquí se recuerdan las de interfaz y se documenta cómo
usar el entorno y la memoria de código en este equipo.

## Antes de tocar algo que se vea: el catálogo

Cualquier cambio que se vea en pantalla —un control, un mensaje, un aviso, un
estado— empieza leyendo `ai_context/catalogo_de_componentes.md`, y la entrega
dice qué filas se usaron. Es regla siempre, no sólo al maquetar. Detalle en
`AGENTS.md`, «la misma pregunta, el mismo control».

- Reutiliza el componente del catálogo. Evita presentar controles nativos
  sin el estilo de la app. Si falta una pieza, créala en `front/comun/`,
  usa sus tokens en `theme.css` y documenta cuándo se usa. Conserva la
  semántica y la validación del formulario y las ventanas de archivos, cámara
  y permisos que gestiona el sistema.
- Todas las pantallas secundarias llevan `.vt-volver` y su script común,
  incluso si el destino es una pestaña. Solo pueden prescindir de él Inicio,
  Avisos, Partidos, Comunidad y Perfil, que tienen enlace directo en la
  barra inferior. Compruébalo con `node tools/barra-navegacion.mjs` y al
  probar la pantalla por URL y desde sus enlaces.
- Única excepción a las dos reglas, barra y «Atrás»: `/amistoso`, la página
  del invitado sin sesión, que no lleva ninguna de las dos (Adrián,
  2026-12-10; `SUELTAS` en la guarda).

## Nombre del índice en este equipo

La herramienta lo deriva de la ruta, así que cambia de equipo: confirmar con
`list_projects` antes de darlo por bueno. Comprobar frescura con `index_status`.

| Proyecto | Nombre en el índice |
| --- | --- |
| Este repositorio | `C-Users-Adrian-Adrian-REPOSITORIO-viboras-team-vercel` |

## Comandos

```bash
docker compose up -d --build        # entorno local -> http://localhost:3001
docker compose logs -f app          # ver las peticiones al API
npm run check                       # las seis guardas y las pruebas del Apocalipsis
```

`/health` del entorno local dice contra qué base está hablando y cuántos
jugadores y partidos ve.

Las bases son dos proyectos de Supabase desde el 2026-12-10
(`ai_context/entornos_en_supabase.md`). Sus cadenas están en `.env.supabase`,
las dos del pooler en modo transacción (puerto 6543); para `psql` y `pg_dump`
se cambia al 5432, que es el mismo pooler en modo sesión. En el host no hay
`psql`: se usa el del contenedor, que es 17 como Supabase.

Producción, **sólo para leer** salvo petición expresa:

```bash
PROD=$(grep '^SUPABASE_PROD_URL=' .env.supabase | cut -d= -f2- | sed 's#:6543/#:5432/#')
case "$PROD" in *//postgres.urwtxlnaratkggdjoqgk:*) : ;; *) echo 'REF INESPERADO'; exit 1;; esac
docker compose exec -T -e PROD="$PROD" postgres sh -c 'psql "$PROD" -c "SELECT count(*) FROM matches;"'
```

`.env.local` ya no sirve para esto: tiene las URLs de Neon, que dejó de ser
producción el 2026-12-10.

## Probar en `dev` sin preguntar por la contraseña

En `viboras-dev` se puede poner una contraseña de pruebas a la cuenta de
Adrián, o a otra, y entrar con ella: es su aplicación, su cuenta y el entorno
de pruebas, y no toca producción porque son dos proyectos de Supabase
distintos. La regla completa, con lo que sí sigue sin hacerse, está en
`AGENTS.md`. Ojo: `viboras-dev` se cargó con una copia de prod, así que hoy
**no tiene** contraseña de pruebas puesta; hay que ponerla antes.

`dev` se alcanza con **`SUPABASE_DEV_URL`**, nunca con la de prod:

```bash
DEV=$(grep '^SUPABASE_DEV_URL=' .env.supabase | cut -d= -f2- | sed 's#:6543/#:5432/#')
case "$DEV" in *//postgres.qlqnezckszhyjkhaiopi:*) : ;; *) echo 'REF INESPERADO'; exit 1;; esac
docker compose exec -T -e DEV="$DEV" postgres sh -c 'psql "$DEV" -c "SELECT count(*) FROM matches;"'
```

Ese `case` no es adorno: prod es `urwtxlnaratkggdjoqgk` y dev es
`qlqnezckszhyjkhaiopi`, y el resto de las dos cadenas se parece mucho.
Comprobar el ref antes de escribir es lo único que separa una prueba de un
estropicio en producción. Entre el ref y la `@` va la contraseña: el patrón
termina en `:*`, no en `@`.

## Clonar `viboras-dev` en la base local

La base local es un volcado y envejece: el 2026-11-22 tenía 25 partidos
cuando `dev` ya iba por 52, y una cuenta sin nivel BK que no existía en
ninguno de los dos entornos reales. Mirar ahí y hablar del grupo da datos
falsos.

Con Supabase en Postgres 17, el `pg_dump` del contenedor sirve. Probado el
2026-12-10:

```bash
DEV=$(grep '^SUPABASE_DEV_URL=' .env.supabase | cut -d= -f2- | sed 's#:6543/#:5432/#')
case "$DEV" in *//postgres.qlqnezckszhyjkhaiopi:*) : ;; *) echo 'REF INESPERADO'; exit 1;; esac
docker compose exec -T -e DEV="$DEV" postgres sh -c 'pg_dump "$DEV" --no-owner --no-privileges -n public' \
  | grep -vE '^(CREATE SCHEMA public;|COMMENT ON SCHEMA public IS)|SET \(pg_attver=' > "$TEMP/vt_dev.sql"
{ echo 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; cat "$TEMP/vt_dev.sql"; } \
  | docker compose exec -T postgres psql -U postgres -d padel -q -v ON_ERROR_STOP=1 -1
docker compose exec -T postgres psql -U postgres -d padel -c 'DELETE FROM push_subscriptions;'
docker compose restart app
```

- **`-1` y `ON_ERROR_STOP`**: todo o nada. Si algo falla, la base local queda
  como estaba.
- **`pg_attver`**: las tablas que vinieron de Neon arrastran un
  `ALTER COLUMN ... SET (pg_attver=...)` que Supabase acepta y un Postgres
  normal no. Sin el filtro, la carga entera se deshace.
- **El esquema `public` se borra entero**: arrastra lo que la base local
  tuviera de más (como `matches.tie_winner`) y las secuencias vienen con el
  volcado, así que no hay que nombrar columnas ni resincronizar nada.
- **Vaciar `push_subscriptions`**: dev puede tener suscripciones de móviles
  reales, y con ellas el entorno local mandaría push a esos móviles
  (`ai_context/avisos_push.md`).
- **`restart app`**: el `ensureSchema` del proceso ya corrió contra la base
  vieja.

Ojo: dev sólo tiene activos a los administradores, así que en local tampoco se
podrá entrar con una cuenta de miembro.

## `codebase-memory-mcp` en este equipo

`.mcp.json` fija `CBM_CACHE_DIR` y `CBM_RUNTIME_DIR` en `C:\cbm`, igual que los
demás proyectos de este equipo. Desde la 0.10.8 el servidor **se niega a
arrancar si su caché cuelga del perfil**, y el síntoma es que se queda en
«connecting» sin dar error ni mostrar ninguna de sus herramientas.

### El servidor no aparece en una sesión abierta en otra carpeta

`.mcp.json` es de ámbito de proyecto: se carga al abrir la sesión en este
directorio. Si la sesión se abrió en otro sitio, sus herramientas **no existen**
aunque el fichero esté aquí. Hay que abrir la sesión en este proyecto y aprobar
el servidor cuando lo pregunte.

### «outside the allowed root» al reindexar

El servidor confina la indexación a las raíces grabadas en
`C:\cbm\cache\allowed_roots`, un fichero de texto con una ruta por línea. **No
es el `CBM_ALLOWED_ROOT` de `.mcp.json`**, que es otro mecanismo. Si este
repositorio no está en esa lista, su grafo se queda congelado:

```
codebase-memory-mcp allow-root "C:\Users\Adrian\Adrian\REPOSITORIO\viboras-team-vercel"
```

Mirar `allowed_roots` **antes** de grabar: con el fichero vacío, grabar una raíz
dejaría fuera a todas las demás.

### Reindexar por CLI

El CLI y el servidor son ejecutables y versiones distintas (0.9.0 contra
0.10.8), así que **que el CLI funcione no demuestra que el servidor arranque**.

```
"C:\Users\Adrian\AppData\Local\Programs\codebase-memory-mcp\codebase-memory-mcp.exe" cli index_repository --repo-path "C:\Users\Adrian\Adrian\REPOSITORIO\viboras-team-vercel" --mode full
```

El parámetro obligatorio es `repo_path`, no `project`.

### El síntoma es silencioso

Un grafo congelado no dice que lo está: contesta con rutas y líneas viejas, y un
símbolo recién escrito simplemente «no existe». Ante una respuesta que no cuadra
con el código, comprobar `index_status`.
