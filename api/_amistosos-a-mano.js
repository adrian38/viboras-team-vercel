// Subir a mano amistosos ya jugados, desde /submit-result con «Amistoso»
// (fase 5 de ai_context/amistosos.md). Como la subida de ranking: un lote de
// partidos, cada uno con su fecha, sus cuatro y su marcador, que sube uno de
// los cuatro o un administrador. Lo propio:
//
// - Cada puesto es un socio (por su nombre, como en ranking) o un invitado,
//   con nombre y nivel y sin contacto: el contacto solo lo da el invitado.
// - El marcador puede quedarse a medias, pero tiene que estar: en una subida
//   a mano es lo unico que dice como quedo.
// - Con los cuatro socios, el mismo dia que una convocatoria amistosa
//   terminada y sin apuntar de esos cuatro, el resultado es de ella y la
//   cierra, como `cerrarConvocatoriaDe` con las de ranking. Si no, nace un
//   amistoso sin convocatoria (`a_mano`).
// - Con `previsto` de una convocatoria de ranking terminada, el primero del
//   lote la muda a amistosos ya jugada: es como se apunta de amistoso un
//   partido convocado de ranking.
// - `lote` y su indice hacen que reenviar la misma subida no la repita.
//
// No avisa a nadie ni toca el rating: no cuenta para nada.
import { readBody, getPlayerId } from './_db.js';
import { sql } from './_sql.js';
import { usuarioDeLaPeticion } from './_auth.js';
import { leerInvitado } from './_invitados.js';
import { leerMarcadorAmistoso } from './_amistosos-marcador.js';
import { fechaValida } from './_resultado.js';
import { esAmistoso } from './_amistosos.js';

const PUESTOS = ['p1a', 'p1b', 'p2a', 'p2b'];
const LOTE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

class Rechazo extends Error {
  constructor(message, estado = 400) { super(message); this.estado = estado; }
}

async function puestoDe(valor) {
  if (valor && typeof valor === 'object') {
    const leido = leerInvitado({ nombre: valor.invitado?.nombre, nivel: valor.invitado?.nivel });
    if (leido.error?.[0] === 'bad_name') throw new Rechazo('Escribe el nombre del invitado, de 2 a 40 letras y sin signos raros.');
    if (leido.error) throw new Rechazo('Elige el nivel del invitado.');
    return { invitado: { nombre: leido.datos.nombre, nivel: leido.datos.nivel } };
  }
  const playerId = await getPlayerId(valor);
  if (!playerId) throw new Rechazo('Elige los cuatro jugadores: algún socio no está en la lista.');
  return { playerId };
}

// Un partido del cuerpo, comprobado entero, o un Rechazo.
async function leerPartido(r, user) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Rechazo('Revisa los datos de este partido.');
  const date = String(r.date || '').trim();
  if (!fechaValida(date)) throw new Rechazo('La fecha no vale. Tiene que ser DD/MM/AAAA.');
  if (date.split('/').reverse().join('-') > hoyEnMadrid()) throw new Rechazo('La fecha del resultado no puede ser futura.');
  const puestos = [];
  for (const clave of PUESTOS) puestos.push(await puestoDe(r[clave]));
  const socios = puestos.filter((p) => p.playerId).map((p) => p.playerId);
  if (new Set(socios).size !== socios.length) throw new Rechazo('Un jugador no puede estar dos veces en el mismo partido.');
  if (!socios.length) throw new Rechazo('Al menos uno de los cuatro tiene que ser del grupo.');
  if (user.role !== 'admin' && !socios.includes(user.player_id)) {
    throw new Rechazo('Solo puedes subir partidos en los que juegas. Si no jugaste, que lo suba uno de los cuatro o un administrador.', 403);
  }
  const vacio = (k) => r[k] === undefined || r[k] === null || String(r[k]).trim() === '';
  const leido = vacio('s11') && vacio('s21') ? { sets: [] } : leerMarcadorAmistoso(r);
  if (leido.problema) throw new Rechazo(leido.problema);
  if (!leido.sets.length) throw new Rechazo('Apunta el marcador, aunque sea a medias: en una subida a mano es lo único que dice cómo quedó.');
  return { date, puestos, socios, leido };
}

// Con las plazas de una convocatoria (puesto -> socio): con quien jugo el del
// puesto 1 y los juegos vistos desde su pareja, que es como los guarda
// `amistoso_partidos`.
function orientar(partido, plazas) {
  const primero = plazas.find((p) => p.puesto === 1).player_id;
  const ids = partido.puestos.map((p) => p.playerId);
  const enUno = ids.slice(0, 2).includes(primero);
  const pareja = (enUno ? ids.slice(0, 2) : ids.slice(2)).find((id) => id !== primero);
  const sets = enUno ? partido.leido.sets : partido.leido.sets.map(([a, b]) => [b, a]);
  return { pareja: plazas.find((p) => p.player_id === pareja).puesto, sets };
}

const juegos = (sets) => [0, 1, 2].flatMap((i) => sets[i] || [null, null]);

// La convocatoria amistosa abierta y terminada de ese dia con esos cuatro
// socios, con sus plazas, o null.
async function convocatoriaAbierta(partido) {
  if (partido.socios.length !== 4) return null;
  const { rows } = await sql`
    SELECT a.id, (SELECT json_agg(json_build_object('puesto', pl.puesto, 'player_id', pl.player_id))
      FROM amistoso_plazas pl WHERE pl.partido_id = a.id) AS plazas
    FROM amistosos a
    WHERE a.cancelado_at IS NULL AND a.cerrado_at IS NULL AND NOT a.a_mano
      AND a.empieza_at + a.duracion_min * interval '1 minute' <= now()
      AND to_char(a.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY') = ${partido.date}
      AND (SELECT array_agg(pl.player_id ORDER BY pl.player_id) FROM amistoso_plazas pl WHERE pl.partido_id = a.id)
        = ${[...partido.socios].sort((x, y) => x - y)}::int[]
    ORDER BY a.empieza_at LIMIT 1`;
  return rows[0] || null;
}

async function cerrarConvocatoria(conv, partido, user, lote, indice) {
  const { pareja, sets } = orientar(partido, conv.plazas);
  const s = juegos(sets);
  const { rows } = await sql`
    WITH cierre AS (
      UPDATE amistosos a SET cerrado_at = now() WHERE a.id = ${conv.id} AND a.cerrado_at IS NULL AND a.cancelado_at IS NULL RETURNING a.id
    )
    INSERT INTO amistoso_partidos (partido_id, pareja_de_1, sin_marcador, formato, s11, s21, s12, s22, s13, s23, apuntado_por, lote, lote_indice)
    SELECT id, ${pareja}, false, ${partido.leido.formato}, ${s[0]}, ${s[1]}, ${s[2]}, ${s[3]}, ${s[4]}, ${s[5]}, ${user.player_id}, ${lote}, ${indice}
    FROM cierre RETURNING partido_id`;
  return rows[0]?.partido_id || null;
}

// Uno sin convocatoria: el amistoso ya cerrado, sus invitados, sus plazas y
// su resultado, en una sentencia.
async function crearAMano(partido, user, lote, indice) {
  const v = [partido.date, user.player_id || partido.socios[0], partido.leido.formato, user.player_id, lote, indice,
    ...juegos(partido.leido.sets)];
  const ctes = partido.puestos.map((p, i) => {
    v.push(p.invitado?.nombre ?? null, p.invitado?.nivel ?? null, p.playerId ?? null);
    const [n, l] = [v.length - 2, v.length - 1];
    return `g${i + 1} AS (INSERT INTO amistoso_invitados (nombre, nivel) SELECT $${n}::text, $${l}::text WHERE $${n}::text IS NOT NULL RETURNING id)`;
  });
  const plazas = partido.puestos.map((p, i) => `SELECT n.id, ${i + 1}, $${15 + i * 3}::int, (SELECT id FROM g${i + 1}) FROM nuevo n`);
  const { rows } = await sql.query(`
    WITH nuevo AS (
      INSERT INTO amistosos (empieza_at, duracion_min, sede, creador_player_id, cerrado_at, a_mano)
      VALUES (to_date($1, 'DD/MM/YYYY')::timestamp AT TIME ZONE 'Europe/Madrid', 0, 'otro', $2, now(), true) RETURNING id
    ), ${ctes.join(', ')},
    plazas AS (INSERT INTO amistoso_plazas (partido_id, puesto, player_id, invitado_id) ${plazas.join(' UNION ALL ')}),
    resultado AS (
      INSERT INTO amistoso_partidos (partido_id, pareja_de_1, sin_marcador, formato, s11, s21, s12, s22, s13, s23, apuntado_por, lote, lote_indice)
      SELECT n.id, 2, false, $3, $7::smallint, $8::smallint, $9::smallint, $10::smallint, $11::smallint, $12::smallint, $4, $5, $6 FROM nuevo n
    )
    SELECT id FROM nuevo`, v);
  return rows[0].id;
}

// Una convocatoria de ranking terminada y sin resultado, apuntada como
// amistoso: se muda ya jugada, como la mudanza de la fase 2
// (`api/_mudanza.js`), y el primero del lote es su resultado. Tienen que ser
// sus cuatro y su dia, y quien sube, de los suyos, quien la creo o un
// administrador.
async function mudarConvocatoria(previsto, partido, user, lote) {
  const { rows: plazas } = await sql`SELECT puesto, player_id FROM partido_plazas WHERE partido_id = ${previsto}`;
  if (plazas.length !== 4 || partido.socios.length !== 4) return null;
  const { pareja, sets } = orientar(partido, plazas);
  const s = juegos(sets);
  const { rows } = await sql`
    WITH origen AS MATERIALIZED (
      UPDATE partidos_previstos p SET cancelado_at = now()
      WHERE p.id = ${previsto} AND p.cancelado_at IS NULL AND p.cerrado_at IS NULL
        AND p.empieza_at + p.duracion_min * interval '1 minute' <= now()
        AND to_char(p.empieza_at AT TIME ZONE 'Europe/Madrid', 'DD/MM/YYYY') = ${partido.date}
        AND (SELECT array_agg(pl.player_id ORDER BY pl.player_id) FROM partido_plazas pl WHERE pl.partido_id = p.id)
          = ${[...partido.socios].sort((x, y) => x - y)}::int[]
        AND (${user.role === 'admin'} OR p.creador_player_id = ${user.player_id}
          OR EXISTS (SELECT 1 FROM partido_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${user.player_id}))
      RETURNING p.*
    ), nuevo AS MATERIALIZED (
      INSERT INTO amistosos (empieza_at, duracion_min, sede, sede_libre, niveles, creador_player_id, created_at, cerrado_at)
      SELECT o.empieza_at, o.duracion_min, o.sede, o.sede_libre, o.niveles, o.creador_player_id, o.created_at, now() FROM origen o
      RETURNING id
    ), plazas AS (
      INSERT INTO amistoso_plazas (partido_id, puesto, player_id, apuntado_at)
      SELECT n.id, pl.puesto, pl.player_id, pl.apuntado_at FROM nuevo n, partido_plazas pl WHERE pl.partido_id = ${previsto}
    ), marcas AS (
      INSERT INTO amistoso_avisos (partido_id, clave, resuelto_at, omitido)
      SELECT n.id, m.clave, m.resuelto_at, m.omitido FROM nuevo n, partido_avisos m WHERE m.partido_id = ${previsto}
    ), avisos_movidos AS (
      UPDATE avisos a SET contexto = a.contexto || jsonb_build_object('partidoId', n.id),
        enlace = CASE WHEN a.enlace = ${'/partido?id=' + previsto} THEN '/partido?id=' || n.id ELSE a.enlace END
      FROM nuevo n
      WHERE a.contexto ? 'evento' AND (a.contexto->>'partidoId')::int = ${previsto}
    ), mudanza AS (
      INSERT INTO amistoso_mudanzas (origen_id, destino_id) SELECT ${previsto}, n.id FROM nuevo n
    ), resultado AS (
      INSERT INTO amistoso_partidos (partido_id, pareja_de_1, sin_marcador, formato, s11, s21, s12, s22, s13, s23, apuntado_por, lote, lote_indice)
      SELECT n.id, ${pareja}, false, ${partido.leido.formato}, ${s[0]}, ${s[1]}, ${s[2]}, ${s[3]}, ${s[4]}, ${s[5]}, ${user.player_id}, ${lote}, 0
      FROM nuevo n
    )
    SELECT id FROM nuevo`;
  return rows[0]?.id || null;
}

async function yaGuardado(lote, indice) {
  const { rows } = await sql`SELECT partido_id FROM amistoso_partidos WHERE lote = ${lote} AND lote_indice = ${indice}`;
  return rows[0]?.partido_id || null;
}

// Uno del lote: el id del amistoso donde quedo, o un Rechazo.
async function guardarUno(partido, user, lote, indice, previsto) {
  const hecho = await yaGuardado(lote, indice);
  if (hecho) return hecho;
  if (previsto && indice === 0) {
    const id = await mudarConvocatoria(previsto, partido, user, lote);
    if (!id) throw new Rechazo('Solo se puede apuntar como amistoso una convocatoria que ya terminó y no tiene resultado, con sus cuatro y su día.', 409);
    return id;
  }
  const conv = await convocatoriaAbierta(partido);
  return (conv && await cerrarConvocatoria(conv, partido, user, lote, indice)) || crearAMano(partido, user, lote, indice);
}

function error(res, estado, message, indice) {
  res.status(estado).json({ ok: false, message, ...(indice === undefined ? {} : { indice }) });
}

async function subirAMano(req, res) {
  const user = await usuarioDeLaPeticion(req);
  if (!user) return error(res, 401, 'Entra en /cuenta para usar la aplicación.');
  const { lote, previsto = null, resultados } = (await readBody(req)) || {};
  if (typeof lote !== 'string' || !LOTE.test(lote) || !Array.isArray(resultados) || !resultados.length || resultados.length > 20
    || (previsto !== null && (!Number.isInteger(previsto) || previsto <= 0 || esAmistoso(previsto)))) {
    return error(res, 400, 'Revisa los datos del envío.');
  }
  const partidos = [];
  for (const [indice, r] of resultados.entries()) {
    try { partidos.push(await leerPartido(r, user)); } catch (e) {
      if (e instanceof Rechazo) return error(res, e.estado, e.message, indice);
      throw e;
    }
  }
  const ids = [];
  for (const [indice, partido] of partidos.entries()) {
    try { ids.push(await guardarUno(partido, user, lote, indice, previsto)); } catch (e) {
      if (e instanceof Rechazo) return error(res, e.estado, e.message, indice);
      if (e.code === '23505') { ids.push(await yaGuardado(lote, indice)); continue; }
      throw e;
    }
  }
  res.status(200).json({ ok: true, ids });
}

export const ACCIONES_A_MANO = {
  'amistosos-a-mano': ['POST', subirAMano]
};
