// Un amistoso jugado que, al meter su resultado, se apunta como de ranking
// (la fila «Terminada y sin resolver» del cambio de tipo, en
// ai_context/amistosos.md). Hace falta lo mismo que para ser de ranking
// siempre: los cuatro socios, ningún invitado (uno asociado ya es socio), y el
// marcador completo según `validateBo3Score`.
//
// En una sentencia, como la mudanza de la fase 2 (`api/_mudanza.js`), pero ya
// jugado: el amistoso se cancela sin aviso de cancelación, nace su
// convocatoria de ranking ya cerrada con su resultado, el resultado entra en
// `matches`, plazas, marcas y avisos pasan al nuevo id y la mudanza queda
// anotada, para que el enlace viejo lleve al nuevo. Después, lo de siempre
// tras un resultado de ranking: avisos a los cuatro y recalcular el rating.
import { sql } from './_sql.js';
import { validateBo3Score } from './_score.js';
import { avisarResultadoNuevo, avisarPartidoNuevo } from './_avisos.js';
import { recalcularSinRuido } from './_rating.js';

const numero = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : Number(v));

// El texto del rechazo o null. Lo de los jugadores lo mira la sentencia.
export function problemaParaRanking(data) {
  const problema = validateBo3Score(data);
  return problema ? `Para que cuente en el ranking: ${problema}` : null;
}

// `yaCerrado`: el amistoso ya tenia su resultado apuntado y se pasa desde el
// Historial (fase 5). Entonces lo piden sus jugadores y los administradores,
// como borrar uno de ranking; antes de apuntarlo, tambien quien lo creo.
async function mudarYGuardar(id, user, pareja, data, yaCerrado = false) {
  const s = ['s11', 's21', 's12', 's22', 's13', 's23'].map((k) => numero(data[k]));
  const formato = String(data.format || '').trim().toLowerCase() === 'bo3_stb' ? 'bo3_stb' : 'bo3_regular';
  const { rows } = await sql`
    WITH origen AS MATERIALIZED (
      UPDATE amistosos a SET cancelado_at = now()
      WHERE a.id = ${id} AND a.cancelado_at IS NULL AND NOT a.a_mano
        AND (a.cerrado_at IS NOT NULL) = ${yaCerrado}
        AND a.empieza_at + a.duracion_min * interval '1 minute' <= now()
        AND 4 = (SELECT count(pl.player_id) FROM amistoso_plazas pl WHERE pl.partido_id = a.id)
        AND (${user.role === 'admin'} OR (${!yaCerrado} AND a.creador_player_id = ${user.player_id})
          OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = a.id AND pl.player_id = ${user.player_id}))
      RETURNING a.*
    ), jugadores AS MATERIALIZED (
      SELECT
        max(pl.player_id) FILTER (WHERE pl.puesto = 1) AS p1a,
        max(pl.player_id) FILTER (WHERE pl.puesto = ${pareja}) AS p1b,
        (array_agg(pl.player_id ORDER BY pl.puesto) FILTER (WHERE pl.puesto NOT IN (1, ${pareja})))[1] AS p2a,
        (array_agg(pl.player_id ORDER BY pl.puesto) FILTER (WHERE pl.puesto NOT IN (1, ${pareja})))[2] AS p2b
      FROM amistoso_plazas pl JOIN origen o ON o.id = pl.partido_id
    ), partido AS MATERIALIZED (
      INSERT INTO matches (date, format, event_id, player1a_id, player1b_id, player2a_id, player2b_id,
        set1_team1, set1_team2, set2_team1, set2_team2, set3_team1, set3_team2)
      SELECT to_char(o.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY'), ${formato}, 1, j.p1a, j.p1b, j.p2a, j.p2b,
        ${s[0]}, ${s[1]}, ${s[2]}, ${s[3]}, ${s[4]}, ${s[5]}
      FROM origen o, jugadores j
      RETURNING id, date
    ), nuevo AS MATERIALIZED (
      INSERT INTO partidos_previstos (empieza_at, duracion_min, sede, sede_libre, niveles, tipo, creador_player_id, created_at, cerrado_at, match_id)
      SELECT o.empieza_at, o.duracion_min, o.sede, o.sede_libre, o.niveles, 'ranking', o.creador_player_id, o.created_at, now(), m.id
      FROM origen o, partido m
      RETURNING id
    ), plazas AS (
      INSERT INTO partido_plazas (partido_id, puesto, player_id, apuntado_at)
      SELECT n.id, pl.puesto, pl.player_id, pl.apuntado_at FROM nuevo n, amistoso_plazas pl WHERE pl.partido_id = ${id}
    ), marcas AS (
      INSERT INTO partido_avisos (partido_id, clave, resuelto_at, omitido)
      SELECT n.id, m.clave, m.resuelto_at, m.omitido FROM nuevo n, amistoso_avisos m WHERE m.partido_id = ${id}
    ), avisos_movidos AS (
      UPDATE avisos a SET contexto = a.contexto || jsonb_build_object('partidoId', n.id),
        enlace = CASE WHEN a.enlace = ${'/partido?id=' + id} THEN '/partido?id=' || n.id ELSE a.enlace END
      FROM nuevo n
      WHERE a.contexto ? 'evento' AND (a.contexto->>'partidoId')::int = ${id}
    ), mudanza AS (
      INSERT INTO amistoso_mudanzas (origen_id, destino_id) SELECT ${id}, n.id FROM nuevo n
    )
    SELECT n.id AS nuevo_id, m.id AS match_id, m.date, j.p1a, j.p1b, j.p2a, j.p2b
    FROM nuevo n, partido m, jugadores j`;
  return rows[0] || null;
}

// Uno subido a mano no tuvo convocatoria: no hay a donde mudarla. Se borra
// (plazas y resultado se van con el) y su resultado entra en `matches`.
async function borrarYGuardar(id, user, pareja, data) {
  const s = ['s11', 's21', 's12', 's22', 's13', 's23'].map((k) => numero(data[k]));
  const formato = String(data.format || '').trim().toLowerCase() === 'bo3_stb' ? 'bo3_stb' : 'bo3_regular';
  const { rows } = await sql`
    WITH origen AS MATERIALIZED (
      DELETE FROM amistosos a
      WHERE a.id = ${id} AND a.a_mano AND a.cancelado_at IS NULL
        AND 4 = (SELECT count(pl.player_id) FROM amistoso_plazas pl WHERE pl.partido_id = a.id)
        AND (${user.role === 'admin'}
          OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = a.id AND pl.player_id = ${user.player_id}))
      RETURNING a.*
    ), jugadores AS MATERIALIZED (
      SELECT
        max(pl.player_id) FILTER (WHERE pl.puesto = 1) AS p1a,
        max(pl.player_id) FILTER (WHERE pl.puesto = ${pareja}) AS p1b,
        (array_agg(pl.player_id ORDER BY pl.puesto) FILTER (WHERE pl.puesto NOT IN (1, ${pareja})))[1] AS p2a,
        (array_agg(pl.player_id ORDER BY pl.puesto) FILTER (WHERE pl.puesto NOT IN (1, ${pareja})))[2] AS p2b
      FROM amistoso_plazas pl JOIN origen o ON o.id = pl.partido_id
    )
    INSERT INTO matches (date, format, event_id, player1a_id, player1b_id, player2a_id, player2b_id,
      set1_team1, set1_team2, set2_team1, set2_team2, set3_team1, set3_team2)
    SELECT to_char(o.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY'), ${formato}, 1, j.p1a, j.p1b, j.p2a, j.p2b,
      ${s[0]}, ${s[1]}, ${s[2]}, ${s[3]}, ${s[4]}, ${s[5]}
    FROM origen o, jugadores j
    RETURNING id AS match_id, date, player1a_id AS p1a, player1b_id AS p1b, player2a_id AS p2a, player2b_id AS p2b`;
  return rows[0] || null;
}

// { id, matchId } del partido ya de ranking, o null si no se pudo (y el
// motivo lo dice quien llama). `id` es el de su convocatoria nueva; null si
// se subio a mano y no la tiene.
export async function guardarComoRanking(id, user, pareja, data, { yaCerrado = false, aMano = false } = {}) {
  const hecho = aMano ? await borrarYGuardar(id, user, pareja, data) : await mudarYGuardar(id, user, pareja, data, yaCerrado);
  if (!hecho) return null;
  const jugadores = [hecho.p1a, hecho.p1b, hecho.p2a, hecho.p2b];
  await avisarResultadoNuevo(user, jugadores, hecho.date, hecho.match_id).catch((err) => console.error('Aviso de resultado', err));
  await avisarPartidoNuevo(user, jugadores, hecho.date, hecho.match_id).catch((err) => console.error('Aviso de valoración', err));
  await recalcularSinRuido('amistoso pasado a ranking al meter su resultado');
  return { id: hecho.nuevo_id || null, matchId: hecho.match_id };
}
