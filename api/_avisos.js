// Valoraciones de partido y avisos de la campanita a jugadores.
//
// Las dos tablas viven aqui y no en ensureSchema (_db.js) porque esa funcion
// esta en el techo de tamano y el trinquete solo deja encoger
// (tools/code-size-baseline.json). Es el mismo arreglo que ensureAuthSchema.
// Detalle: ai_context/valoraciones_y_avisos.md
import { sql } from './_sql.js';
import { ensurePartidosSchema } from './_partidos.js';
import { pushAJugadores, pushAAdmins } from './_push.js';
import { avisosGuardados } from './_avisos-prioridad.js';
import { avisosDeAmistosos } from './_amistosos-avisos.js';

let listo = null;

// Una fila por (partido, quien vota, a quien vota). Ambiente y nivel van en la
// misma fila pero se contestan por separado: cada uno puede ser NULL.
async function crearTablas() {
  await ensurePartidosSchema();
  await sql`
    CREATE TABLE IF NOT EXISTS match_feedback (
      id SERIAL PRIMARY KEY,
      match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      rater_player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      rated_player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      actitud TEXT CHECK (actitud IN ('buen_rollo', 'neutro', 'mejorable')),
      nivel TEXT CHECK (nivel IN ('por_debajo', 'en_su_nivel', 'por_encima')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (match_id, rater_player_id, rated_player_id),
      CHECK (rater_player_id <> rated_player_id)
    )
  `;
  // Avisos con destinatario y estado de visto. Los de valoracion no estan
  // aqui: se calculan al vuelo y desaparecen al contestar.
  await sql`
    CREATE TABLE IF NOT EXISTS avisos (
      id SERIAL PRIMARY KEY,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      texto TEXT NOT NULL,
      enlace TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      visto_at TIMESTAMPTZ
    )
  `;
  await sql`ALTER TABLE avisos ADD COLUMN IF NOT EXISTS recordatorio_partido_id
    INTEGER REFERENCES partidos_previstos(id) ON DELETE CASCADE`;
  await sql`ALTER TABLE avisos ADD COLUMN IF NOT EXISTS contexto JSONB`;
}

async function estadoNeutro() {
  await sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'match_feedback_actitud_check'
          AND pg_get_constraintdef(oid) NOT LIKE '%neutro%'
      ) THEN
        ALTER TABLE match_feedback DROP CONSTRAINT match_feedback_actitud_check;
        ALTER TABLE match_feedback ADD CONSTRAINT match_feedback_actitud_check
          CHECK (actitud IN ('buen_rollo', 'neutro', 'mejorable'));
      END IF;
    END $$`;
}

// Una revancha comparte pantalla y eleccion con los demas partidos del mismo
// dia entre los mismos cuatro. Las filas siguen separadas por partido para
// saber si cada uno esta valorado, pero toda lectura estadistica usa una sola
// opinion logica. Si unas copias antiguas discrepan, manda la mas reciente.
// `tipos_de_evento` (2026-12-07): los tipos de los partidos de esa opinion,
// para que votosDeNivel (_lecturas.js) deje fuera los de solo torneo. Va al
// final porque CREATE OR REPLACE VIEW solo deja añadir columnas detras, y
// la lista de torneos no entra aqui: una vista no admite parametros.
async function crearVistaOpiniones() {
  await sql`
    CREATE OR REPLACE VIEW match_feedback_por_dia AS
    SELECT fecha, jugadores, rater_player_id, rated_player_id,
      (array_agg(actitud ORDER BY updated_at DESC, id DESC)
        FILTER (WHERE actitud IS NOT NULL))[1] AS actitud,
      (array_agg(nivel ORDER BY updated_at DESC, id DESC)
        FILTER (WHERE nivel IS NOT NULL))[1] AS nivel,
      array_agg(DISTINCT tipo_de_evento) AS tipos_de_evento
    FROM (
      SELECT f.*, CASE
          WHEN m.date ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN m.date::date
          WHEN m.date ~ '^\\d{2}/\\d{2}/\\d{4}$' THEN to_date(m.date, 'DD/MM/YYYY')
        END AS fecha,
        ARRAY(SELECT jugador FROM unnest(ARRAY[
          m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id
        ]) AS jugador ORDER BY jugador) AS jugadores,
        COALESCE((SELECT e.type FROM events e WHERE e.id = m.event_id), '') AS tipo_de_evento
      FROM match_feedback f JOIN matches m ON m.id = f.match_id
      WHERE f.rater_player_id IN (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id)
        AND f.rated_player_id IN (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id)
    ) opiniones
    WHERE fecha IS NOT NULL
    GROUP BY fecha, jugadores, rater_player_id, rated_player_id`;
}

// Memoizada y reintentable, como ensureAuthSchema: si falla, la siguiente
// peticion lo vuelve a intentar.
export function ensureAvisosSchema() {
  if (!listo) listo = crearTablas().then(estadoNeutro).then(crearVistaOpiniones)
    .catch((err) => { listo = null; throw err; });
  return listo;
}

// Dias que un partido admite valoraciones desde que se jugo.
export const DIAS_PARA_VALORAR = 14;

// Partidos recientes del jugador y cuantas valoraciones le faltan de cada
// clase. Tres companeros de pista: valorar a los tres completa la clase.
// `matches.date` es texto en dos formatos (DD/MM/AAAA y AAAA-MM-DD); lo que no
// encaja en ninguno queda en NULL y fuera, en vez de romper la consulta.
export async function partidosParaValorar(playerId) {
  const { rows } = await sql`
    WITH mios AS (
      SELECT m.*, CASE
        WHEN m.date ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN m.date::date
        WHEN m.date ~ '^\\d{2}/\\d{2}/\\d{4}$' THEN to_date(m.date, 'DD/MM/YYYY')
      END AS dia
      FROM matches m
      WHERE ${playerId} IN (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id)
        -- Solo partidos jugados: los de liga sin jugar llevan 0-0 (o nada) y
        -- salian en /valorar como «Partido del 05/10» repetido (2026-10-17).
        AND COALESCE(m.set1_team1, 0) + COALESCE(m.set1_team2, 0) > 0
    )
    SELECT m.id, m.date, m.dia::timestamp AT TIME ZONE 'Europe/Madrid' AS jugado_el,
      m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id,
      p1a.name AS p1a, p1b.name AS p1b, p2a.name AS p2a, p2b.name AS p2b,
      ${playerId} IN (m.player1a_id, m.player1b_id) AS en_equipo1,
      3 - COUNT(f.actitud) AS faltan_actitud,
      3 - COUNT(f.nivel) AS faltan_nivel
    FROM mios m
    JOIN players p1a ON p1a.id = m.player1a_id JOIN players p1b ON p1b.id = m.player1b_id
    JOIN players p2a ON p2a.id = m.player2a_id JOIN players p2b ON p2b.id = m.player2b_id
    LEFT JOIN match_feedback f ON f.match_id = m.id AND f.rater_player_id = ${playerId}
      AND f.rated_player_id IN (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id)
    -- El dia de Madrid: el de la base va en UTC y hasta las dos de la
    -- madrugada todavia es ayer.
    WHERE m.dia BETWEEN (now() AT TIME ZONE 'Europe/Madrid')::date - ${DIAS_PARA_VALORAR}::int
      AND (now() AT TIME ZONE 'Europe/Madrid')::date
    GROUP BY m.id, m.date, m.dia, m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id,
      p1a.name, p1b.name, p2a.name, p2b.name
    ORDER BY m.dia DESC, m.id DESC`;
  // Los cuatro nombres van con el id para poder ensenar el partido sin otra
  // consulta. /history lo reconoce por el id desde el 2026-10-17.
  return rows.map((r) => ({
    id: r.id, fecha: r.date, jugadoEl: r.jugado_el, jugadores: [r.p1a, r.p1b, r.p2a, r.p2b],
    jugadoresIds: [r.player1a_id, r.player1b_id, r.player2a_id, r.player2b_id].sort((a, b) => a - b),
    rivales: r.en_equipo1 ? [r.p2a, r.p2b] : [r.p1a, r.p1b],
    faltanActitud: Number(r.faltan_actitud), faltanNivel: Number(r.faltan_nivel)
  }));
}

function diaYMes(fecha) {
  const t = String(fecha || '');
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  return iso ? `${iso[3]}/${iso[2]}` : t.slice(0, 5);
}

// Mismos cuatro jugadores el mismo dia (una revancha, varios sets sueltos):
// un partido por grupo para que la campanita no repita aviso. El orden de los
// partidos en cada grupo no importa para la clave, solo quien jugo y cuando.
function agruparPorDiaYJugadores(pendientes) {
  const grupos = new Map();
  for (const p of pendientes) {
    const clave = `${p.fecha}|${p.jugadoresIds.join(',')}`;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(p);
  }
  return [...grupos.values()];
}

// Lo que la campanita ensena a un jugador: los avisos guardados sin ver y una
// entrada por partido con algo por valorar. Hasta el 2026-10-18 eran dos
// (ambiente y nivel); Adrian pidio una: /valorar ya ensena las dos preguntas.
// Desde el 2026-10-24, los partidos del mismo dia con los mismos cuatro
// jugadores comparten una sola entrada (Adrian: varios partidos, un aviso).
// Con los rivales, para distinguir dos partidos del mismo dia.
export async function avisosDeJugador(playerId) {
  if (!playerId) return [];
  await ensureAvisosSchema();
  // Los de amistosos se juzgan aparte (ai_context/amistosos.md). Un fallo ahí
  // no deja sin campanita.
  const amistosos = await avisosDeAmistosos(playerId).catch((err) => { console.error('avisos: amistosos', err); return []; });
  const items = [...await avisosGuardados(playerId), ...amistosos];
  // Se filtra antes de cortar: cinco partidos ya valorados no tapan uno viejo.
  const pendientes = (await partidosParaValorar(playerId)).filter((p) => p.faltanActitud > 0 || p.faltanNivel > 0);
  for (const grupo of agruparPorDiaYJugadores(pendientes).slice(0, 5)) {
    const ids = grupo.map((p) => p.id).sort((a, b) => a - b);
    const texto = grupo.length > 1
      ? `Valora los partidos del ${diaYMes(grupo[0].fecha)} contra ${grupo[0].rivales.join(' y ')}`
      : `Valora el partido del ${diaYMes(grupo[0].fecha)} contra ${grupo[0].rivales.join(' y ')}`;
    items.push({
      tipo: 'valorar', seccion: 'pendientes', orden: 2, cuando: grupo[0].jugadoEl,
      clave: `valorar:${ids.join(',')}`, texto, enlace: `/valorar?partido=${ids.join(',')}`
    });
  }
  return items;
}

export async function marcarAvisoVisto(playerId, avisoId) {
  await ensureAvisosSchema();
  await sql`UPDATE avisos SET visto_at = now() WHERE id = ${avisoId} AND player_id = ${playerId} AND visto_at IS NULL`;
}

// La unica puerta para guardar un aviso en la campanita de unos jugadores:
// de aqui no se sale sin mandar tambien el push, a la vez. Adrian: toda
// entrada de la campanita tiene que nacer con su push, no por convencion de
// cada sitio que la crea, sino porque no hay otra forma de crearla.
// `evento` pone el titulo del push; por defecto, el del `contexto`.
export async function crearAviso(playerIds, texto, enlace,
  { partidoCanceladoId, contexto, venceEn, evento = contexto?.evento } = {}) {
  await ensureAvisosSchema();
  const destinos = [...new Set(playerIds.filter(Boolean))];
  for (const id of destinos) {
    await sql`INSERT INTO avisos (player_id, texto, enlace, contexto)
      VALUES (${id}, ${texto}, ${enlace}, ${contexto ? JSON.stringify(contexto) : null}::jsonb)`;
  }
  return pushAJugadores(destinos, { texto, enlace, partidoCanceladoId, evento, matchId: contexto?.matchId, venceEn });
}

// A quien se le conto ya este mismo hecho, aunque lo haya visto.
export async function avisadosDe(contexto) {
  await ensureAvisosSchema();
  const { rows } = await sql`
    SELECT DISTINCT player_id FROM avisos WHERE contexto @> ${JSON.stringify(contexto)}::jsonb`;
  return rows.map((r) => r.player_id);
}

// La convocatoria se comprueba al insertar. El cron pudo haberla leído
// antes de que alguien la cancelase. Un aviso sin destinatarios no tiene push.
export async function crearRecordatorio(partidoId, playerIds, texto, enlace, evento, push) {
  await ensureAvisosSchema();
  const { rows } = await sql`
    WITH vigente AS (
      SELECT id FROM partidos_previstos
      WHERE id = ${partidoId} AND cancelado_at IS NULL AND cerrado_at IS NULL
      FOR SHARE
    )
    INSERT INTO avisos (player_id, texto, enlace, recordatorio_partido_id, contexto)
    SELECT DISTINCT pl.player_id, ${texto}, ${enlace}, v.id, ${JSON.stringify({ evento })}::jsonb
    FROM vigente v JOIN partido_plazas pl ON pl.partido_id = v.id
    WHERE pl.player_id = ANY(${playerIds}::integer[])
    RETURNING player_id`;
  if (!rows.length) return false;
  await pushAJugadores(rows.map((r) => r.player_id), { texto, enlace, evento, recordatorioPartidoId: partidoId, ...push });
  return true;
}

// Aviso guardado (campanita) + push a los jugadores del partido, menos a
// quien lo mete: comparten forma el alta y la edicion, solo cambia el verbo.
async function avisarResultado(user, playerIds, fecha, verbo, evento, matchId) {
  const quien = user.player_name || 'Un administrador';
  const texto = `${quien} ${verbo} el resultado de vuestro partido del ${diaYMes(fecha)}. Compruébalo.`;
  await crearAviso(playerIds.filter((id) => id !== user.player_id), texto, '/history', { contexto: { evento, matchId } });
}

// Tras cambiar el resultado de un partido (write.js, editado): un aviso a cada
// jugador del partido, el de antes y el de ahora, menos a quien lo cambio.
export function avisarEdicion(user, playerIds, fecha, matchId) {
  return avisarResultado(user, playerIds, fecha, 'cambió', 'marcador-cambiado', matchId);
}

// Al meter un partido nuevo (write.js, submitResult): hasta el 2026-10-24 solo
// salia el push de «valora a tus companeros» (avisarPartidoNuevo, mas abajo),
// que ni se guarda en la campanita ni dice nada del marcador. Adrian pidio que
// la primera vez que se mete un resultado tambien avise «compruebalo», igual
// que una edicion posterior: sin «antes» que comparar, siempre avisa, lo meta
// un jugador o un administrador.
export function avisarResultadoNuevo(user, playerIds, fecha, matchId) {
  return avisarResultado(user, playerIds, fecha, 'metió', 'marcador-publicado', matchId);
}

// Si el partido aun se puede valorar: un resultado viejo subido hoy no abre
// /valorar, y el push llevaria a un «ese partido no es tuyo».
function seValoraTodavia(fecha) {
  const t = String(fecha || '');
  const p = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t) || /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (!p) return false;
  const [a, m, d] = p[1].length === 4 ? [p[1], p[2], p[3]] : [p[3], p[2], p[1]];
  const dias = (Date.now() - Date.UTC(Number(a), Number(m) - 1, Number(d))) / 86400000;
  return dias > -1 && dias < DIAS_PARA_VALORAR + 1;
}

// Los avisos de valorar no se guardan (se calculan al vuelo), asi que el push
// sale cuando nace el partido: a los otros tres, no a quien lo subio.
export async function avisarPartidoNuevo(user, playerIds, fecha, matchId) {
  if (!seValoraTodavia(fecha)) return;
  const texto = `¿Qué tal el partido del ${diaYMes(fecha)}? Valora a tus compañeros.`;
  await pushAJugadores(playerIds.filter((id) => id !== user.player_id), { texto, enlace: `/valorar?partido=${matchId}`, evento: 'valorar' });
}

// Un torneo entra con todos sus resultados de golpe: un solo push por jugador,
// no uno por partido.
export async function avisarTorneo(nombre, fecha, playerIds) {
  if (!seValoraTodavia(fecha)) return;
  await pushAJugadores(playerIds, { texto: `Ya están los resultados de ${nombre}. Valora a tus compañeros.`, enlace: '/valorar', evento: 'valorar-torneo' });
}

// El «pide entrar» de la campanita de los administradores. La cuenta ya esta
// creada cuando se llama: un fallo aqui no puede convertir el alta en un 500.
export async function avisarAltaPendiente(userId) {
  try {
    const { rows } = await sql`
      SELECT COALESCE(p.name, u.requested_player_name, u.email) AS quien
      FROM users u LEFT JOIN players p ON p.id = u.player_id WHERE u.id = ${userId}`;
    if (rows.length) await pushAAdmins({ texto: `${rows[0].quien} pide entrar`, enlace: '/cuenta', evento: 'alta' });
  } catch (err) {
    console.error('avisos: alta pendiente', err);
  }
}
