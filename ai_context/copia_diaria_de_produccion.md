# La copia diaria de producción y de dev

Supabase gratuito no hace copias ([[entornos_en_supabase]]). Desde el
2026-12-12 las hace el servicio `backup` de `docker-compose.yml`, en el equipo
de Adrián: `docker/backup/backup.sh` sobre la imagen `postgres:17`, sin nada
más que construir.

- Al cierre del día (`CIERRE`, 23:59 de Madrid) vuelca `viboras-prod` en
  `backups/diarias/prod-diaria-AAAAMMDD-HHMM.sql.gz`. La fecha es la de cuando
  se sacó, no la del cierre que cubre.
- Desde el 2026-12-15 hace lo mismo con `viboras-dev`, en
  `dev-diaria-AAAAMMDD-HHMM.sql.gz` (`ENTORNOS: "prod dev"` en el compose).
- De Supabase sólo lee, y comprueba el ref antes: con la cadena del otro
  entorno se niega.
- Cada entorno va por su cuenta: si falla uno, el otro se copia igual, y la
  limpieza de uno no cuenta ni borra las copias del otro.

## Cuándo se borra

Decisión de Adrián (2026-12-12): quedan **la de hoy y la de ayer**; al salir
bien la de hoy se borra la de antier. Es `DIAS: "2"` en el compose.

- «Salir bien» es **restaurarla entera** en una base aparte del Postgres local
  (`vt_ensayo_copia`, que se crea y se borra cada vez) y que tenga jugadores,
  cuentas y partidos. Que `pg_dump` acabe sin error no bastaba: los volcados
  con `pg_attver` acaban bien y no se dejan cargar.
- Si falla algo, no se borra nada y se reintenta a los 15 minutos.
- Se cuentan días **con copia**, no fechas: tras una semana con el equipo
  apagado quedan la nueva y la última que hubiera, no una sola.
- Dos copias del mismo día cuentan como una y se queda la más nueva.
- Sólo mira `prod-diaria-*` y `dev-diaria-*`. Las sacadas a mano en `backups/` no las toca.

## Lo que no hace

- **Con el equipo o Docker apagados no hay copia.** Sale al volver a
  encenderlos, con los datos de ese momento. Docker Desktop tenía apagado el
  arranque con Windows el 2026-12-12 (`AutoStart: false`).
- **No avisa.** Si a alguno de los dos le falta la copia del último cierre, `docker compose ps` pone
  `unhealthy` unos diez minutos después; hay que mirarlo.
- **No protege del disco**: las copias viven en el mismo equipo.
- **No ve un borrado parcial.** Si en prod desaparece media tabla, la copia
  «sale bien», y a los dos días ya no queda ninguna de antes.
- Sólo el esquema `public`. En prod, `storage` no tiene ficheros ni `auth`
  usuarios (comprobado ese día); si se empieza a usar Storage, no entra.

## Usarlo

```bash
docker compose logs backup                          # qué ha hecho
docker compose exec backup sh -c 'bash /backup.sh ahora'   # una copia de cada uno ya (con sh -c, o Git Bash cambia la ruta)
```

Para mirar una copia sin tocar `padel`, en una base aparte:

```bash
docker compose exec postgres createdb -U postgres vt_copia
gunzip -c backups/diarias/<fichero>.sql.gz | docker compose exec -T postgres psql -U postgres -d vt_copia -q -v ON_ERROR_STOP=1 -1
```

Si se carga en `padel`, vaciar después `push_subscriptions`: trae los móviles
reales del grupo ([[avisos_push]]). Borrar `vt_copia` al acabar.

`.env.supabase` se monta como fichero. Si no existe al levantar, Docker crea
una carpeta con ese nombre y la copia falla diciendo que falta la cadena.
