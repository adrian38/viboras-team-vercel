import { createHash } from 'node:crypto';
import { sql } from './_sql.js';
import { readBody } from './_db.js';
import { ensurePartidosSchema } from './_partidos.js';
import { partidoDelCuerpo, problemaDelPartido, noJuegaEn } from './_resultado.js';
import { validateBo3Score } from './_score.js';
import { avisarResultadoNuevo, avisarPartidoNuevo } from './_avisos.js';
import { recalcularSinRuido } from './_rating.js';
import { borrarResultado, instalarBorradoDeResultados } from './_borrar-resultado.js';

let esquema;

async function crearTabla() {
  await ensurePartidosSchema();
  await sql`
    CREATE TABLE IF NOT EXISTS resultados_lote (
      lote UUID NOT NULL,
      orden INTEGER NOT NULL,
      usuario_id INTEGER NOT NULL,
      huella TEXT NOT NULL,
      partido_previsto_id INTEGER REFERENCES partidos_previstos(id) ON DELETE SET NULL,
      match_id INTEGER UNIQUE REFERENCES matches(id) ON DELETE SET NULL,
      PRIMARY KEY (lote, orden)
    )`;
  await instalarBorradoDeResultados();
}

export function ensureLotes() {
  if (!esquema) esquema = crearTabla().catch((err) => { esquema = null; throw err; });
  return esquema;
}

async function recuperados(lote, usuario, huella) {
  const { rows } = await sql`
    SELECT match_id FROM resultados_lote
    WHERE lote = ${lote} AND usuario_id = ${usuario} AND huella = ${huella}
    ORDER BY orden`;
  return rows.map(({ match_id }) => match_id);
}

// El cierre, las filas de matches y los vínculos se guardan en la misma
// sentencia. Si ya hay otro envío para la convocatoria, no se inserta nada.
async function guardarLote(lote, huella, previsto, user, partidos) {
  const { rows } = await sql`
    WITH convocatoria AS (
      SELECT p.id FROM partidos_previstos p
      WHERE p.id = ${previsto} AND p.tipo = 'ranking'
        AND p.empieza_at + p.duracion_min * interval '1 minute' <= now()
        AND p.cerrado_at IS NULL AND p.cancelado_at IS NULL
        AND 4 = (SELECT count(*) FROM partido_plazas pl WHERE pl.partido_id = p.id)
        AND (${user.role === 'admin'} OR p.creador_player_id = ${user.player_id} OR EXISTS (
          SELECT 1 FROM partido_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${user.player_id}
        ))
      FOR UPDATE OF p
    ), insertados AS (
      INSERT INTO matches (
        date, format, event_id, player1a_id, player1b_id, player2a_id, player2b_id,
        set1_team1, set1_team2, set2_team1, set2_team2, set3_team1, set3_team2
      )
      SELECT m.date, m.format, 1, m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id, m.s11, m.s21, m.s12, m.s22, m.s13, m.s23
      FROM jsonb_array_elements(${JSON.stringify(partidos)}::jsonb) WITH ORDINALITY AS d(fila, orden)
      CROSS JOIN LATERAL jsonb_to_record(d.fila) AS m(
        date TEXT, format TEXT, p1a_id INTEGER, p1b_id INTEGER, p2a_id INTEGER, p2b_id INTEGER,
        s11 INTEGER, s21 INTEGER, s12 INTEGER, s22 INTEGER, s13 INTEGER, s23 INTEGER
      )
      WHERE ${previsto}::integer IS NULL OR EXISTS (SELECT 1 FROM convocatoria)
      ORDER BY d.orden
      RETURNING id
    ), cierre AS (
      UPDATE partidos_previstos p SET cerrado_at = now(), match_id = (SELECT min(id) FROM insertados)
      FROM convocatoria c WHERE p.id = c.id
      RETURNING p.id
    ), vinculados AS (
      INSERT INTO resultados_lote (lote, orden, usuario_id, huella, partido_previsto_id, match_id)
      SELECT ${lote}, row_number() OVER (ORDER BY id), ${user.id}, ${huella}, ${previsto}, id FROM insertados
      WHERE ${previsto}::integer IS NULL OR EXISTS (SELECT 1 FROM cierre)
      RETURNING orden, match_id
    )
    SELECT match_id FROM vinculados ORDER BY orden`;
  return rows.map(({ match_id }) => match_id);
}

// Un resultado subido sin convocatoria (desde la portada, o en /submit-result
// sin pasar por «Meter resultado») cierra la convocatoria abierta del mismo
// dia con los mismos cuatro, en cualquier orden y pareja. Sin esto seguia en
// «Jugados» pidiendo resultado, y quien la viera lo subia otra vez: un
// partido duplicado. Cierra como mucho una, la que antes empieza. No puede
// tirar la peticion: el resultado ya esta guardado.
export async function cerrarConvocatoriaDe(m, matchId, vinculados = [matchId]) {
  const jugadores = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  if (!matchId || !jugadores.every(Number.isInteger)) return null;
  try {
    await ensureLotes();
    const { rows } = await sql`
      WITH cierre AS (
        UPDATE partidos_previstos p SET cerrado_at = now(), match_id = ${matchId}
        WHERE p.cerrado_at IS NULL AND p.cancelado_at IS NULL AND p.id = (
          SELECT c.id FROM partidos_previstos c
          WHERE c.cerrado_at IS NULL AND c.cancelado_at IS NULL
            AND c.tipo = 'ranking' AND c.empieza_at + c.duracion_min * interval '1 minute' <= now()
            AND ${m.date} IN (to_char(c.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY'),
                              to_char(c.empieza_at AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD'))
            AND (SELECT array_agg(pl.player_id ORDER BY pl.player_id) FROM partido_plazas pl WHERE pl.partido_id = c.id)
              = ${[...jugadores].sort((a, b) => a - b)}::int[]
          ORDER BY c.empieza_at LIMIT 1
        )
        RETURNING p.id
      ), lote AS (
        UPDATE resultados_lote r SET partido_previsto_id = c.id FROM cierre c
        WHERE r.match_id = ANY(${vinculados}::int[]) AND r.partido_previsto_id IS NULL
      )
      SELECT id FROM cierre`;
    return rows.length ? rows[0].id : null;
  } catch (err) {
    console.error('Cierre de la convocatoria del resultado', err);
    return null;
  }
}

// Que convocatorias abiertas tienen ya su resultado sin enlazar: la busqueda
// de `cerrarConvocatoriasYaJugadas`, aparte como INSTANTES porque la usa tambien
// la vista `cron_pendientes` (_pendientes.js). Lo que hay que cerrar sale en
// `parejas` (id de la convocatoria, match_id).
export const CONVOCATORIAS_YA_JUGADAS = `
    abiertas AS (
      SELECT c.id, c.empieza_at,
        to_char(c.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY') AS dia,
        to_char(c.empieza_at AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD') AS dia_iso,
        (SELECT array_agg(pl.player_id ORDER BY pl.player_id) FROM partido_plazas pl WHERE pl.partido_id = c.id) AS jugadores
      FROM partidos_previstos c
      WHERE c.cerrado_at IS NULL AND c.cancelado_at IS NULL AND c.tipo = 'ranking'
        AND c.empieza_at + c.duracion_min * interval '1 minute' <= now()
    ), libres AS (
      SELECT m.id, m.date,
        ARRAY(SELECT unnest(ARRAY[m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id]) ORDER BY 1) AS jugadores
      FROM matches m
      WHERE m.event_id = 1
        AND COALESCE(m.set1_team1, 0) + COALESCE(m.set1_team2, 0) > 0
        AND NOT EXISTS (SELECT 1 FROM partidos_previstos p WHERE p.match_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM resultados_lote r WHERE r.match_id = m.id AND r.partido_previsto_id IS NOT NULL)
    ), por_convocatoria AS (
      SELECT DISTINCT ON (a.id) a.id, a.empieza_at, l.id AS match_id
      FROM abiertas a JOIN libres l
        ON l.date IN (a.dia, a.dia_iso) AND cardinality(a.jugadores) = 4 AND l.jugadores = a.jugadores
      ORDER BY a.id, l.id
    ), parejas AS (
      SELECT DISTINCT ON (match_id) id, match_id FROM por_convocatoria ORDER BY match_id, empieza_at, id
    )`;

// La misma regla que `cerrarConvocatoriaDe`, pero mirando hacia atras: cierra
// la convocatoria abierta que ya tiene su resultado en `matches` sin enlazar.
// Existe porque el cierre al subir solo llego a produccion el 2026-12-07, y la
// convocatoria del 03/12 de las 17:00 se quedo en «Jugados» pidiendo un
// resultado que ya contaba en el rating (el partido 86). Corre en cada pasada
// del cron, asi que tambien arregla un resultado corregido despues en el
// Historial. Solo partidos sueltos (evento 1) con marcador, y ninguno que ya
// cierre otra convocatoria o venga de un lote con la suya. Cada convocatoria
// toma el primer partido; cada partido cierra como mucho una, la que antes
// empieza. Devuelve cuantas cerro.
export async function cerrarConvocatoriasYaJugadas() {
  await ensureLotes();
  const { rows } = await sql.query(`
    WITH ${CONVOCATORIAS_YA_JUGADAS}
    UPDATE partidos_previstos p SET cerrado_at = now(), match_id = parejas.match_id
    FROM parejas
    WHERE p.id = parejas.id AND p.cerrado_at IS NULL AND p.cancelado_at IS NULL
    RETURNING p.id`);
  return rows.length;
}

// En un lote, dos partidos del mismo dia con los mismos cuatro son revanchas
// de una sola convocatoria: la cierra el primero.
async function cerrarConvocatorias(partidos, ids) {
  const grupos = new Map();
  for (const [i, m] of partidos.entries()) {
    const clave = [m.date, ...[m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id].sort((a, b) => a - b)].join('|');
    if (!grupos.has(clave)) grupos.set(clave, { partido: m, ids: [] });
    grupos.get(clave).ids.push(ids[i]);
  }
  for (const { partido, ids: grupo } of grupos.values()) {
    await cerrarConvocatoriaDe(partido, grupo[0], grupo);
  }
}

export async function borrarResultadoConConvocatoria(id, fecha, jugadores) {
  await ensureLotes();
  return borrarResultado(id, fecha, jugadores);
}

async function guardarORecuperar(lote, huella, previsto, user, partidos) {
  try {
    const ids = await guardarLote(lote, huella, previsto, user, partidos);
    if (ids.length) return { ids, nuevos: true };
  } catch (err) {
    if (err.code !== '23505' || err.constraint !== 'resultados_lote_pkey') throw err;
  }
  return { ids: await recuperados(lote, user.id, huella), nuevos: false };
}

async function preparar(resultados, user) {
  const partidos = [];
  for (const [indice, resultado] of resultados.entries()) {
    if (!resultado || typeof resultado !== 'object' || Array.isArray(resultado) || resultado._original) {
      return { indice, message: 'Revisa los datos de este partido.' };
    }
    const marcador = validateBo3Score(resultado);
    if (marcador) return { indice, message: marcador };
    const partido = await partidoDelCuerpo(resultado);
    const problema = problemaDelPartido(partido);
    if (problema) return { indice, message: problema };
    const ajeno = noJuegaEn(user, partido);
    if (ajeno) return { indice, message: ajeno, estado: 403 };
    partidos.push(partido);
  }
  return { partidos };
}

// Con `previsto`, cada resultado tiene que ser de esa convocatoria: el mismo
// dia y los mismos cuatro, en cualquier pareja. Es la regla con la que
// `cerrarConvocatoriaDe` reconoce un resultado subido sin convocatoria. Hasta
// el 2026-12-07 no se miraba, y como en /submit-result los nombres y la fecha
// se pueden cambiar, un resultado de otros cuatro u otro dia cerraba la
// convocatoria. Las plazas ya no cambian: solo se sube cuando ha terminado.
// Devuelve { indice, message } del primero que no cuadra, o null.
async function convocatoriaDe({ previsto = null, resultado = null }) {
  const { rows } = await sql`
    SELECT to_char(p.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY') AS dia,
      (SELECT array_agg(pl.player_id ORDER BY pl.player_id) FROM partido_plazas pl WHERE pl.partido_id = p.id) AS jugadores
    FROM partidos_previstos p
    WHERE p.id = ${previsto} OR p.match_id = ${resultado} OR p.id IN (
      SELECT partido_previsto_id FROM resultados_lote WHERE match_id = ${resultado}
    )`;
  return rows;
}

function ajenoALaConvocatoria(convocatorias, partidos) {
  // Si no existe, decide guardarLote con su 409, como hasta ahora.
  for (const { dia, jugadores } of convocatorias) {
    const suyos = (jugadores || []).join(',');
    for (const [indice, m] of partidos.entries()) {
      if (m.date !== dia) return { indice, message: `Este resultado es de otro día: el partido convocado fue el ${dia}.` };
      const estos = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id].sort((a, b) => a - b).join(',');
      if (estos !== suyos) return { indice, message: 'Estos cuatro no son los del partido convocado. Revisa los nombres.' };
    }
  }
  return null;
}

export async function conflictoDeConvocatoria(resultado, partido) {
  await ensureLotes();
  return ajenoALaConvocatoria(await convocatoriaDe({ resultado }), [partido]);
}

async function avisarLote(user, partidos, ids) {
  for (const [i, m] of partidos.entries()) {
    const jugadores = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
    await avisarResultadoNuevo(user, jugadores, m.date, ids[i]).catch((err) => console.error('Aviso de resultado', err));
    await avisarPartidoNuevo(user, jugadores, m.date, ids[i]).catch((err) => console.error('Aviso de valoración', err));
  }
  await recalcularSinRuido('resultados nuevos');
}

function responderLote(res, ids) {
  if (ids.includes(null)) {
    return res.status(409).json({
      ok: false,
      message: 'Se ha borrado algún resultado de este envío. Revisa el Historial antes de volver a registrar un resultado.'
    });
  }
  return res.status(200).json({ ok: true, matchIds: ids });
}

export async function submitResults(req, res, user) {
  try {
    const { lote, previsto = null, resultados } = (await readBody(req)) || {};
    if (typeof lote !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(lote)
      || (previsto !== null && (!Number.isInteger(previsto) || previsto <= 0))
      || !Array.isArray(resultados) || !resultados.length) {
      return res.status(400).json({ ok: false, message: 'Revisa los datos del envío.' });
    }
    await ensureLotes();
    const huella = createHash('sha256').update(JSON.stringify({ previsto, resultados })).digest('hex');
    const guardados = await recuperados(lote, user.id, huella);
    if (guardados.length) return responderLote(res, guardados);

    const { partidos, indice, message, estado = 400 } = await preparar(resultados, user);
    if (message) return res.status(estado).json({ ok: false, indice, message });
    const ajeno = previsto ? ajenoALaConvocatoria(await convocatoriaDe({ previsto }), partidos) : null;
    if (ajeno) return res.status(400).json({ ok: false, ...ajeno });
    const { ids, nuevos } = await guardarORecuperar(lote, huella, previsto, user, partidos);
    if (!ids.length) {
      return res.status(409).json({
        ok: false,
        message: previsto ? 'Solo se pueden registrar resultados de una convocatoria de ranking abierta que ya haya terminado y tenga las cuatro plazas ocupadas.' : 'Este envío ya existe. Recarga antes de volver a guardar.'
      });
    }
    if (nuevos && !previsto) await cerrarConvocatorias(partidos, ids);
    if (nuevos) await avisarLote(user, partidos, ids);
    return responderLote(res, ids);
  } catch (err) {
    console.error('write:submitResults error', err);
    return res.status(500).json({ ok: false, message: 'No se pudo guardar. Inténtalo otra vez.' });
  }
}
