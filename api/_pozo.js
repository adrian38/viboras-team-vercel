// El pozo contra la base: crear el torneo, leerlo y encadenar las rondas.
//
// El esquema no se toca en ensureSchema() de _db.js por lo mismo que las
// cuentas (api/_auth.js:5): el trinquete de tools/code-size-baseline.json
// tiene clavada esa funcion en 122 lineas y una sola linea mas rompe
// `npm run check`. Asi que las tres columnas que necesita el pozo se anaden
// aqui, y quien llame a ensurePozoSchema() tiene que haber llamado antes a
// ensureSchema(): se cuelgan de `events` y de `matches`.
//
// Las rondas no existen hasta que se pueden formar. La 1 se crea con el
// torneo; la 2 aparece cuando las cuatro pistas de la 1 tienen resultado, y
// asi. Un resultado que falta bloquea a todo el mundo, y eso es el formato,
// no un fallo.
//
// Detalle: ai_context/pozo_americano.md
import { sql } from '@vercel/postgres';
import { sincronizarSecuencias } from './_db.js';
import {
  JUGADORES_POR_PISTA, PISTAS_MIN, PISTAS_MAX, RONDAS_MIN, RONDAS_MAX,
  clasificacion, rondaInicial, rondaSiguiente
} from './_pozo-motor.js';

let pozoReady = null;

export function ensurePozoSchema() {
  if (!pozoReady) {
    pozoReady = (async () => {
      // La configuracion del torneo: pistas, rondas, tabla de puntos y la
      // siembra con la que se formo la primera ronda. JSONB y no columnas
      // porque es de un tipo de evento, no de todos.
      await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS pozo_config JSONB`;
      // En que pista se juega. Hasta ahora la pista no se guardaba en ningun
      // sitio, y en el pozo decide los puntos y el movimiento de la ronda
      // siguiente: no se puede deducir del marcador.
      await sql`ALTER TABLE matches ADD COLUMN IF NOT EXISTS court INTEGER`;
      // Crear un pozo es un INSERT en events y cuatro en matches sin poner el
      // id: si la secuencia se quedo detras, chocan contra la clave primaria.
      await sincronizarSecuencias();
    })().catch((err) => { pozoReady = null; throw err; });
  }
  return pozoReady;
}

// --- Lectura -------------------------------------------------------------

function aPartido(fila) {
  return {
    id: fila.id,
    round: Number(fila.round),
    court: fila.court,
    team1: [fila.player1a_id, fila.player1b_id],
    team2: [fila.player2a_id, fila.player2b_id],
    juegos1: fila.set1_team1 === null ? null : Number(fila.set1_team1),
    juegos2: fila.set1_team2 === null ? null : Number(fila.set1_team2)
  };
}

export async function partidosDelPozo(eventId) {
  const { rows } = await sql`
    SELECT id, round, court,
           player1a_id, player1b_id, player2a_id, player2b_id,
           set1_team1, set1_team2
    FROM matches
    WHERE event_id = ${eventId}`;
  return rows.map(aPartido).sort((a, b) => (a.round - b.round) || (a.court - b.court));
}

export async function eventoPozo(eventId) {
  const { rows } = await sql`
    SELECT id, name, start_date, pozo_config
    FROM events
    WHERE id = ${eventId} AND type = 'pozo'`;
  if (!rows.length) return null;
  const fila = rows[0];
  const config = fila.pozo_config || null;
  if (!config || !Array.isArray(config.siembra)) return null;
  return { id: fila.id, nombre: fila.name, fecha: fila.start_date, config };
}

export function agrupaPorRonda(partidos) {
  const porRonda = new Map();
  for (const partido of partidos) {
    if (!porRonda.has(partido.round)) porRonda.set(partido.round, []);
    porRonda.get(partido.round).push(partido);
  }
  for (const lista of porRonda.values()) lista.sort((a, b) => a.court - b.court);
  return porRonda;
}

export async function leerPozo(eventId) {
  const evento = await eventoPozo(eventId);
  if (!evento) return null;
  const partidos = await partidosDelPozo(eventId);
  return {
    evento,
    partidos,
    clasificacion: clasificacion(partidos, evento.config.siembra, evento.config.puntos)
  };
}

// --- Validacion ----------------------------------------------------------

function enteroPositivo(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function problemaDeLaConfig({ pistas, rondas, puntos, siembra }) {
  if (!Number.isInteger(pistas) || pistas < PISTAS_MIN || pistas > PISTAS_MAX) {
    return `El pozo va de ${PISTAS_MIN} a ${PISTAS_MAX} pistas.`;
  }
  if (!Number.isInteger(rondas) || rondas < RONDAS_MIN || rondas > RONDAS_MAX) {
    return `El pozo va de ${RONDAS_MIN} a ${RONDAS_MAX} rondas.`;
  }
  const hacenFalta = pistas * JUGADORES_POR_PISTA;
  if (!Array.isArray(siembra) || siembra.length !== hacenFalta) {
    return `Con ${pistas} pistas hacen falta ${hacenFalta} jugadores, ni uno más ni uno menos.`;
  }
  if (siembra.some((id) => enteroPositivo(id) === null)) return 'Hay un jugador sin identificar en la lista.';
  if (new Set(siembra).size !== siembra.length) return 'Hay un jugador repetido en la lista.';
  if (!Array.isArray(puntos) || puntos.length !== pistas) {
    return `La tabla de puntos tiene que tener una fila por pista: ${pistas}.`;
  }
  const malaFila = puntos.some((fila) => !Array.isArray(fila) || fila.length !== 2
    || fila.some((n) => !Number.isInteger(n) || n < 0));
  if (malaFila) return 'Cada fila de la tabla de puntos son dos números enteros: lo que vale ganar y lo que vale perder.';
  return null;
}

// --- Escritura -----------------------------------------------------------

async function insertarPartidos(eventId, fecha, partidos) {
  for (const partido of partidos) {
    await sql`
      INSERT INTO matches
        (date, format, event_id, round, court,
         player1a_id, player1b_id, player2a_id, player2b_id)
      VALUES
        (${fecha}, 'timed_games', ${eventId}, ${String(partido.round)}, ${partido.court},
         ${partido.team1[0]}, ${partido.team1[1]}, ${partido.team2[0]}, ${partido.team2[1]})`;
  }
}

export async function crearPozo({ nombre, fecha, pistas, rondas, puntos, siembra }) {
  const { rows } = await sql`
    INSERT INTO events (type, name, start_date, end_date)
    VALUES ('pozo', ${nombre}, ${fecha}, ${fecha})
    RETURNING id`;
  const eventId = rows[0].id;
  try {
    const config = { pistas, rondas, puntos, siembra };
    await sql`UPDATE events SET pozo_config = ${JSON.stringify(config)}::jsonb WHERE id = ${eventId}`;
    await insertarPartidos(eventId, fecha, rondaInicial(siembra, pistas));
  } catch (err) {
    // El driver va por HTTP y cada consulta es su propia transaccion: si algo
    // falla despues del INSERT, la fila del evento se queda sin configuracion
    // ni partidos. Un torneo asi no sale en la lista —getPozos pide
    // pozo_config— y en cambio su nombre queda cogido, que es unico en toda
    // la tabla: el administrador ve «ya hay un torneo con ese nombre» de un
    // pozo que no existe. Se deshace a mano.
    await sql`DELETE FROM matches WHERE event_id = ${eventId}`.catch(() => {});
    await sql`DELETE FROM events WHERE id = ${eventId}`.catch(() => {});
    throw err;
  }
  return eventId;
}

function mismosJugadores(partido, deseado) {
  return partido.team1[0] === deseado.team1[0]
    && partido.team1[1] === deseado.team1[1]
    && partido.team2[0] === deseado.team2[0]
    && partido.team2[1] === deseado.team2[1];
}

function planificarRonda(actuales, deseados, marcador) {
  const porPista = new Map(actuales.map((p) => [p.court, p]));
  return deseados.map((deseado) => {
    const actual = porPista.get(deseado.court);
    if (actual && mismosJugadores(actual, deseado)) {
      return actual.id === marcador?.id ? { ...actual, ...marcador } : actual;
    }
    return { ...deseado, id: actual?.id ?? null, juegos1: null, juegos2: null };
  });
}

// La simulación es el mismo cuadro que se guarda después de confirmar.
export function planificarPozo(config, anteriores, { siembra, marcador } = {}) {
  const porRonda = agrupaPorRonda(anteriores);
  const partidos = [];
  let deseados = siembra ? rondaInicial(siembra, config.pistas) : porRonda.get(1) || [];
  for (let r = 1; r <= config.rondas && deseados?.length; r++) {
    const ronda = planificarRonda(porRonda.get(r) || [], deseados, marcador);
    partidos.push(...ronda);
    deseados = rondaSiguiente(ronda, config.pistas, r + 1);
  }
  const porId = new Map(partidos.map((p) => [p.id, p]));
  const perdidos = anteriores.filter((p) => p.id !== marcador?.id && p.juegos1 !== null
    && porId.get(p.id)?.juegos1 == null).length;
  const quitados = anteriores.filter((p) => !porId.has(p.id)).map((p) => p.id);
  return { partidos, perdidos, quitados };
}

export async function guardarPozo(evento, plan, siembra = evento.config.siembra) {
  const rev = evento.config.rev ?? 0;
  const config = { ...evento.config, siembra, rev: rev + 1 };
  const filas = plan.partidos.map(({ id, round, court, team1, team2, juegos1, juegos2 }) => ({
    id, round: String(round), court, p1a: team1[0], p1b: team1[1],
    p2a: team2[0], p2b: team2[1], juegos1, juegos2
  }));
  const { rows } = await sql`
    WITH vigente AS (
      UPDATE events SET pozo_config = ${JSON.stringify(config)}::jsonb
      WHERE id = ${evento.id} AND type = 'pozo' AND COALESCE((pozo_config->>'rev')::int, 0) = ${rev}
      RETURNING id
    ), cuadro AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(filas)}::jsonb) AS p(
        id int, round text, court int, p1a int, p1b int, p2a int, p2b int, juegos1 int, juegos2 int
      )
    ), actualizados AS (
      UPDATE matches m SET player1a_id = p.p1a, player1b_id = p.p1b,
        player2a_id = p.p2a, player2b_id = p.p2b, set1_team1 = p.juegos1, set1_team2 = p.juegos2
      FROM cuadro p, vigente v WHERE m.id = p.id AND m.event_id = v.id
        AND (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id, m.set1_team1, m.set1_team2)
          IS DISTINCT FROM (p.p1a, p.p1b, p.p2a, p.p2b, p.juegos1, p.juegos2)
    ), borrados AS (
      DELETE FROM matches m USING vigente v WHERE m.event_id = v.id AND m.id = ANY(${plan.quitados}::int[])
    ), nuevos AS (
      INSERT INTO matches (date, format, event_id, round, court,
        player1a_id, player1b_id, player2a_id, player2b_id, set1_team1, set1_team2)
      SELECT ${evento.fecha}, 'timed_games', v.id, p.round, p.court,
        p.p1a, p.p1b, p.p2a, p.p2b, p.juegos1, p.juegos2
      FROM cuadro p CROSS JOIN vigente v WHERE p.id IS NULL
    )
    SELECT id FROM vigente`;
  return rows.length > 0;
}
