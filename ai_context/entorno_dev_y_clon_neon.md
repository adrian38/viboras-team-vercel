# `dev` usa un clon Neon y nunca la base de producción

> **Histórico.** Desde el 2026-12-10 prod y dev están en Supabase y Neon ya no
> está conectado al proyecto: [[entornos_en_supabase]]. Lo de abajo describe la
> etapa Neon; sirve para entender lo que quedó de ella (variables de Preview,
> `.env.local`, copias en `backups/`), no como instrucciones.

Configurado y auditado el 2026-11-01. El objetivo no es sólo tener una URL de
Preview: es poder crear, modificar y borrar registros desde `dev` sin tocar los
datos del grupo.

## Mapa de los dos entornos

| Uso | Git | Vercel | Neon | Identificador de rama |
| --- | --- | --- | --- | --- |
| Producción | `viboras` | Production | `main` | `br-soft-grass-b2vx7ut7` |
| Desarrollo | `dev` | Preview, rama Git `dev` | `viboras_dev` | `br-soft-dawn-b213926z` |

Ambas ramas viven en el proyecto Neon `neon-rose-bridge`, id
`empty-poetry-42127048`, en Frankfurt. `viboras_dev.parent_id` es exactamente el
id de `main`: es un clon de los datos y del esquema de producción, no una base
vacía ni un conjunto de datos inventado.

Neon conserva el mismo nombre PostgreSQL, `neondb`, dentro de las dos ramas.
Por eso mirar sólo `PGDATABASE` o el sufijo `/neondb` induce a error. La prueba
de aislamiento es que la rama y el endpoint son distintos. En la auditoría del
2026-11-01 eran:

- producción: `ep-divine-river-b2sgrlig-pooler…`;
- desarrollo: `ep-snowy-bird-b22ap65c-pooler…`.

Los endpoints pueden cambiar si se recrea el compute; los ids de rama y su
relación padre-hijo son la referencia estable. No guardar aquí usuarios,
contraseñas ni cadenas completas.

## Copia inicial comprobada

Nada se dio por bueno por tener el mismo número de filas. Se compararon tres
recuentos y una huella ordenada de todos los partidos en `main` y
`viboras_dev`:

```text
players = 42
matches = 15
users = 42
matches_md5 = 924288ee77456017cae7ec657bcae6de
```

Los cuatro valores coincidían al crear el clon. Desde ese instante las ramas
son independientes: los cambios nuevos de una no aparecen en la otra.

## La trampa que habría escrito en producción

La integración de Neon en Vercel había creado sus variables para Development,
Preview y Production a la vez. Antes de los overrides específicos, un
despliegue Preview heredaba las mismas conexiones que Production. Que la
etiqueta del despliegue dijera «Preview» no aislaba Postgres.

Para la rama Git `dev` se añadieron overrides de `Preview (dev)` para **todas**
las formas de conexión, no sólo para la que usa hoy `@vercel/postgres`:

```text
POSTGRES_URL
POSTGRES_URL_NON_POOLING
POSTGRES_URL_NO_SSL
POSTGRES_PRISMA_URL
DATABASE_URL
DATABASE_URL_UNPOOLED
PGHOST
PGHOST_UNPOOLED
PGUSER
PGPASSWORD
PGDATABASE
POSTGRES_HOST
POSTGRES_USER
POSTGRES_PASSWORD
POSTGRES_DATABASE
```

Dejar una variante heredada de producción prepara un fallo futuro: basta que
un script nuevo use `DATABASE_URL` o `PGHOST` en vez de `POSTGRES_URL`.

Todas están marcadas como `Secret`. `vercel env ls` confirma que existe el
override y su ámbito, pero muestra `Hidden`; `vercel env pull` y `vercel env
run` tampoco devuelven su valor. Por tanto **listar las variables no demuestra
el host**. La auditoría reproducible ante cualquier duda es sobrescribirlas de
nuevo a partir de las dos cadenas que entregue Neon para `viboras_dev` y crear
un despliegue nuevo.

## Regenerar la configuración de forma segura

Primero autenticar y enlazar las CLI. Las cadenas se capturan en variables de
la sesión; no se imprimen, no se pegan en el historial y no se guardan en un
fichero versionado:

```powershell
$project = 'empty-poetry-42127048'
$pooled = (npx --yes neon@latest connection-string viboras_dev --project-id $project --pooled).Trim()
$direct = (npx --yes neon@latest connection-string viboras_dev --project-id $project).Trim()
```

Antes de continuar, comparar sólo los hosts —nunca la cadena entera— contra
`main` y exigir que sean distintos. Después se sobrescriben en Vercel las 15
variables anteriores con `--environment preview --git-branch dev --force`.
Las pooled salen de `$pooled`; las directas y `PGHOST_UNPOOLED`, de `$direct`;
usuario, contraseña y base se derivan de la URL directa.

Vercel no aplica variables nuevas a un despliegue que ya existe. Hay que hacer
push de `dev` o `vercel redeploy` y esperar a `READY`. El alias estable es:

```text
https://viboras-team-vercel-git-dev-adrian38s-projects.vercel.app
```

## Refrescar el clon: reset desde `main` (hecho el 2026-11-12)

Petición expresa de Adrián: volver a clonar producción sobre `dev`. Se hace con
un reset de la rama hija, nunca tocando `main`:

```powershell
npx --yes neon@latest --% branches reset viboras_dev --parent --project-id empty-poetry-42127048
```

El `--%` no es adorno. Sin él, PowerShell deja el argumento posicional por el
camino y el CLI contesta `Not enough non-option arguments: got 0`, con una
ayuda que además escribe `neon branches branches reset`. Parece un fallo del
comando y no lo es.

**El reset no cambia el endpoint ni las credenciales.** Comprobado ese día: el
host de `viboras_dev` seguía siendo `ep-snowy-bird-b22ap65c…`, distinto del
`ep-divine-river-b2sgrlig…` de `main`, y el despliegue de Preview siguió
funcionando con las 15 variables ya guardadas. Es decir, **no hubo que
regenerar los overrides ni redesplegar**: eso sólo hace falta si se recrea la
rama, que sí estrena endpoint.

Lo que sí hay que demostrar es que el Preview lee el clon, y justo después de
un reset las dos bases son idénticas, así que ningún recuento lo distingue. La
prueba es la del incidente de abajo, con una sesión efímera insertada **sólo**
en `viboras_dev`: `token_hash` es el SHA-256 hexadecimal del token, y la
llamada lleva la cookie `vt_session`. 200 en `/api/read?action=getNames`
prueba el destino; 401 lo desmiente.

Un aviso sobre la herramienta, no sobre el entorno: `Invoke-WebRequest
-Headers @{ Cookie = ... }` en Windows PowerShell 5.1 **no manda la cabecera**,
y la prueba sale 401 aunque todo esté bien. Con `curl.exe -H "Cookie: …"` sale
200. Un 401 con PowerShell no es prueba de nada.

Recuentos y huella de los partidos antes y después, con las dos ramas leídas
desde el `psql` del contenedor:

```text
main         players=42 matches=32 users=42 md5=5eeac8fe9d069350751c17736d07f976
dev (antes)  players=42 matches=44 users=42 md5=13500130a65adc53b3e772b9c6a2b576
dev (luego)  players=42 matches=32 users=42 md5=5eeac8fe9d069350751c17736d07f976
```

Los doce partidos de prueba desaparecieron, que es lo que se pedía. Y como el
clon trae la tabla `sessions` de producción: las sesiones abiertas contra el
Preview antes del reset dejan de valer —hay que volver a entrar— y las
suscripciones de push que hay ahora en `dev` son las reales del grupo.

## Incidente comprobado del 2026-11-02

`vercel env ls` mostraba los 15 overrides `Preview (dev)`, pero el deployment
seguía usando otra base. Dos pruebas lo demostraron sin depender del panel:

- una sesión efímera insertada directamente en `viboras_dev` recibía 401 al
  llamar al Preview;
- `push_delivery_tests` no existía en `viboras_dev`, aunque el mismo Preview ya
  había creado y usado esa tabla al probar un aviso.

Se regeneraron las 15 variables desde `br-soft-dawn-b213926z`, se comprobó que
el host `ep-snowy-bird…` era distinto del `ep-divine-river…` de `main` y se
redesplegó. La prueba positiva no fue un 200 genérico: se llamó a
`/api/push?action=confirmar` con un UUID inexistente. Ese handler ejecuta
`ensurePushSchema()` antes de devolver 400; después de la llamada,
`to_regclass('public.push_delivery_tests')` pasó de NULL a no NULL exactamente
en `viboras_dev`. Sólo entonces se reanudaron las escrituras de prueba.

La reparación cambió de base al Preview y, por tanto, invalidó las sesiones
creadas mientras apuntaba al destino equivocado. El móvil tuvo que iniciar
sesión otra vez para registrar en el clon sus claves FCM vigentes.

## En `viboras_dev` sólo los administradores están activos (2026-11-21)

El clon trae las cuentas de producción tal cual, y eso incluye **las
suscripciones push de los móviles del grupo**. El aislamiento de Postgres no
cubre eso: lo único que impide que una prueba en `dev` haga sonar el teléfono
de alguien es que `dev` tiene **su propio par VAPID**, así que un envío firmado
con su clave a una suscripción creada con la de producción lo rechaza el
servicio de push. Es una red fina para apoyarse en ella a diario.

Comprobado ese día, probando los recordatorios de partido: el clon tenía
**20 suscripciones**, 9 de administradores y 11 de miembros, y las 42 cuentas
activas. Por petición de Adrián se dejó así:

| | antes | ahora |
| --- | --- | --- |
| Cuentas `active` | 5 admin + 37 miembros | **sólo los 5 admin** |
| Miembros | `active` | `blocked` |
| Suscripciones push | 9 admin + 11 miembros | **sólo las 9 de admin** |
| Sesiones abiertas de miembros | 42 | 0 |

`blocked` y no borrado: `usuarioDeLaPeticion` filtra por `status = 'active'`,
así que una cuenta bloqueada no entra y su cookie deja de valer al instante,
pero la fila sigue ahí y se puede volver a activar. Los 42 jugadores de
`players` **no se tocan**: el ranking, `/comunidad` y las estadísticas siguen
teniendo los mismos datos, que es para lo que sirve el clon.

Dos cosas que recordar:

- **Un reset del clon desde `main` deshace esto**, porque vuelve a copiar
  `users` y `push_subscriptions` enteras. Después de cada reset hay que
  repetirlo, igual que hay que volver a fijar las variables.
- Para probar en `dev` hace falta entrar con una cuenta de administrador, o
  sembrar una cuenta de prueba con su sesión directamente en la base (jugador
  propio, `users` con `status = 'active'` y una fila en `sessions` con el
  SHA-256 del token). Lo segundo evita manejar contraseñas de nadie.

## Variables no relacionadas con Postgres

El usuario pidió que `dev` funcione igual que producción. Se copiaron a
`Preview (dev)` `GOOGLE_CLIENT_ID`, `ADMIN_EMAILS`, las cuatro `SMTP_*` y las
dos `VAPID_*`. `APP_URL` apunta al alias estable anterior y ese origen está
autorizado en el cliente OAuth de Google.

Esto no amplía el aislamiento: los datos SQL sí están separados, pero una
acción de prueba puede enviar un correo o push real porque usa las mismas
credenciales externas y el clon contiene usuarios y suscripciones reales.

## Reglas para no volver a cruzar los entornos

- `git push origin viboras` despliega Production y usa `main`.
- `git push origin dev` despliega Preview y tiene que usar `viboras_dev`.
- No ejecutar `vercel --prod` desde el trabajo de `dev`.
- No probar migraciones o escrituras con `.env.local`: contiene producción.
- No activar «Create database branch for deployment». `dev` usa un clon
  persistente conocido, no una rama distinta y efímera por despliegue.
- Refrescar datos significa recrear/resetear `viboras_dev` desde `main`, nunca
  apuntar Preview a `main`. Es destructivo para las pruebas y requiere una
  petición expresa.
- Si no se puede demostrar el destino antes de una escritura, se para. Un 200
  del API sólo demuestra que alguna base respondió, no cuál.

Relacionado: [[neon_en_produccion]], [[rama_viboras_es_produccion]],
[[entorno_local_docker_y_proxies_neon]].
