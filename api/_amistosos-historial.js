// Los amistosos en el Historial (fase 5 de ai_context/amistosos.md): la lista
// de los jugados, el cambio de tipo de un resultado ya guardado, en las dos
// direcciones, y eliminar uno. Lo ve todo el grupo; cambiarlo o eliminarlo,
// sus jugadores y los administradores, como uno de ranking.
//
// La corrección del marcador de uno apuntado es `resultado-amistoso` con
// `corregir: true` (api/_amistosos-resultado.js).
import { readBody, toInt } from './_db.js';
import { sql } from './_sql.js';
import { usuarioDeLaPeticion } from './_auth.js';
import { amistososJugados } from './_amistosos-lista.js';
import { antesDePasar, pasarAAmistoso } from './_amistosos-pasar.js';
import { problemaParaRanking, guardarComoRanking } from './_amistosos-a-ranking.js';

function error(res, codigo, estado, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
}

async function conSesion(req, res) {
  const user = await usuarioDeLaPeticion(req);
  if (!user) error(res, 'unauthorized', 401, 'Entra en /cuenta para usar la aplicación.');
  return user;
}

const esDeLosSuyos = (user, plazas) => user.role === 'admin' || plazas.some((p) => p.playerId && p.playerId === user.player_id);

// Lo justo para la tabla: las plazas con su nombre y si es invitado, y el
// resultado tal como lo da `resultadoDe`.
function aFila(p, user) {
  return {
    id: p.id,
    empieza: p.empieza,
    plazas: p.plazas.map((x) => ({ puesto: x.puesto, playerId: x.playerId, nombre: x.nombre, invitado: !x.playerId })),
    resultado: p.resultado,
    aMano: p.aMano,
    puedeTocar: esDeLosSuyos(user, p.plazas)
  };
}

async function historial(req, res) {
  const user = await conSesion(req, res);
  if (!user) return;
  const partidos = await amistososJugados(user.player_id);
  res.status(200).json({ ok: true, partidos: partidos.map((p) => aFila(p, user)) });
}

async function antes(req, res) {
  if (!await conSesion(req, res)) return;
  const m = await antesDePasar(toInt(req.query?.matchId));
  if (!m) return error(res, 'not_found', 404, 'Ese partido ya no existe. Recarga el historial.');
  res.status(200).json({ ok: true, valoraciones: m.valoraciones });
}

async function nombreDe(user) {
  if (!user.player_id) return 'Un administrador';
  const { rows } = await sql`SELECT name FROM players WHERE id = ${user.player_id}`;
  return rows[0]?.name || 'Un jugador';
}

async function aAmistoso(req, res) {
  const user = await conSesion(req, res);
  if (!user) return;
  const matchId = toInt((await readBody(req))?.matchId);
  const m = await antesDePasar(matchId);
  if (!m) return error(res, 'not_found', 404, 'Ese partido ya no existe. Recarga el historial.');
  if (m.event_id !== 1) return error(res, 'not_ranked', 409, 'Solo un partido de ranking suelto puede pasar a amistoso: los de torneo y los antiguos no cambian.');
  if (!['bo3_regular', 'bo3_stb'].includes(m.format)) return error(res, 'bad_format', 409, 'Un amistoso se guarda al mejor de tres sets, y este partido es de otro formato.');
  const hecho = await pasarAAmistoso(matchId, user, await nombreDe(user));
  if (!hecho) return error(res, 'forbidden', 403, 'Solo pueden cambiarlo sus jugadores y los administradores.');
  res.status(200).json({ ok: true, id: hecho.id });
}

async function leerAmistoso(id) {
  const { rows } = await sql`
    SELECT a.id, a.a_mano, a.cancelado_at, r.id AS resultado_id, r.pareja_de_1, r.sin_marcador, r.formato,
      r.s11, r.s21, r.s12, r.s22, r.s13, r.s23,
      (SELECT count(pl.player_id)::int FROM amistoso_plazas pl WHERE pl.partido_id = a.id) AS socios,
      (SELECT array_agg(pl.player_id) FROM amistoso_plazas pl WHERE pl.partido_id = a.id) AS jugadores
    FROM amistosos a LEFT JOIN amistoso_partidos r ON r.partido_id = a.id
    WHERE a.id = ${id}`;
  return rows[0] || null;
}

// El rechazo que toca, o null si se puede intentar.
function problemaDe(a, user) {
  if (!a || a.cancelado_at || !a.resultado_id) return ['not_found', 404, 'Ese amistoso ya no está en el historial. Recárgalo.'];
  if (!(user.role === 'admin' || (a.jugadores || []).includes(user.player_id))) return ['forbidden', 403, 'Solo pueden cambiarlo sus jugadores y los administradores.'];
  if (a.socios < 4) return ['guests', 409, 'Con un invitado solo puede ser amistoso.'];
  if (a.sin_marcador) return ['bad_score', 400, 'Para que cuente en el ranking hace falta el marcador: corrígelo antes.'];
  return null;
}

async function aRanking(req, res) {
  const user = await conSesion(req, res);
  if (!user) return;
  const a = await leerAmistoso(toInt((await readBody(req))?.id));
  const problema = problemaDe(a, user);
  if (problema) return error(res, ...problema);
  const data = { format: a.formato === 'bo3_stb' ? 'bo3_stb' : 'bo3_regular' };
  for (const k of ['s11', 's21', 's12', 's22', 's13', 's23']) data[k] = a[k] ?? '';
  const mal = problemaParaRanking(data);
  if (mal) return error(res, 'bad_score', 400, `${mal} Corrígelo antes.`);
  const hecho = await guardarComoRanking(a.id, user, a.pareja_de_1, data, { yaCerrado: true, aMano: a.a_mano });
  if (!hecho) return error(res, 'conflict', 409, 'Ese amistoso ha cambiado mientras tanto. Recarga el historial.');
  res.status(200).json({ ok: true, matchId: hecho.matchId });
}

// Eliminar uno, como en ranking (ai_context/borrado_de_partidos.md). Con
// convocatoria se borra solo el resultado y ella vuelve a «Jugados». Subido a
// mano no hay nada a lo que volver: se borra entero, con los invitados que se
// escribieron para el (sin contacto, enlace, socio ni otro amistoso). La fila
// se bloquea: de dos bajas a la vez, la segunda ya no encuentra resultado.
async function borrarAmistoso(id, user) {
  const { rows } = await sql`
    WITH a AS MATERIALIZED (
      SELECT p.id, p.a_mano FROM amistosos p
      WHERE p.id = ${id} AND p.cancelado_at IS NULL AND p.cerrado_at IS NOT NULL
        AND (${user.role === 'admin'}
          OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${user.player_id}))
      FOR UPDATE
    ), resultado AS (
      DELETE FROM amistoso_partidos r USING a WHERE r.partido_id = a.id RETURNING r.partido_id
    ), reabierta AS (
      UPDATE amistosos p SET cerrado_at = NULL FROM a, resultado r WHERE p.id = a.id AND r.partido_id = a.id AND NOT a.a_mano
    ), sueltos AS (
      DELETE FROM amistoso_invitados i USING amistoso_plazas pl, a, resultado r
      WHERE pl.partido_id = a.id AND r.partido_id = a.id AND a.a_mano AND i.id = pl.invitado_id
        AND i.token_hash IS NULL AND i.correo IS NULL AND i.telefono IS NULL AND i.player_id IS NULL AND i.borrado_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM amistoso_plazas otra WHERE otra.invitado_id = i.id AND otra.partido_id <> a.id)
    ), entero AS (
      DELETE FROM amistosos p USING a, resultado r WHERE p.id = a.id AND r.partido_id = a.id AND a.a_mano
    )
    SELECT a.a_mano FROM a, resultado`;
  return rows[0] || null;
}

async function eliminar(req, res) {
  const user = await conSesion(req, res);
  if (!user) return;
  const id = toInt((await readBody(req))?.id);
  const hecho = await borrarAmistoso(id, user);
  if (hecho) return res.status(200).json({ ok: true, reabierta: !hecho.a_mano });
  const a = await leerAmistoso(id);
  if (!a || a.cancelado_at || !a.resultado_id) return error(res, 'not_found', 404, 'Ese amistoso ya no está en el historial. Recárgalo.');
  return error(res, 'forbidden', 403, 'Solo pueden eliminarlo sus jugadores y los administradores.');
}

export const ACCIONES_DE_HISTORIAL = {
  'historial-amistosos': ['GET', historial],
  'antes-de-pasar': ['GET', antes],
  'pasar-a-amistoso': ['POST', aAmistoso],
  'pasar-a-ranking': ['POST', aRanking],
  'eliminar-amistoso': ['POST', eliminar]
};
