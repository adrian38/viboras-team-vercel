#!/bin/bash
# Copia diaria de viboras-prod y de viboras-dev. La arranca el servicio
# `backup` de docker-compose.yml y su nota es ai_context/copia_diaria_de_produccion.md.
#
#   backup.sh          bucle: una copia de cada entorno por cada cierre de dia
#   backup.sh ahora    una copia de cada uno en este momento y termina
#   backup.sh estado   sale con error si a alguno le falta la del ultimo cierre
#
# De Supabase solo LEE. Lo unico que borra son sus propios ficheros de
# $DESTINO, y solo despues de haber restaurado entera la copia nueva.
set -uo pipefail

CIERRE="${CIERRE:-23:59}"
DIAS="${DIAS:-2}"
ENTORNOS="${ENTORNOS:-prod dev}"
DESTINO="${DESTINO:-/copias}"
CADENAS="${CADENAS:-/run/env.supabase}"
ENSAYO='vt_ensayo_copia'
REINTENTO=900

decir() { echo "$(date '+%F %T') $*"; }

# psql contra el Postgres local (PGHOST, PGUSER y PGPASSWORD del compose).
local_psql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

# Las de un entorno, la mas nueva primero.
copias() { find "$DESTINO" -maxdepth 1 -type f -name "$1-diaria-????????-????.sql.gz" | sort -r; }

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
  ultima="$(copias "$1" | head -n 1)"
  [[ -n "$ultima" ]] || return 1
  ultima="$(basename "$ultima" .sql.gz)"
  [[ ! "${ultima#"$1"-diaria-}" < "$(ultimo_cierre)" ]]
}

# La cadena de un entorno, por el pooler en modo sesion (5432) y con el ref
# comprobado: las dos se parecen mucho y copiar la otra pareceria que sale bien.
cadena() {
  local url ref
  case "$1" in
    prod) ref='urwtxlnaratkggdjoqgk' ;;
    dev) ref='qlqnezckszhyjkhaiopi' ;;
    *) return 1 ;;
  esac
  url="$(grep "^SUPABASE_${1^^}_URL=" "$CADENAS" | cut -d= -f2- | tr -d '\r' | sed 's#:6543/#:5432/#')"
  case "$url" in
    *//postgres."$ref":*) echo "$url" ;;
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

# De un entorno, deja la copia mas nueva de cada uno de los ultimos $DIAS dias
# CON copia: las de dev no empujan a las de prod. Se cuentan copias y no
# fechas: tras una semana apagado no se queda en una sola.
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
  done < <(copias "$1")
}

# Con cerrojo: un `ahora` a mano y el bucle comparten la base de ensayo.
hacer_copia() {
  (
    flock 9
    copiar_y_limpiar "$1"
  ) 9> /tmp/backup.lock
}

copiar_y_limpiar() {
  local url final parcial
  final="$DESTINO/$1-diaria-$(date +%Y%m%d-%H%M).sql.gz"
  parcial="$final.parcial"
  url="$(cadena "$1")" || { decir "[$1] ERROR: SUPABASE_${1^^}_URL falta o no es viboras-$1"; return 1; }
  mkdir -p "$DESTINO"
  rm -f -- "$DESTINO/$1"-diaria-*.parcial
  if volcar "$url" "$parcial" && restaura_bien "$parcial" && mv -f -- "$parcial" "$final"; then
    decir "[$1] copia correcta: $(basename "$final") ($(du -h "$final" | cut -f1))"
    limpiar "$1"
    return 0
  fi
  rm -f -- "$parcial"
  decir "[$1] ERROR: la copia ha fallado; no se borra ninguna anterior"
  return 1
}

# Las que falten, o todas con `ahora`. Un entorno que falla no para al otro.
repasar() {
  local entorno mal=0
  for entorno in $ENTORNOS; do
    [[ "${1:-}" != ahora ]] && al_dia "$entorno" && continue
    hacer_copia "$entorno" || mal=1
  done
  return "$mal"
}

estado() {
  local entorno
  for entorno in $ENTORNOS; do al_dia "$entorno" || return 1; done
}

# Se pregunta cada medio minuto en vez de dormir hasta la hora: asi, si el
# equipo estaba apagado o suspendido al cierre, la copia sale al volver.
bucle() {
  trap 'exit 0' TERM INT
  [[ "$CIERRE" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ && "$DIAS" =~ ^[1-9][0-9]*$ ]] \
    || { decir "ERROR: CIERRE ($CIERRE) o DIAS ($DIAS) no valen"; exit 1; }
  [[ "$ENTORNOS" =~ ^(prod|dev)( (prod|dev))*$ ]] \
    || { decir "ERROR: ENTORNOS ($ENTORNOS) no vale"; exit 1; }
  decir "copia diaria al cierre ($CIERRE, $TZ) de: $ENTORNOS; se guardan $DIAS dias de cada uno"
  while true; do
    if repasar; then
      sleep 30 & wait $!
    else
      decir "se reintenta en $((REINTENTO / 60)) minutos"
      sleep "$REINTENTO" & wait $!
    fi
  done
}

case "${1:-bucle}" in
  bucle) bucle ;;
  ahora) repasar ahora ;;
  estado) estado ;;
  *) echo 'uso: backup.sh [ahora|estado]' >&2; exit 2 ;;
esac
