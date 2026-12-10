// Un resultado de ranking ya guardado que pasa a amistoso, desde el Historial
// (fase 5; la fila «Resultado ya guardado» del cambio de tipo en
// ai_context/amistosos.md). Lo piden sus cuatro jugadores y los
// administradores, los mismos que pueden borrarlo.
//
// En una sentencia:
// - El resultado se copia a `amistoso_partidos` con las parejas como en
//   `matches` (puestos 1 y 2 contra 3 y 4).
// - Su convocatoria lo sigue: se muda a amistosos ya jugada y cerrada, sin
//   reabrirse, con sus marcas y sus avisos, y queda anotada la mudanza. Si la
//   convocatoria tiene otros resultados de ranking (un lote), se queda con
//   ellos y el amistoso nace sin convocatoria, como uno subido a mano.
// - Se borra de `matches` con la regla del borrado
//   (`vt_borrar_resultado_v1` en api/_borrar-resultado.js): bajo su mismo
//   cerrojo, y una convocatoria que se queda apunta al siguiente partido de
//   su lote. Sus valoraciones se van con el partido (votan el RD).
//
// Despues, recalcular el rating y avisar en la campanita a los otros tres.
// Un partido de torneo, uno viejo o uno de otro formato no cambia.
import { sql } from './_sql.js';
import { crearAviso } from './_avisos.js';
import { recalcularSinRuido } from './_rating.js';
import { ensureLotes } from './_resultados-lote.js';

const FECHA = "CASE WHEN m.date ~ '^[0-9]{4}-' THEN m.date::date ELSE to_date(m.date, 'DD/MM/YYYY') END";

// Lo que el diálogo cuenta antes de pasarlo: cuántas valoraciones se pierden.
export async function antesDePasar(matchId) {
  const { rows } = await sql`
    SELECT m.id, m.event_id, m.format, (SELECT count(*)::int FROM match_feedback f WHERE f.match_id = m.id) AS valoraciones
    FROM matches m WHERE m.id = ${matchId}`;
  return rows[0] || null;
}

async function mudar(matchId, user) {
  const { rows } = await sql.query(`
    WITH cerrojo AS MATERIALIZED (SELECT pg_advisory_xact_lock(104372323::bigint) AS listo),
    m AS MATERIALIZED (
      SELECT m.*, ${FECHA} AS dia FROM matches m, cerrojo
      WHERE m.id = $1 AND m.event_id = 1 AND m.format IN ('bo3_regular', 'bo3_stb')
        AND ($2 OR $3::int IN (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id))
      FOR UPDATE OF m
    ), conv AS MATERIALIZED (
      SELECT c.* FROM partidos_previstos c, m
      WHERE c.match_id = m.id AND c.cancelado_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM resultados_lote r WHERE r.partido_previsto_id = c.id AND r.match_id <> m.id)
      LIMIT 1
    ), nuevo AS MATERIALIZED (
      INSERT INTO amistosos (empieza_at, duracion_min, sede, sede_libre, niveles, creador_player_id, created_at, cerrado_at, a_mano)
      SELECT COALESCE(c.empieza_at, m.dia::timestamp AT TIME ZONE 'Europe/Madrid'), COALESCE(c.duracion_min, 0),
        COALESCE(c.sede, 'otro'), c.sede_libre, c.niveles, COALESCE(c.creador_player_id, $3, m.player1a_id),
        COALESCE(c.created_at, now()), now(), c.id IS NULL
      FROM m LEFT JOIN conv c ON true
      RETURNING id
    ), plazas AS (
      INSERT INTO amistoso_plazas (partido_id, puesto, player_id)
      SELECT n.id, x.puesto, x.jugador FROM nuevo n, m,
        LATERAL (VALUES (1, m.player1a_id), (2, m.player1b_id), (3, m.player2a_id), (4, m.player2b_id)) x(puesto, jugador)
    ), resultado AS (
      INSERT INTO amistoso_partidos (partido_id, pareja_de_1, sin_marcador, formato, s11, s21, s12, s22, s13, s23, apuntado_por)
      SELECT n.id, 2, false, CASE WHEN m.format = 'bo3_stb' THEN 'bo3_stb' ELSE 'bo3' END,
        m.set1_team1, m.set1_team2, m.set2_team1, m.set2_team2, m.set3_team1, m.set3_team2, $3
      FROM nuevo n, m
    ), marcas AS (
      INSERT INTO amistoso_avisos (partido_id, clave, resuelto_at, omitido)
      SELECT n.id, pa.clave, pa.resuelto_at, pa.omitido FROM nuevo n, conv c, partido_avisos pa WHERE pa.partido_id = c.id
    ), avisos_movidos AS (
      UPDATE avisos a SET contexto = a.contexto || jsonb_build_object('partidoId', n.id),
        enlace = CASE WHEN a.enlace = '/partido?id=' || c.id THEN '/partido?id=' || n.id ELSE a.enlace END
      FROM nuevo n, conv c
      WHERE a.contexto ? 'evento' AND (a.contexto->>'partidoId')::int = c.id
    ), convocatorias AS (
      UPDATE partidos_previstos p
      SET cancelado_at = CASE WHEN p.id IN (SELECT id FROM conv) THEN now() ELSE p.cancelado_at END,
        match_id = (SELECT min(r.match_id) FROM resultados_lote r WHERE r.partido_previsto_id = p.id AND r.match_id <> m.id)
      FROM m WHERE p.match_id = m.id
    ), mudanza AS (
      INSERT INTO amistoso_mudanzas (origen_id, destino_id) SELECT c.id, n.id FROM conv c, nuevo n
    ), borrado AS (
      DELETE FROM matches x USING m, nuevo WHERE x.id = m.id RETURNING x.id
    )
    SELECT n.id, m.date, m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id
    FROM nuevo n, m, borrado`, [matchId, user.role === 'admin', user.player_id || null]);
  return rows[0] || null;
}

// { id } del amistoso nuevo, o null si el partido no existe, no es de
// ranking, no es de este formato o quien lo pide no es de los suyos.
export async function pasarAAmistoso(matchId, user, quien) {
  await ensureLotes();
  const hecho = await mudar(matchId, user);
  if (!hecho) return null;
  await recalcularSinRuido('resultado pasado a amistoso');
  const otros = [hecho.player1a_id, hecho.player1b_id, hecho.player2a_id, hecho.player2b_id]
    .filter((id) => id && id !== user.player_id);
  await crearAviso(otros, `${quien} ha pasado a amistoso el partido del ${hecho.date}: ya no cuenta para el ranking.`,
    '/history?tipo=amistosos').catch((err) => console.error('Aviso de pasar a amistoso', err));
  return { id: hecho.id };
}
