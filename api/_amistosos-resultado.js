// Apuntar lo que paso en un amistoso jugado (fase 4): el marcador, aunque
// sea a medias, o que se jugo sin marcador. Lo apuntan quien lo creo, los
// socios que jugaron y los administradores, como el resultado de uno de
// ranking. Hay una sola marca por partido: guardarla cierra la convocatoria
// en la misma sentencia, y el partido sale de «Jugados».
//
// «No se jugo» no esta aqui: es `cancelar`, como en los de ranking.
//
// Nada de esto toca `matches` ni el rating, salvo que se apunte como de
// ranking (`tipo: 'ranking'`): eso lo hace api/_amistosos-a-ranking.js.
// Detalle: ai_context/amistosos.md.
import { readBody, toInt } from './_db.js';
import { sql } from './_sql.js';
import { usuarioDeLaPeticion } from './_auth.js';
import { leerMarcadorAmistoso } from './_amistosos-marcador.js';
import { problemaParaRanking, guardarComoRanking } from './_amistosos-a-ranking.js';

function error(res, codigo, estado, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
}

async function guardar(id, user, pareja, leido) {
  const s = (i, j) => leido.sets[i]?.[j] ?? null;
  const { rows } = await sql`
    WITH p AS (
      SELECT a.id FROM amistosos a
      WHERE a.id = ${id} AND a.cancelado_at IS NULL AND a.cerrado_at IS NULL
        AND a.empieza_at + a.duracion_min * interval '1 minute' <= now()
        AND (SELECT count(*) FROM amistoso_plazas pl WHERE pl.partido_id = a.id) = 4
        AND (${user.role === 'admin'} OR a.creador_player_id = ${user.player_id}
          OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = a.id AND pl.player_id = ${user.player_id}))
      FOR UPDATE
    ), cierre AS (
      UPDATE amistosos a SET cerrado_at = now() FROM p WHERE a.id = p.id RETURNING a.id
    )
    INSERT INTO amistoso_partidos (partido_id, pareja_de_1, sin_marcador, formato, s11, s21, s12, s22, s13, s23, apuntado_por)
    SELECT id, ${pareja}, ${!leido.sets.length}, ${leido.formato}, ${s(0, 0)}, ${s(0, 1)}, ${s(1, 0)}, ${s(1, 1)}, ${s(2, 0)}, ${s(2, 1)}, ${user.player_id}
    FROM cierre
    RETURNING id`;
  return rows.length > 0;
}

// Fase 5: corregir el que ya estaba apuntado, desde el Historial. Lo hacen
// sus jugadores y los administradores, como editar uno de ranking. No lo
// reabre ni cambia su tipo: eso es `pasar-a-ranking`.
async function corregir(id, user, pareja, leido) {
  const s = (i, j) => leido.sets[i]?.[j] ?? null;
  const { rows } = await sql`
    UPDATE amistoso_partidos r
    SET pareja_de_1 = ${pareja}, sin_marcador = ${!leido.sets.length}, formato = ${leido.formato},
      s11 = ${s(0, 0)}, s21 = ${s(0, 1)}, s12 = ${s(1, 0)}, s22 = ${s(1, 1)}, s13 = ${s(2, 0)}, s23 = ${s(2, 1)},
      apuntado_por = ${user.player_id}
    FROM amistosos a
    WHERE r.partido_id = a.id AND a.id = ${id} AND a.cancelado_at IS NULL AND a.cerrado_at IS NOT NULL
      AND (${user.role === 'admin'}
        OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = a.id AND pl.player_id = ${user.player_id}))
    RETURNING r.id`;
  return rows.length > 0;
}

async function motivoAlCorregir(res, id) {
  const { rows } = await sql`
    SELECT a.cancelado_at, EXISTS (SELECT 1 FROM amistoso_partidos r WHERE r.partido_id = a.id) AS apuntado
    FROM amistosos a WHERE a.id = ${id}`;
  if (!rows[0] || rows[0].cancelado_at || !rows[0].apuntado) return error(res, 'not_found', 404, 'Ese amistoso ya no está en el historial. Recárgalo.');
  return error(res, 'forbidden', 403, 'Solo pueden corregirlo sus jugadores y los administradores.');
}

// Por que no se guardo: se mira despues, solo para decirlo bien. El permiso
// va antes que lo que hay dentro: a quien no puede apuntarlo no se le cuenta
// si hay invitados.
async function motivo(res, id, user, aRanking = false) {
  const { rows } = await sql`
    SELECT a.cancelado_at, a.cerrado_at, a.empieza_at + a.duracion_min * interval '1 minute' <= now() AS terminado,
      (SELECT count(*)::int FROM amistoso_plazas pl WHERE pl.partido_id = a.id) AS ocupadas,
      (SELECT count(*)::int FROM amistoso_plazas pl WHERE pl.partido_id = a.id AND pl.player_id IS NULL) AS invitados,
      (${user.role === 'admin'} OR a.creador_player_id = ${user.player_id}
        OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = a.id AND pl.player_id = ${user.player_id})) AS puede
    FROM amistosos a WHERE a.id = ${id}`;
  const a = rows[0];
  if (!a) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  if (a.cancelado_at || a.cerrado_at) return error(res, 'closed', 409, 'Ese partido ya tiene apuntado lo que pasó, o se quitó.');
  if (!a.terminado) return error(res, 'not_finished', 409, 'Ese partido todavía no ha terminado.');
  if (a.ocupadas < 4) return error(res, 'incomplete', 409, 'Se quedó sin los cuatro: no hay resultado que apuntar.');
  if (!a.puede) return error(res, 'forbidden', 403, 'Lo apuntan quien lo creó, los que jugaron y los administradores.');
  if (aRanking && a.invitados) return error(res, 'guests', 409, 'Con un invitado solo puede ser amistoso.');
  return error(res, 'closed', 409, 'Ese partido ya tiene apuntado lo que pasó, o se quitó.');
}

async function apuntarResultado(req, res) {
  const user = await usuarioDeLaPeticion(req);
  if (!user) return error(res, 'unauthorized', 401, 'Entra en /cuenta para usar la aplicación.');
  if (!user.player_id) return error(res, 'no_player', 403, 'Tu cuenta todavía no está enlazada con un jugador.');
  const data = await readBody(req);
  const id = toInt(data?.id);
  const pareja = data?.parejaDe1 === undefined ? 2 : toInt(data.parejaDe1);
  if (![2, 3, 4].includes(pareja)) return error(res, 'bad_pair', 400, 'Elige con quién jugó el del primer puesto.');
  if (data?.tipo !== undefined && !['amistoso', 'ranking'].includes(data.tipo)) return error(res, 'bad_type', 400, 'El tipo es amistoso o ranking.');
  const leido = data?.sinMarcador === true ? { sets: [], formato: 'bo3' } : leerMarcadorAmistoso(data);
  if (leido.problema && (data?.tipo !== 'ranking' || data?.corregir === true)) return error(res, 'bad_score', 400, leido.problema);
  if (data?.corregir === true) {
    if (!await corregir(id, user, pareja, leido)) return motivoAlCorregir(res, id);
    return res.status(200).json({ ok: true, terminado: Boolean(leido.terminado) });
  }
  if (data?.tipo === 'ranking') return apuntarComoRanking(res, id, user, pareja, data);
  if (!await guardar(id, user, pareja, leido)) return motivo(res, id, user);
  res.status(200).json({ ok: true, terminado: Boolean(leido.terminado) });
}

async function apuntarComoRanking(res, id, user, pareja, data) {
  if (data.sinMarcador === true) return error(res, 'bad_score', 400, 'Para que cuente en el ranking hace falta el marcador.');
  const problema = problemaParaRanking(data);
  if (problema) return error(res, 'bad_score', 400, problema);
  const hecho = await guardarComoRanking(id, user, pareja, data);
  if (!hecho) return motivo(res, id, user, true);
  res.status(200).json({ ok: true, terminado: true, tipo: 'ranking', id: hecho.id, matchId: hecho.matchId });
}

export const ACCIONES_DE_RESULTADO = {
  'resultado-amistoso': ['POST', apuntarResultado]
};
