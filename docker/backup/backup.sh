#!/bin/bash
# Copia diaria de viboras-prod. La arranca el servicio `backup` de
# docker-compose.yml y su nota es ai_context/copia_diaria_de_produccion.md.
#
#   backup.sh          bucle: una copia por cada cierre de dia
#   backup.sh ahora    una copia en este momento y termina
#   backup.sh estado   sale con error si falta la copia del ultimo cierre
#
# De produccion solo LEE. Lo unico que borra son sus propios ficheros de
# $DESTINO, y solo despues de haber restaurado entera la copia nueva.
set -uo pipefail

CIERRE="${CIERRE:-23:59}"
DIAS="${DIAS:-2}"
DESTINO="${DESTINO:-/copias}"
CADENAS="${CADENAS:-/run/env.supabase}"
REF_PROD='urwtxlnaratkggdjoqgk'
ENSAYO='vt_ensayo_copia'
REINTENTO=900
PATRON='prod-diaria-????????-????.sql.gz'

decir() { echo "$(date '+%F %T') $*"; }

# psql contra el Postgres local (PGHOST, PGUSER y PGPASSWORD del compose).
local_psql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

copias() { find "$DESTINO" -maxdepth 1 -type f -name "$PATRON" | sort -r; }

# Ultimo cierre ya pasado, en el formato de los nombres: 20261212-2359.
ultimo_cierre() {
  local hoy
  hoy="$(date +%Y%m%d)-${CIERRE/:/}"
  if [[ "$(date +%Y%m%d-%H%M)" < "$hoy" ]]; then
    echo "$(date -d yesterday +%Y%m%d)-${CIERRE/:/}"
  else
    echo "$hoy"
  fi
}

# Hay copia si la mas nueva se saco en el ultimo cierre o despues.
al_dia() {
  local ultima
  ultima="$(copias | head -n 1)"
  [[ -n "$ultima" ]] || return 1
  ultima="$(basename "$ultima" .sql.gz)"
  [[ ! "${ultima#prod-diaria-}" < "$(ultimo_cierre)" ]]
}

# La cadena de produccion, por el pooler en modo sesion (5432) y con el ref
# comprobado: dev se parece mucho y copiarla pareceria que sale bien.
cadena_prod() {
  local url
  url="$(grep '^SUPABASE_PROD_URL=' "$CADENAS" | cut -d= -f2- | tr -d '\r' | sed 's#:6543/#:5432/#')"
  case "$url" in
    *//postgres."$REF_PROD":*) echo "$url" ;;
    *) return 1 ;;
  esac
}

# Los filtros son los de CLAUDE.md: sin ellos la copia no entra en un
# Postgres normal. Con pipefail, un fallo de pg_dump llega hasta aqui.
volcar() {
  pg_dump "$1" --no-owner --no-privileges -n public \
    | grep -vE '^(CREATE SCHEMA public;|COMMENT ON SCHEMA public IS)|SET \(pg_attver=' \
    | gzip > "$2"
}

# La prueba de que la copia vale: cargarla entera en una base aparte del
# Postgres local y que tenga gente y partidos. La base `padel` no se toca.
restaura_bien() {
  local filas
  local_psql -d postgres -c "SET client_min_messages = error" \
    -c "DROP DATABASE IF EXISTS $ENSAYO" -c "CREATE DATABASE $ENSAYO" || return 1
  if gunzip -c "$1" | local_psql -d "$ENSAYO" -1 > /dev/null; then
    filas="$(local_psql -d "$ENSAYO" -At -F ' ' -c \
      'SELECT (SELECT count(*) FROM players), (SELECT count(*) FROM users), (SELECT count(*) FROM matches)')"
  fi
  local_psql -d postgres -c "DROP DATABASE $ENSAYO"
  [[ "${filas:-}" =~ ^[1-9][0-9]*\ [1-9][0-9]*\ [1-9][0-9]*$ ]] || return 1
  decir "restaurada en una base de ensayo: $filas (jugadores, cuentas, partidos)"
}

# Deja la copia mas nueva de cada uno de los ultimos $DIAS dias CON copia. Se
# cuentan copias y no fechas: tras una semana apagado no se queda en una sola.
limpiar() {
  local fichero dia anterior='' dias=0
  while read -r fichero; do
    dia="$(basename "$fichero" | cut -d- -f3)"
    if [[ "$dia" != "$anterior" ]]; then
      anterior="$dia"
      dias=$((dias + 1))
      ((dias <= DIAS)) && continue
    fi
    rm -f -- "$fichero" && decir "borrada $(basename "$fichero")"
  done < <(copias)
}

# Con cerrojo: un `ahora` a mano y el bucle comparten la base de ensayo.
hacer_copia() {
  (
    flock 9
    copiar_y_limpiar
  ) 9> /tmp/backup.lock
}

copiar_y_limpiar() {
  local url final parcial
  final="$DESTINO/prod-diaria-$(date +%Y%m%d-%H%M).sql.gz"
  parcial="$final.parcial"
  url="$(cadena_prod)" || { decir 'ERROR: SUPABASE_PROD_URL falta o no es viboras-prod'; return 1; }
  mkdir -p "$DESTINO"
  rm -f -- "$DESTINO"/prod-diaria-*.parcial
  if volcar "$url" "$parcial" && restaura_bien "$parcial" && mv -f -- "$parcial" "$final"; then
    decir "copia correcta: $(basename "$final") ($(du -h "$final" | cut -f1))"
    limpiar
    return 0
  fi
  rm -f -- "$parcial"
  decir 'ERROR: la copia ha fallado; no se borra ninguna anterior'
  return 1
}

# Se pregunta cada medio minuto en vez de dormir hasta la hora: asi, si el
# equipo estaba apagado o suspendido al cierre, la copia sale al volver.
bucle() {
  trap 'exit 0' TERM INT
  [[ "$CIERRE" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ && "$DIAS" =~ ^[1-9][0-9]*$ ]] \
    || { decir "ERROR: CIERRE ($CIERRE) o DIAS ($DIAS) no valen"; exit 1; }
  decir "copia diaria al cierre ($CIERRE, $TZ); se guardan $DIAS dias"
  while true; do
    if al_dia || hacer_copia; then
      sleep 30 & wait $!
    else
      decir "se reintenta en $((REINTENTO / 60)) minutos"
      sleep "$REINTENTO" & wait $!
    fi
  done
}

case "${1:-bucle}" in
  bucle) bucle ;;
  ahora) hacer_copia ;;
  estado) al_dia ;;
  *) echo 'uso: backup.sh [ahora|estado]' >&2; exit 2 ;;
esac
