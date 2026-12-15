#!/bin/bash
# El reloj de los recordatorios. Lo arranca el servicio `lanzador` de
# docker-compose.yml y su nota es ai_context/lanzador_del_cron.md.
#
#   lanzador.sh          bucle: una vuelta cada cinco minutos, al compas del reloj
#   lanzador.sh estado   sale con error si la ultima vuelta no termino bien
#
# En cada vuelta LEE la vista `cron_pendientes` de cada entorno y solo si hay
# algo llama a su /api/cron-partidos. Ademas, una llamada por hora sin mirar.
# En las bases no escribe nunca: quien hace el trabajo es el endpoint.
set -uo pipefail

ENTORNOS="${ENTORNOS-prod dev}"
CADENAS="${CADENAS:-/run/env.supabase}"
PASO=300       # segundos entre vueltas
MARGEN=5       # cuantos despues de en punto: un aviso de las 10:00 ya ha vencido
ESTADO=/tmp/lanzador.estado

# La hora de la ultima llamada buena de cada entorno: 2026121517.
declare -A LLAMADA

decir() { echo "$(date '+%F %T') $*"; }

valor() { grep "^$1=" "$CADENAS" 2> /dev/null | head -n 1 | cut -d= -f2- | tr -d '\r'; }

# Deja en URL, BASE y SECRETO lo del entorno. El ref se comprueba como en
# backup.sh: las dos cadenas se parecen mucho, y cruzarlas haria mirar una base
# y llamar a la otra.
preparar() {
  local ref
  case "$1" in
    prod)
      URL='https://viboras-team-vercel.vercel.app'
      ref='urwtxlnaratkggdjoqgk'
      BASE="$(valor SUPABASE_PROD_URL)"
      SECRETO="$(valor CRON_SECRET_PROD)" ;;
    dev)
      URL='https://viboras-team-vercel-git-dev-adrian38s-projects.vercel.app'
      ref='qlqnezckszhyjkhaiopi'
      BASE="$(valor SUPABASE_DEV_URL)"
      SECRETO="$(valor CRON_SECRET_DEV)" ;;
    local)
      URL='http://app:3000'
      BASE='postgres://postgres:padel_local@postgres:5432/padel'
      SECRETO="${CRON_SECRET_LOCAL:-}"
      return 0 ;;
  esac
  case "$BASE" in
    *//postgres."$ref":*) ;;
    *) decir "[$1] ERROR: su cadena falta en .env.supabase o no es la de $ref"; return 1 ;;
  esac
}

# Que hay pendiente, en una linea: «avisos_partidos=1 rating=1». Vacio, nada.
# READ ONLY lo hace cumplir la base, no solo este script.
pendientes() {
  PGCONNECT_TIMEOUT=10 timeout 30 psql "$1" -X -q -At -v ON_ERROR_STOP=1 -c "
    BEGIN READ ONLY;
    SELECT string_agg(tipo || '=' || n, ' ' ORDER BY tipo)
      FROM (SELECT tipo, count(*) AS n FROM cron_pendientes GROUP BY tipo) t;
    COMMIT" 2>&1
}

# Una llamada. Un 200 no basta: el endpoint contesta 200 aunque le haya
# fallado una de sus partes, y lo dice con un null o un "ok":false.
llamar() {
  local entorno="$1" motivo="$2" salida estado cuerpo
  salida="$(curl -sS --max-time 90 -w '\n%{http_code}' \
    -H @<(printf 'Authorization: Bearer %s' "$SECRETO") "$URL/api/cron-partidos" 2>&1)"
  estado="${salida##*$'\n'}"
  cuerpo="$(head -c 500 <<< "${salida%$'\n'*}" | tr '\n' ' ')"
  decir "[$entorno] llamada ($motivo): $estado $cuerpo"
  [[ "$estado" == 200 ]] || return 1
  if grep -qE '"ok":false|:null' <<< "$cuerpo"; then
    decir "[$entorno] ERROR: la pasada ha fallado en parte; el motivo, en los registros de Vercel"
    return 1
  fi
  LLAMADA[$entorno]="$(date +%Y%m%d%H)"
}

# Un entorno en una vuelta. La primera de cada hora llama sin mirar; si falla,
# la siguiente vuelta lo vuelve a intentar.
atender() {
  local hay
  preparar "$1" || return 1
  [[ "${LLAMADA[$1]:-}" == "$(date +%Y%m%d%H)" ]] || { llamar "$1" 'la de cada hora'; return; }
  hay="$(pendientes "$BASE")" || { decir "[$1] ERROR: no se puede leer cron_pendientes: ${hay//$'\n'/ }"; return 1; }
  [[ -z "$hay" ]] || llamar "$1" "$hay"
}

# Un entorno sin secreto se salta. Se dice al arrancar y no en cada vuelta;
# si se quedan todos fuera, la vuelta no vale y el servicio sale unhealthy.
con_secreto() {
  local entorno
  for entorno in $ENTORNOS; do
    preparar "$entorno" > /dev/null
    if [[ -n "$SECRETO" ]]; then
      ACTIVOS+=("$entorno")
    else
      decir "[$entorno] se salta: falta CRON_SECRET_${entorno^^}"
    fi
  done
  [[ -z "$ENTORNOS" ]] || ((${#ACTIVOS[@]})) || decir 'ERROR: no queda ningun entorno que atender'
}

vuelta() {
  local entorno mal=0
  for entorno in "${ACTIVOS[@]}"; do
    atender "$entorno" || mal=1
  done
  # Con ENTORNOS vacio esta apagado a proposito, y eso esta bien.
  [[ -z "$ENTORNOS" ]] || { ((${#ACTIVOS[@]})) && ((mal == 0)); }
}

bucle() {
  local entorno
  trap 'exit 0' TERM INT
  for entorno in $ENTORNOS; do
    [[ "$entorno" =~ ^(prod|dev|local)$ ]] || { decir "ERROR: no conozco el entorno «$entorno»"; exit 1; }
  done
  ACTIVOS=()
  con_secreto
  decir "cada $((PASO / 60)) minutos, $TZ; entornos: ${ACTIVOS[*]:-ninguno}"
  while true; do
    if vuelta; then echo bien > "$ESTADO"; else echo mal > "$ESTADO"; fi
    # Hasta la siguiente en punto (:00, :05...) mas el margen.
    sleep $((PASO - ($(date +%s) - MARGEN) % PASO)) & wait $!
  done
}

# Bien si la ultima vuelta termino bien y no hace tanto que el bucle este
# parado (paso, mas lo que puede tardar una vuelta con todo colgado).
estado() {
  [[ "$(cat "$ESTADO" 2> /dev/null)" == bien ]] \
    && (($(date +%s) - $(stat -c %Y "$ESTADO") < PASO + 300))
}

case "${1:-bucle}" in
  bucle) bucle ;;
  estado) estado ;;
  *) echo 'uso: lanzador.sh [estado]' >&2; exit 2 ;;
esac
