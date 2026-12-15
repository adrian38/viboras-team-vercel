# Viboras Team

La web del grupo de pádel Viboras Team: resultados, rating, estadísticas,
torneos y disponibilidad. Páginas estáticas más funciones serverless en
`api/`, desplegadas en Vercel sobre Supabase Postgres (Neon hasta el 2026-12-10).

**`viboras` es la rama de producción: un push despliega al grupo sin paso
intermedio.** Las reglas de trabajo y de verificación están en `AGENTS.md`, y
lo que no se ve leyendo el código, en `ai_context/` (empezar por su
`README.md`).

## Qué hay

```
.
├── api/                   # funciones de Vercel; los _*.js son piezas, no rutas
│   ├── read.js            # lecturas: getNames, getResults, getSlots, getLeagues,
│   │                      #   getNivelVotos, getRatingsDePartida;
│   │                      #   solo admin: exportPlayers, getAmbiente
│   ├── write.js           # submitResult, submitVote;
│   │                      #   solo admin: submitName, deleteName, deleteResult, updatePlayer
│   ├── league-admin.js    # solo admin: ligas, cuadros, pozos, compás, sustituciones
│   ├── auth.js            # cuentas: alta, entrada (contraseña o Google), aprobar…
│   ├── correo.js          # restablecer contraseña y confirmar correo
│   ├── avisos.js          # valorar a los compañeros y avisos de la campanita
│   ├── push.js            # avisos push: alta y baja de un dispositivo
│   ├── buzon.js           # buzón de quejas y sugerencias; leerlo, solo admin
│   ├── _db.js             # ensureSchema(): el esquema que de verdad corre
│   └── _auth.js, _google.js, _correo.js, _avisos.js, _push.js,
│       _buzon.js, _inscripcion.js, _score.js, _ligas.js, _logo.js
├── front/
│   ├── comun/             # lo que usan 2+ pantallas: auth-client.js, pwa.js,
│   │                      #   splash.js, vt-glicko.js… y theme.css
│   └── pantallas/
│       ├── rating/        # una carpeta por pantalla:
│       │   ├── index.html #   la página, con su <head> completo
│       │   ├── rating.js  #   su JavaScript
│       │   └── rating-export.js   # lo que sólo usa ella
│       └── … 19 más
├── sw.js                  # en la raíz a la fuerza: el alcance de un service
│                          #   worker es su propia ruta
├── tools/                 # las guardas de `npm run check`
├── scripts/               # schema.sql (copia DESFASADA) y apply-schema.js
├── docker/, docker-compose.yml   # entorno local, abajo
├── .vercelignore          # lo que no se publica (docs, entorno local, tools…)
└── vercel.json            # 21 rewrites: /rating sirve
                           #   front/pantallas/rating/index.html, para que
                           #   mover las páginas no cambiara la URL
```

Todo `api/` exige sesión salvo `auth.js` y `correo.js`, que son la puerta de
entrada. Las páginas se descargan sin sesión, pero llegan vacías: los datos
vienen del API.

## La base de datos

El esquema que corre es el de `ensureSchema()` en `api/_db.js`, que crea y
migra las tablas en cada arranque en frío; las de cuentas, valoraciones y
avisos las crean `ensureAuthSchema()` y `ensureAvisosSchema()`.
`scripts/schema.sql` es una copia a mano **desfasada**: no usarla para crear
una base. Detalle en `ai_context/esquema_duplicado_y_desfasado.md`; los entornos, en
`ai_context/entornos_en_supabase.md`.

## Comprobar antes de commitear

No hay pruebas automáticas. Lo mínimo:

```bash
npm run check                 # índice de ai_context, paridad del rating, tamaño del código
docker compose up -d --build  # y comprobar el cambio en http://localhost:3001
```

El resto (medir en el navegador, contrastar con un `SELECT`) está en
`AGENTS.md`.

`package.json` aún declara `npm run migrate`, de la importación desde Netlify;
`scripts/migrate.js` ya no existe.

---

## Entorno local con Docker

Levanta la app completa contra un Postgres local, sin tocar Supabase ni produccion.

```bash
docker compose up -d --build
```

Servicios que arranca:

| servicio     | puerto | para que sirve                                        |
|--------------|--------|-------------------------------------------------------|
| `postgres`   | 5433   | la base de datos (volumen `pgdata`, persiste)          |
| `app`        | 3001   | servidor Express que emula las funciones de Vercel     |
| `mailpit`    | 8025   | recoge los correos de la app sin mandarlos fuera       |
| `backup`     | —      | copia produccion y dev cada dia (abajo)                |
| `lanzador`   | —      | el reloj de los recordatorios; sin sus secretos en `.env.supabase` no hace nada |

App en http://localhost:3001 y comprobacion de la conexion en
http://localhost:3001/health

### Conexion a la base

La app habla Postgres normal por `api/_sql.js` (node-postgres) desde el
2026-12-10; antes usaba `@vercel/postgres`, que solo habla con Neon y en local
necesitaba dos proxies. Detalle en `ai_context/conexion_postgres_sin_neon.md`.

El codigo solo lee `POSTGRES_URL` (o `DATABASE_URL`). Si falta, todo devuelve 500.

### Cargar datos

Los dumps de `backups/` estan montados en `/backups` dentro del contenedor:

```bash
docker compose exec postgres psql -U postgres -d padel -f /backups/<fichero>.sql
```

El servicio `backup` copia produccion y dev cada dia a las 23:59 en
`backups/diarias/`, comprueba que cada copia se restaura y deja las dos
ultimas de cada una.
Si el equipo estaba apagado, la saca al encenderlo. Detalle en
`ai_context/copia_diaria_de_produccion.md`.

Para sacar una a mano, que no se borra sola (por el pooler en modo sesion,
puerto 5432):

```bash
PROD=$(grep '^SUPABASE_PROD_URL=' .env.supabase | cut -d= -f2- | sed 's#:6543/#:5432/#')
docker compose exec -T -e PROD="$PROD" postgres sh -c 'pg_dump "$PROD" --no-owner --no-privileges -n public' > backups/prod-$(date +%Y%m%d-%H%M).sql
```

`backups/` esta en `.gitignore`: contiene nombres reales de jugadores.

### En el servidor: solo la copia y el lanzador

El servidor siempre encendido no necesita la web. Con el repositorio y su
`.env.supabase` (las dos cadenas, `CRON_SECRET_PROD` y `CRON_SECRET_DEV`):

```bash
docker compose up -d backup lanzador     # arrancar (levanta tambien postgres, para ensayar las copias)
docker compose ps                        # healthy o unhealthy
docker compose logs -f lanzador          # sus registros
docker compose stop lanzador             # pararlo
git pull && docker compose up -d --build --force-recreate backup lanzador   # actualizar
```

Sin `--force-recreate` seguiria corriendo el guion viejo. Detalle en
`ai_context/lanzador_del_cron.md`.

### Parar

```bash
docker compose down        # conserva los datos
docker compose down -v     # borra tambien el volumen
```
