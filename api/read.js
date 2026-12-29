import { sql } from './_sql.js';
import { ensureSchema, formatSet, EVENTOS_DE_TORNEO } from './_db.js';
import { exigirSesion, exigirAdmin, ensureAuthSchema } from './_auth.js';
import { describirInscripcion } from './_inscripcion.js';
import { ensureAvisosSchema } from './_avisos.js';
import { ensureFotoSchema, versionDeFoto } from './_foto.js';
import { seguimiento } from './_seguir.js';
import { hoyEnMadrid } from './_disponibilidad.js';
import { getPozo, getPozos } from './_pozo-api.js';
import { getApocalipsis, getApocalipsisLista } from './_apocalipsis-api.js';
import { ensureApocalipsisSchema } from './_apocalipsis.js';
import { getReservaPista } from './_reservas-pista.js';
import { nombresDeJugadores, ratingsDePartida, votosDeNivel, partidosDeTipos } from './_lecturas.js';

async function getNames(req, res) {
  try {
    await ensureSchema();
    const includeInactiveRaw = String(req.query?.includeInactive || req.body?.includeInactive || '').toLowerCase();
    const includeInactive = includeInactiveRaw === '1' || includeInactiveRaw === 'true';

    const names = await nombresDeJugadores(includeInactive);
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.status(200).send(JSON.stringify({ names }));
  } catch (err) {
    console.error('read:getNames error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

async function getLeagues(req, res) {
  try {
    await ensureSchema();
    const q = await sql`SELECT id, name, start_date, end_date, substitution_groups FROM leagues ORDER BY name`;
    res.status(200).json(q.rows || []);
  } catch (e) {
    console.error('read:getLeagues error', e);
    res.status(500).json([]);
  }
}

async function getResults(req, res) {
  try {
    await ensureSchema();

    const eventTypeParam = String(req.query?.eventType || req.body?.eventType || '').trim();
    const requestedTypes = eventTypeParam
      ? eventTypeParam
          .split(',')
          .map((type) => String(type).trim().toLowerCase())
          .filter(Boolean)
      : ['ranked'];

    const normalizedTypes = [...new Set(requestedTypes)];

    const matches = await partidosDeTipos(normalizedTypes);

    const events = [...new Map(
      matches
        .filter((row) => row.event_id)
        .map((row) => [String(row.event_id), {
          id: row.event_id,
          event_id: row.event_id,
          name: row.event_name || `Evento ${row.event_id}`,
          type: row.event_type || '',
          start_date: row.start_date || '',
          end_date: row.end_date || ''
        }])
    ).values()].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ matches, events });
  } catch (err) {
    console.error('read:getResults error', err);
    res.status(500).json({ matches: [], events: [] });
  }
}

// Quien ha votado cada hora es privado: solo lo ve un admin. A los demas se
// les devuelve su propia disponibilidad y nada mas, que es lo unico que /day
// necesita para dejar marcadas tus horas. Antes cualquiera con sesion podia
// pedir el dia entero y leerse la lista completa de nombres.
async function getSlots(req, res, user) {
  try {
    await ensureSchema();
    const date = req.query && (req.query.date || req.body?.date);
    if (!date) {
      res.status(400).send('missing date');
      return;
    }

    const todayIso = hoyEnMadrid();
    await sql`DELETE FROM availability WHERE date ~ '^\\d{4}-\\d{2}-\\d{2}$' AND date < ${todayIso}`;

    const { rows } = user.role === 'admin'
      ? await sql`
          SELECT p.name AS name, a.hour AS hour
          FROM availability a
          JOIN players p ON a.player_id = p.id
          WHERE a.date = ${String(date)} AND p.active = TRUE
          ORDER BY a.id`
      : await sql`
          SELECT p.name AS name, a.hour AS hour
          FROM availability a
          JOIN players p ON a.player_id = p.id
          WHERE a.date = ${String(date)} AND p.active = TRUE
            AND a.player_id = ${user.player_id}
          ORDER BY a.id`;

    const result = {};
    for (const r of rows) {
      if (!result[r.hour]) result[r.hour] = [];
      result[r.hour].push(r.name);
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json(result);
  } catch (err) {
    console.error('read:getSlots error', err);
    res.status(500).json({});
  }
}

// Estado de cada fila del Excel de jugadores. "Rechazado" existe desde el
// 2026-10-17; las cuentas rechazadas antes se borraron y no salen.
const ESTADO_CUENTA = { active: 'Activo', pending: 'Pendiente', blocked: 'Bloqueado', rejected: 'Rechazado' };

function estadoJugador(player, user) {
  if (user && user.status === 'rejected') return ESTADO_CUENTA.rejected;
  // Un invitado de un torneo (crearInvitado en _apocalipsis-preparar.js) es
  // inactivo como un dado de baja, pero nunca fue del grupo.
  if (player && player.active === false) return player.invitado ? 'Invitado' : 'De baja';
  return user ? (ESTADO_CUENTA[user.status] || user.status) : 'Sin cuenta';
}

// Solo admin. Una fila por cuenta, mas una por cada jugador sin cuenta. El
// rating no esta aqui: lo calcula el navegador (rating-export.js lo cruza).
// La usan el Excel de /rating y la pantalla de jugadores del panel.
async function exportPlayers(req, res) {
  if (!await exigirAdmin(req, res)) return;
  try {
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, players: await filasDeJugadores(), inscripcion: describirInscripcion() });
  } catch (err) {
    console.error('read:exportPlayers error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

async function filasDeJugadores() {
  await ensureSchema();
  await ensureApocalipsisSchema();
  const [{ rows: players }, { rows: users }] = await Promise.all([
    sql`SELECT id, name, active, invitado FROM players`,
    sql`SELECT id, email, status, role, player_id, requested_player_name, created_at, approved_at,
               rejected_at, email_verified_at, signup_form, booking_role FROM users ORDER BY created_at`
  ]);
  const porId = new Map(players.map((p) => [p.id, p]));
  const conCuenta = new Set();
  const filas = users.map((u) => {
    const p = porId.get(u.player_id);
    // Un rechazado que reclamaba un jugador no le da cuenta: el jugador sale
    // aparte, como «Sin cuenta».
    const suyo = p && u.status !== 'rejected' ? p : null;
    if (suyo) conCuenta.add(p.id);
    return {
      // Los id y el status los usa la pantalla de jugadores del panel de
      // administracion (admin-jugadores.js), que lee esta misma lista.
      userId: u.id,
      playerId: suyo ? suyo.id : null,
      playerActive: suyo ? suyo.active : null,
      status: u.status,
      name: p ? p.name : u.requested_player_name || '',
      estado: estadoJugador(p, u),
      email: u.email,
      role: u.role,
      bookingRole: u.booking_role,
      createdAt: u.created_at,
      approvedAt: u.approved_at,
      rejectedAt: u.rejected_at,
      emailVerified: Boolean(u.email_verified_at),
      form: u.signup_form || {}
    };
  });
  for (const p of players) {
    if (conCuenta.has(p.id)) continue;
    filas.push({ userId: null, playerId: p.id, playerActive: p.active, name: p.name, estado: estadoJugador(p, null), form: {} });
  }
  return filas;
}

// Votos de «¿estaban en su nivel?» sumados por dia y jugador, para el motor
// de rating (nivel-votos.js): en su nivel +1; por encima o por debajo -1.
// Solo cuentan los votos entre jugadores que siguen en el partido: si se
// edita y cambia un jugador, lo que se voto de el deja de contar.
async function getNivelVotos(req, res) {
  try {
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, votos: await votosDeNivel() });
  } catch (err) {
    console.error('read:getNivelVotos error', err);
    res.status(500).json({ ok: false, votos: [] });
  }
}

// El directorio del grupo (/comunidad). Lo que ensena de cada jugador sale de
// su ficha y de su formulario de alta; nada se calcula aqui. Las horas que
// vota cada uno en /day NO salen: son privadas
// (ai_context/disponibilidad_quien_la_ve.md).
// Detalle: ai_context/comunidad_de_jugadores.md
function filasDeComunidad() {
  return sql`
    WITH marcadores AS (
      SELECT m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id,
        (CASE WHEN set1_team1 > set1_team2 THEN 1 ELSE 0 END
         + CASE WHEN set2_team1 > set2_team2 THEN 1 ELSE 0 END
         + CASE WHEN set3_team1 > set3_team2 THEN 1 ELSE 0 END) AS sets1,
        (CASE WHEN set1_team2 > set1_team1 THEN 1 ELSE 0 END
         + CASE WHEN set2_team2 > set2_team1 THEN 1 ELSE 0 END
         + CASE WHEN set3_team2 > set3_team1 THEN 1 ELSE 0 END) AS sets2
      FROM matches m
      -- Sin los de torneo, como el perfil (api/perfil.js, partidosDe): la
      -- tarjeta y el perfil que abre tienen que dar los mismos partidos.
      -- Hasta el 2026-12-07 aqui contaban, y en local Adrian C salia con
      -- «25 ganados de 47» en la tarjeta y 6 de 14 en su perfil.
      WHERE NOT EXISTS (
        SELECT 1 FROM events e
        WHERE e.id = m.event_id AND e.type = ANY(${EVENTOS_DE_TORNEO})
      )
    ),
    -- Un partido organizado y sin jugar esta en la tabla con 0-0, y no es un
    -- partido jugado: ai_context/contar_partidos_de_un_jugador.md
    jugados AS (SELECT * FROM marcadores WHERE sets1 + sets2 > 0),
    ambiente AS (
      SELECT f.rated_player_id AS player_id,
        count(*) FILTER (WHERE f.actitud = 'buen_rollo')::int AS buen_rollo,
        count(*) FILTER (WHERE f.actitud = 'neutro')::int AS neutro,
        count(*) FILTER (WHERE f.actitud = 'mejorable')::int AS mejorable
      FROM match_feedback_por_dia f
      WHERE f.actitud IS NOT NULL
      GROUP BY f.rated_player_id
    )
    SELECT p.id, p.name, p.court_side,
      (SELECT u.signup_form->>'availability' FROM users u
        WHERE u.player_id = p.id AND u.status = 'active' ORDER BY u.id LIMIT 1) AS horarios,
      (SELECT count(*) FROM jugados j
        WHERE p.id IN (j.player1a_id, j.player1b_id, j.player2a_id, j.player2b_id))::int AS partidos,
      (SELECT count(*) FROM jugados j
        WHERE (p.id IN (j.player1a_id, j.player1b_id) AND j.sets1 > j.sets2)
           OR (p.id IN (j.player2a_id, j.player2b_id) AND j.sets2 > j.sets1))::int AS ganados
      , COALESCE(a.buen_rollo, 0)::int AS buen_rollo
      , COALESCE(a.neutro, 0)::int AS neutro
      , COALESCE(a.mejorable, 0)::int AS mejorable
      , f.updated_at AS foto_at
    FROM players p
    LEFT JOIN ambiente a ON a.player_id = p.id
    LEFT JOIN player_photos f ON f.player_id = p.id
    WHERE p.active = TRUE
    ORDER BY LOWER(p.name), p.name`;
}

async function getComunidad(req, res, user) {
  try {
    await ensureSchema();
    // court_side y signup_form los crea ensureAuthSchema, no ensureSchema.
    await ensureAuthSchema();
    await ensureAvisosSchema();
    await ensureFotoSchema();
    const textos = Object.fromEntries(describirInscripcion().flatMap((c) => c.opciones || []));
    const { rows } = await filasDeComunidad();
    const seguir = await seguimiento(user.player_id);
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({
      ok: true,
      jugadores: rows.map((r) => ({
        id: r.id,
        nombre: r.name,
        // Solo la version: la imagen la pide cada <img> a /api/perfil.
        foto: versionDeFoto(r.foto_at),
        // Quien no lo ha elegido cuenta para los dos lados, igual que en
        // /cuenta (api/perfil.js).
        lado: ['drive', 'reves', 'ambos'].includes(r.court_side) ? r.court_side : 'ambos',
        horarios: textos[r.horarios] || null,
        partidos: r.partidos,
        ganados: r.ganados,
        votos: r.buen_rollo + r.neutro + r.mejorable,
        buenRollo: r.buen_rollo + r.neutro + r.mejorable
          ? r.buen_rollo / (r.buen_rollo + r.neutro + r.mejorable) : null,
        ...seguir(r.id)
      }))
    });
  } catch (err) {
    console.error('read:getComunidad error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

// Votos de «¿qué tal el ambiente?» recibidos por cada jugador, para la
// pantalla Jugadores del panel (admin-jugadores.js). Solo admin y solo
// cuentas: quien voto no sale de aqui. Mismo filtro que getNivelVotos.
async function getAmbiente(req, res) {
  if (!await exigirAdmin(req, res)) return;
  try {
    await ensureAvisosSchema();
    const { rows } = await sql`
      SELECT f.rated_player_id AS player_id,
        COUNT(*) FILTER (WHERE f.actitud = 'buen_rollo')::int AS buen_rollo,
        COUNT(*) FILTER (WHERE f.actitud = 'neutro')::int AS neutro,
        COUNT(*) FILTER (WHERE f.actitud = 'mejorable')::int AS mejorable
      FROM match_feedback_por_dia f
      WHERE f.actitud IS NOT NULL
      GROUP BY f.rated_player_id`;
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, ambiente: rows });
  } catch (err) {
    console.error('read:getAmbiente error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

// El rating con el que arranca cada alta nueva (players.initial_rating, que
// se fija al aprobarla), para el motor de rating (rating-inicial.js).
async function getRatingsDePartida(req, res) {
  try {
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, ratings: await ratingsDePartida() });
  } catch (err) {
    console.error('read:getRatingsDePartida error', err);
    res.status(500).json({ ok: false, ratings: [] });
  }
}

// Los torneos que un administrador puede borrar, con cuantos partidos se
// llevaria por delante cada uno. Solo admin y solo para ese panel: la lista
// de torneos que ve el grupo sale de getResults, con sus partidos.
//
// Ordenados por id descendente y no por fecha: `events.start_date` es texto
// en DD/MM/AAAA y ordenarlo como texto pone el 01/12 antes que el 02/01. Por
// id el ultimo creado sale arriba, que es el que se suele querer deshacer.
async function getTournaments(req, res) {
  if (!await exigirAdmin(req, res)) return;
  try {
    await ensureSchema();
    const { rows } = await sql`
      SELECT e.id, e.name, e.type, e.start_date, COUNT(m.id)::int AS partidos
      FROM events e
      LEFT JOIN matches m ON m.event_id = e.id
      WHERE e.type = ANY(${EVENTOS_DE_TORNEO})
      GROUP BY e.id, e.name, e.type, e.start_date
      ORDER BY e.id DESC`;
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, torneos: rows });
  } catch (err) {
    console.error('read:getTournaments error', err);
    res.status(500).json({ ok: false, error: 'server_error', torneos: [] });
  }
}

export default async function handler(req, res) {
  // Desde el 2026-10-16 la app entera va detras de la sesion, lecturas
  // incluidas: ai_context/cuentas_y_sesiones.md
  const user = await exigirSesion(req, res);
  if (!user) return;
  const action = String(req.query?.action || req.body?.action || '').trim();

  switch (action) {
    case 'getNames':
      return getNames(req, res);
    case 'getLeagues':
      return getLeagues(req, res);
    case 'getResults':
      return getResults(req, res);
    case 'getSlots':
      return getSlots(req, res, user);
    case 'exportPlayers':
      return exportPlayers(req, res);
    case 'getNivelVotos':
      return getNivelVotos(req, res);
    case 'getComunidad':
      return getComunidad(req, res, user);
    case 'getAmbiente':
      return getAmbiente(req, res);
    case 'getRatingsDePartida':
      return getRatingsDePartida(req, res);
    case 'getTournaments':
      return getTournaments(req, res);
    case 'getPozos':
      return getPozos(req, res);
    case 'getPozo':
      return getPozo(req, res, user);
    case 'getApocalipsisLista':
      return getApocalipsisLista(req, res);
    case 'getApocalipsis':
      return getApocalipsis(req, res, user);
    case 'getReservaPista':
      return getReservaPista(req, res, user);
    default:
      res.status(404).json({ ok: false, error: 'unknown_action' });
      return;
  }
}
