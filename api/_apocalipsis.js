// El Apocalipsis contra la base: esquema, leer, guardar la configuracion,
// empezar el torneo y poner al dia las jornadas eliminatorias.
//
// Igual que el pozo (api/_pozo.js), el torneo es una fila de `events` con su
// configuracion en JSONB y sus partidos son filas normales de `matches`, con
// `round`, `court` y los juegos en `set1_team1` / `set1_team2`. Lo que el
// pozo no tiene y esto si —parejas, grupos, lados del torneo, desempates a
// mano— vive en `events.apocalipsis_config`, que solo lee este modulo.
//
// Quien llame a ensureApocalipsisSchema() tiene que haber llamado antes a
// ensureSchema(): se cuelga de `events` y de `matches`.
//
// Detalle: ai_context/torneo_apocalipsis.md
import { sql } from '@vercel/postgres';
import { sincronizarSecuencias } from './_db.js';
import { FORMATOS } from './_apocalipsis-reglas.js';
import { aPartido, calendarioClasificatorio } from './_apocalipsis-motor.js';
import { eliminatoriasDeseadas, planDeSincronizacion } from './_apocalipsis-cuadro.js';

let listo = null;

// El CHECK de `events.type` se escribio con los tipos de entonces y
// CREATE TABLE IF NOT EXISTS no lo migra. Se rehace una sola vez, solo si le
// falta 'apocalipsis', con los mismos tipos de ensureSchema() mas este. Es el
// mismo patron que users_status_check (api/_auth.js): no borra datos, solo
// amplia lo que se acepta.
async function tipoApocalipsis() {
  await sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'events'::regclass AND conname = 'events_type_check'
          AND pg_get_constraintdef(oid) LIKE '%apocalipsis%'
      ) THEN
        ALTER TABLE events DROP CONSTRAINT IF EXISTS events_type_check;
        ALTER TABLE events ADD CONSTRAINT events_type_check CHECK (type IN (
          'pozo', 'compas', 'doble_ko', 'grupo_liga', 'ranked', 'unranked', 'legacy', 'apocalipsis'));
      END IF;
    END $$`;
}

export function ensureApocalipsisSchema() {
  if (!listo) {
    listo = (async () => {
      await tipoApocalipsis();
      await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS apocalipsis_config JSONB`;
      // La misma columna que usa el pozo (api/_pozo.js). Aqui es el numero
      // de cruce de la jornada, no la pista del club.
      await sql`ALTER TABLE matches ADD COLUMN IF NOT EXISTS court INTEGER`;
      // Alguien de fuera del grupo que juega un torneo: un jugador inactivo
      // marcado como invitado (crearInvitado en _apocalipsis-preparar.js).
      await sql`ALTER TABLE players ADD COLUMN IF NOT EXISTS invitado BOOLEAN NOT NULL DEFAULT FALSE`;
      await sincronizarSecuencias();
    })().catch((err) => { listo = null; throw err; });
  }
  return listo;
}

// --- Lectura ---------------------------------------------------------------

// El torneo tal como lo quiere el motor: la configuracion guardada mas el
// formato que sale de su numero de jugadores.
export function torneoDe(config) {
  return {
    ...config,
    formato: FORMATOS[config.participantes],
    manual: config.manual || {},
    resoluciones: config.resoluciones || {},
    fases: config.fases || {},
    grupos: config.grupos || { A: [], B: [] }
  };
}

const numeroONulo = (v) => (v === null || v === undefined ? null : Number(v));

export async function partidosPorEvento(ids) {
  const partidos = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return partidos;
  const { rows } = await sql`
    SELECT event_id, id, round, court, player1a_id, player1b_id, player2a_id, player2b_id, set1_team1, set1_team2
    FROM matches WHERE event_id = ANY(${ids}::int[])`;
  for (const f of rows) {
    partidos.get(f.event_id).push({
      id: f.id,
      round: Number(f.round),
      court: f.court,
      team1: [f.player1a_id, f.player1b_id],
      team2: [f.player2a_id, f.player2b_id],
      juegos1: numeroONulo(f.set1_team1),
      juegos2: numeroONulo(f.set1_team2)
    });
  }
  for (const lista of partidos.values()) lista.sort((a, b) => (a.round - b.round) || (a.court - b.court));
  return partidos;
}

export async function partidosDe(eventId) {
  return (await partidosPorEvento([eventId])).get(eventId);
}

export async function leerEvento(eventId) {
  if (!eventId) return null;
  const { rows } = await sql`
    SELECT id, name, start_date, apocalipsis_config
    FROM events WHERE id = ${eventId} AND type = 'apocalipsis'`;
  if (!rows.length || !rows[0].apocalipsis_config) return null;
  const f = rows[0];
  return { id: f.id, nombre: f.name, fecha: f.start_date, config: f.apocalipsis_config };
}

export async function listaDeEventos() {
  const { rows } = await sql`
    SELECT id, name, start_date, apocalipsis_config
    FROM events WHERE type = 'apocalipsis' AND apocalipsis_config IS NOT NULL
    ORDER BY id DESC`;
  return rows.map((f) => ({ id: f.id, nombre: f.name, fecha: f.start_date, config: f.apocalipsis_config }));
}

// --- Escritura -------------------------------------------------------------

// Dos administradores a la vez, o dos toques del mismo boton, leen el mismo
// torneo y escriben despues. Para que el segundo no pise al primero (asi se
// llegaron a crear dos veces las semifinales), cada escritura lleva la
// revision que leyo y solo entra si sigue siendo la de la base; al entrar la
// sube. El que llega tarde recibe Conflicto y tiene que recargar.
export class Conflicto extends Error {}

const revisionDe = (config) => Number(config?.rev || 0);

export async function guardarConfig(evento, config) {
  const rev = revisionDe(evento.config);
  const { rows } = await sql`
    UPDATE events SET apocalipsis_config = ${JSON.stringify({ ...config, rev: rev + 1 })}::jsonb
    WHERE id = ${evento.id} AND COALESCE((apocalipsis_config->>'rev')::int, 0) = ${rev}
    RETURNING id`;
  if (!rows.length) throw new Conflicto();
}

export async function crearEvento(nombre, fecha, config) {
  const { rows } = await sql`
    INSERT INTO events (type, name, start_date, end_date, apocalipsis_config)
    VALUES ('apocalipsis', ${nombre}, ${fecha}, ${fecha}, ${JSON.stringify(config)}::jsonb)
    RETURNING id`;
  return rows[0].id;
}

// Columnas sueltas para un INSERT ... SELECT FROM unnest: todos los partidos
// en una sola sentencia, que con el driver HTTP es una sola transaccion.
function columnas(partidos) {
  return {
    rondas: partidos.map((p) => String(p.round)),
    pistas: partidos.map((p) => p.court),
    a: partidos.map((p) => p.team1[0]),
    b: partidos.map((p) => p.team1[1]),
    c: partidos.map((p) => p.team2[0]),
    d: partidos.map((p) => p.team2[1])
  };
}

async function insertar(eventId, fecha, partidos) {
  if (!partidos.length) return;
  const k = columnas(partidos);
  await sql`
    INSERT INTO matches (date, format, event_id, round, court, player1a_id, player1b_id, player2a_id, player2b_id)
    SELECT ${fecha}, 'timed_games', ${eventId}, r, c, a, b, x, y
    FROM unnest(${k.rondas}::text[], ${k.pistas}::int[], ${k.a}::int[], ${k.b}::int[], ${k.c}::int[], ${k.d}::int[])
      AS t(r, c, a, b, x, y)`;
}

// Empezar: marca el torneo como empezado y crea las jornadas clasificatorias
// en la MISMA sentencia, y solo si no estaba empezado. Dos toques seguidos
// del boton, o dos administradores a la vez, no crean dos calendarios.
export async function empezar(evento) {
  const t = torneoDe(evento.config);
  const partidos = calendarioClasificatorio(t.grupos, t.jornadas).map((e) => aPartido(t, e));
  const rev = revisionDe(evento.config);
  const config = { ...evento.config, iniciado: true, rev: rev + 1 };
  const k = columnas(partidos);
  const { rows } = await sql`
    WITH marcado AS (
      UPDATE events SET apocalipsis_config = ${JSON.stringify(config)}::jsonb
      WHERE id = ${evento.id} AND COALESCE((apocalipsis_config->>'iniciado')::boolean, false) = false
        AND COALESCE((apocalipsis_config->>'rev')::int, 0) = ${rev}
      RETURNING id
    ), nuevos AS (
      INSERT INTO matches (date, format, event_id, round, court, player1a_id, player1b_id, player2a_id, player2b_id)
      SELECT ${evento.fecha}, 'timed_games', ${evento.id}, r, c, a, b, x, y
      FROM unnest(${k.rondas}::text[], ${k.pistas}::int[], ${k.a}::int[], ${k.b}::int[], ${k.c}::int[], ${k.d}::int[])
        AS t(r, c, a, b, x, y)
      WHERE EXISTS (SELECT 1 FROM marcado)
      RETURNING id
    )
    SELECT count(*)::int AS creados FROM nuevos`;
  return rows[0].creados;
}

export async function guardarMarcador(matchId, juegos1, juegos2) {
  await sql`UPDATE matches SET set1_team1 = ${juegos1}, set1_team2 = ${juegos2} WHERE id = ${matchId}`;
}

// Lo que pasaria con las jornadas eliminatorias si la configuracion y los
// partidos fuesen estos. No escribe nada: sirve para avisar antes de perder
// resultados y para aplicarlo despues.
export function simular(config, partidos) {
  const t = torneoDe(config);
  const deseadas = eliminatoriasDeseadas(t, partidos);
  return { plan: planDeSincronizacion(t, partidos, deseadas.partidos), fases: deseadas.fases };
}

// Aplica un plan de simular(): reescribe los cruces que cambian (y pierden su
// marcador), crea los que faltan y borra los que ya no se pueden formar.
// Las fases que no se han podido formar quedan cerradas y hay que volver a
// abrirlas a mano. Es idempotente: con todo al dia no hace nada.
//
// Lo primero es guardar la configuracion, que es la que comprueba la
// revision: si otro ha escrito antes, para aqui sin tocar ningun partido.
// `antes` es lo que la peticion escribe ademas (un marcador), ya pasada esa
// comprobacion.
export async function aplicar(evento, config, simulado, antes = async () => {}) {
  const { plan, fases } = simulado;
  const tocados = new Set([...plan.actualizar.map((a) => String(a.id)), ...plan.borrar.map(String)]);
  const resoluciones = Object.fromEntries(Object.entries(config.resoluciones || {}).filter(([id]) => !tocados.has(id)));
  await guardarConfig(evento, { ...config, fases, resoluciones });
  await antes();
  for (const a of plan.actualizar) {
    await sql`
      UPDATE matches SET
        player1a_id = ${a.team1[0]}, player1b_id = ${a.team1[1]},
        player2a_id = ${a.team2[0]}, player2b_id = ${a.team2[1]},
        set1_team1 = NULL, set1_team2 = NULL
      WHERE id = ${a.id}`;
  }
  if (plan.borrar.length) await sql`DELETE FROM matches WHERE id = ANY(${plan.borrar})`;
  await insertar(evento.id, evento.fecha, plan.insertar);
  return { perdidos: plan.perdidos, cambios: plan.actualizar.length + plan.insertar.length + plan.borrar.length };
}

// Jugadores con lo que hace falta para formar parejas y ensenarlos.
export async function fichasDe(ids) {
  if (!ids.length) return new Map();
  const { rows } = await sql`
    SELECT id, name, rating, categoria, court_side, invitado, active FROM players WHERE id = ANY(${ids})`;
  return new Map(rows.map((r) => [r.id, {
    id: r.id,
    nombre: r.name,
    rating: r.rating === null ? null : Number(r.rating),
    categoria: r.categoria || null,
    ladoPerfil: ['drive', 'reves', 'ambos'].includes(r.court_side) ? r.court_side : null,
    invitado: Boolean(r.invitado && !r.active)
  }]));
}

// Los invitados de otros torneos, para volver a elegirlos sin crearlos otra
// vez. Quien se hizo del grupo despues (activo) ya sale en la lista normal.
export async function nombresDeInvitados() {
  const { rows } = await sql`SELECT name FROM players WHERE invitado AND NOT active ORDER BY LOWER(name), name`;
  return rows.map((r) => r.name);
}
