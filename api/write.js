import { sql } from '@vercel/postgres';
import { ensureSchema, getPlayerId, nombreDeJugadorValido, readBody, toInt, EVENTOS_DE_TORNEO } from './_db.js';
import { validateBo3Score } from './_score.js';
import { exigirSesion, cerrarSesionesDe } from './_auth.js';
import { validarInscripcion, telefonoLibre } from './_inscripcion.js';
import { avisarEdicion, avisarPartidoNuevo, avisarResultadoNuevo } from './_avisos.js';
import { recalcularSinRuido } from './_rating.js';
import { createPozo, editPozoPlayers, submitPozoResult } from './_pozo-api.js';
import { escribirApocalipsis } from './_apocalipsis-api.js';

// Dar de alta jugadores es de administradores desde el 2026-10-17: la pagina
// solo lo ensenaba a ellos, pero el API lo dejaba a cualquiera con sesion.
// Responde 403 y devuelve false si no lo es.
function esAdmin(user, res) {
  if (user.role === 'admin') return true;
  res.status(403).json({ ok: false, error: 'forbidden' });
  return false;
}

// Los partidos de un torneo no se editan ni se borran por aqui. Son filas de
// `matches` como las demas, y hasta el 2026-11-12 el permiso de submitResult y
// deleteResult —«los cuatro jugadores o un administrador»— alcanzaba tambien
// al pozo: uno de los cuatro de una pista podia sobrescribir su marcador o
// borrar el partido, saltandose el 403 de submitPozoResult que lo reserva a
// los administradores. Por la interfaz no se llegaba —/history pide
// eventType=ranked,legacy y no los ve—, pero el id, la fecha y los cuatro
// nombres que hacen falta los da getResults?eventType=pozo a cualquiera con
// sesion.
//
// Se cierra por tipo de evento y no por rol: cada torneo tiene su pantalla y
// sus reglas, asi que ni un administrador sube por aqui el marcador de un
// pozo. `ranked`, `legacy` y `grupo_liga` siguen igual que antes.
//
// La lista de tipos esta en `_db.js` desde el 2026-11-12: la comparten este
// veto, el listado del panel y el borrado de torneos.
//
// true si el partido es de un torneo, y entonces ya ha respondido 403. Una
// fila que no existe no es de torneo: de eso se encarga el 409 de cada accion.
async function vetadoPorTorneo(res, id) {
  if (!id) return false;
  const { rows } = await sql`
    SELECT e.type FROM matches m LEFT JOIN events e ON e.id = m.event_id
    WHERE m.id = ${id}`;
  const tipo = rows.length ? String(rows[0].type || '').toLowerCase() : '';
  if (!EVENTOS_DE_TORNEO.includes(tipo)) return false;
  res.status(403).json({
    ok: false,
    error: 'es_de_torneo',
    message: 'Este partido es de un torneo: su resultado se cambia en la pantalla del torneo, no aquí.'
  });
  return true;
}

async function submitName(req, res, user) {
  if (!esAdmin(user, res)) return;
  try {
    await ensureSchema();
    const data = await readBody(req);
    const name = data && data.name ? String(data.name).trim() : '';
    if (!name) {
      res.status(200).json({ ok: false, error: 'empty' });
      return;
    }
    const existing = await sql`SELECT id, active FROM players WHERE name = ${name}`;
    if (existing.rows.length === 0 && !nombreDeJugadorValido(name)) {
      res.status(400).json({ ok: false, error: 'bad_name', message: 'El nombre tiene que tener entre 2 y 60 caracteres, sin < > " \' ` ni &.' });
      return;
    }
    let added = false;
    if (existing.rows.length === 0) {
      const result = await sql`INSERT INTO players (name, active) VALUES (${name}, TRUE) RETURNING id`;
      added = result.rowCount > 0;
    } else if (existing.rows[0].active === false) {
      await sql`UPDATE players SET active = TRUE WHERE name = ${name}`;
      added = true;
    }
    res.status(200).json({ ok: true, added });
  } catch (err) {
    console.error('write:submitName error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

// `_original` llega cuando se esta editando un partido que ya existe. Desde
// el 2026-10-17 la fila se busca por su `id`: por fecha y jugadores, una
// revancha del mismo dia con las mismas parejas se editaba a la vez, aunque
// fuese de otro evento. La fecha y los jugadores de antes siguen en la
// condicion: si no coinciden, otro lo edito mientras tanto.
//
// Solo editan los cuatro jugadores del partido (los de antes de la edicion) y
// los administradores. El aviso a los demas sale solo si cambia el marcador y
// lo cambia uno de los jugadores (editado). Devuelve forbidden, el id de la
// fila editada o null si no la encontro (y submitResult responde 409).
async function updateExistingMatch(original, m, user) {
  const id = toInt(original.id);
  const o_p1a = await getPlayerId(original.p1a);
  const o_p1b = await getPlayerId(original.p1b);
  const o_p2a = await getPlayerId(original.p2a);
  const o_p2b = await getPlayerId(original.p2b);
  const o_date = String(original.date || '').trim();
  const jugadores = [o_p1a, o_p1b, o_p2a, o_p2b, m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  if (user.role !== 'admin' && !(user.player_id && jugadores.slice(0, 4).includes(user.player_id))) return 'forbidden';
  // Sin id es una pestana abierta antes de este cambio: que recargue.
  if (!id) return null;

  // `antes` lee la fila como estaba: en un UPDATE ... FROM, la subconsulta ve
  // los valores previos al cambio.
  const upd = await sql`
    UPDATE matches SET
      date = ${m.date},
      format = ${m.format},
      player1a_id = ${m.p1a_id}, player1b_id = ${m.p1b_id},
      player2a_id = ${m.p2a_id}, player2b_id = ${m.p2b_id},
      set1_team1 = ${m.s11}, set1_team2 = ${m.s21},
      set2_team1 = ${m.s12}, set2_team2 = ${m.s22},
      set3_team1 = ${m.s13}, set3_team2 = ${m.s23}
    FROM (
      SELECT set1_team1 AS a11, set1_team2 AS a21, set2_team1 AS a12,
        set2_team2 AS a22, set3_team1 AS a13, set3_team2 AS a23
      FROM matches WHERE id = ${id}
    ) AS antes
    WHERE matches.id = ${id}
      AND date = ${o_date}
      AND player1a_id IS NOT DISTINCT FROM ${o_p1a}
      AND player1b_id IS NOT DISTINCT FROM ${o_p1b}
      AND player2a_id IS NOT DISTINCT FROM ${o_p2a}
      AND player2b_id IS NOT DISTINCT FROM ${o_p2b}
    RETURNING matches.id, antes.*`;
  return editado(upd, user, jugadores, m);
}

// Desde el 2026-10-18 (lo pidio Adrian) solo avisa un cambio del resultado
// guardado, hecho por uno de los jugadores del partido: corregir la fecha o
// un nombre no avisa, y un administrador que no juega ese partido tampoco.
async function editado(resultado, user, jugadores, m) {
  if (!resultado.rowCount) return null;
  const a = resultado.rows[0];
  const sets = [[a.a11, m.s11], [a.a21, m.s21], [a.a12, m.s12], [a.a22, m.s22], [a.a13, m.s13], [a.a23, m.s23]];
  const cambioElResultado = sets.some(([antes, ahora]) => String(antes ?? '') !== String(ahora ?? ''));
  const juegaEl = Boolean(user.player_id) && jugadores.slice(0, 4).includes(user.player_id);
  if (cambioElResultado && juegaEl) await avisarEdicion(user, jugadores, m.date);
  if (cambioElResultado) await recalcularSinRuido('resultado editado');
  return a.id;
}

// El partido nuevo entra siempre en el evento 1, el de los partidos sueltos;
// los de liga y torneo los crea `league-admin`.
async function insertMatch(m) {
  const { rows } = await sql`
    INSERT INTO matches (
      date, player1a_id, player1b_id, player2a_id, player2b_id,
      set1_team1, set1_team2, set2_team1, set2_team2, set3_team1, set3_team2,
      format, event_id, round
    ) VALUES (
      ${m.date}, ${m.p1a_id}, ${m.p1b_id}, ${m.p2a_id}, ${m.p2b_id},
      ${m.s11}, ${m.s21}, ${m.s12}, ${m.s22}, ${m.s13}, ${m.s23},
      ${m.format}, 1, NULL
    ) RETURNING id`;
  return rows[0].id;
}

// Una fecha DD/MM/AAAA que exista: el 31/02/2026 no. Es el formato de todas
// las filas de `matches`; las paginas lo convierten antes de enviar.
function fechaValida(texto) {
  const p = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!p) return false;
  const d = new Date(Date.UTC(Number(p[3]), Number(p[2]) - 1, Number(p[1])));
  return d.getUTCDate() === Number(p[1]) && d.getUTCMonth() === Number(p[2]) - 1;
}

// Lo que el marcador no mira (desde el 2026-10-17). Los jugadores tienen que
// existir: antes un nombre mal escrito creaba una ficha nueva, y en /history
// se editan con texto libre. Las fichas se crean al aprobar un alta o desde
// el panel de administracion, no subiendo resultados.
function problemaDelPartido(m) {
  if (!fechaValida(m.date)) return 'La fecha no vale. Tiene que ser DD/MM/AAAA.';
  const ids = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  if (ids.some((id) => !id)) return 'Algún jugador no está en la lista. Revisa cómo está escrito.';
  if (new Set(ids).size !== 4) return 'Un jugador no puede estar dos veces en el mismo partido.';
  return null;
}

// Los dos avisos de un partido recien insertado: «compruébalo» (igual que una
// edicion posterior) y el push de valorar a los companeros.
// Devuelve el id del partido insertado: /submit-result lo usa para enlazar
// el partido previsto que acaba de cerrar con el resultado que lo cerro
// (partidos_previstos.match_id).
async function avisarAltaDePartido(user, m) {
  const nuevo = await insertMatch(m);
  const jugadores = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  await avisarResultadoNuevo(user, jugadores, m.date);
  await avisarPartidoNuevo(user, jugadores, m.date, nuevo);
  return nuevo;
}

// El cuerpo de la peticion convertido en la fila que se va a guardar. Los
// nombres se cambian por ids aqui y no mas adelante: un nombre que no esta
// en `players` sale como null y lo caza `problemaDelPartido`, que es quien
// decide si el partido vale.
async function partidoDelCuerpo(data) {
  return {
    date: String(data.date || '').trim(),
    format: (String(data.format || '').trim() === 'bo3_stb') ? 'bo3_stb' : 'bo3_regular',
    p1a_id: await getPlayerId(data.p1a),
    p1b_id: await getPlayerId(data.p1b),
    p2a_id: await getPlayerId(data.p2a),
    p2b_id: await getPlayerId(data.p2b),
    s11: toInt(data.s11), s21: toInt(data.s21),
    s12: toInt(data.s12), s22: toInt(data.s22),
    s13: toInt(data.s13), s23: toInt(data.s23)
  };
}

async function submitResult(req, res, user) {
  try {
    await ensureSchema();
    const data = await readBody(req);
    if (!data || typeof data !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid request' });
      return;
    }

    // Antes de tocar la base, y antes de crear jugadores: un partido a medias
    // no se guarda ni se arregla en silencio, se devuelve el motivo.
    const scoreError = validateBo3Score(data);
    if (scoreError) {
      res.status(400).json({ ok: false, error: 'invalid_score', message: scoreError });
      return;
    }

    const m = await partidoDelCuerpo(data);
    const problema = problemaDelPartido(m);
    if (problema) {
      res.status(400).json({ ok: false, error: 'bad_match', message: problema });
      return;
    }

    const original = data._original;
    if (await vetadoPorTorneo(res, toInt(original?.id))) return;
    const editada = (original && typeof original === 'object') ? await updateExistingMatch(original, m, user) : null;
    if (editada === 'forbidden') {
      res.status(403).json({ ok: false, error: 'forbidden', message: 'Solo pueden editar este partido sus jugadores y los administradores.' });
      return;
    }
    if (editada) {
      res.status(200).json({ ok: true });
      return;
    }
    // Una edicion que no encuentra su partido no se convierte en un partido
    // nuevo: casi siempre es que otro lo edito mientras tanto, y guardarlo
    // lo duplicaria.
    if (original && typeof original === 'object') {
      res.status(409).json({ ok: false, error: 'conflict', message: 'Alguien ha editado este partido mientras lo tenías abierto. Recarga y vuelve a intentarlo.' });
      return;
    }

    const matchId = await avisarAltaDePartido(user, m);
    await recalcularSinRuido('resultado nuevo');
    res.status(200).json({ ok: true, matchId });
  } catch (err) {
    console.error('write:submitResult error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

async function deleteResult(req, res, user) {
  try {
    await ensureSchema();
    const data = await readBody(req);
    const id = toInt(data.id);
    if (await vetadoPorTorneo(res, id)) return;
    const date = String(data.date || '').trim();
    const p1a_id = await getPlayerId(data.p1a);
    const p1b_id = await getPlayerId(data.p1b);
    const p2a_id = await getPlayerId(data.p2a);
    const p2b_id = await getPlayerId(data.p2b);
    const jugadores = [p1a_id, p1b_id, p2a_id, p2b_id];
    if (user.role !== 'admin' && !(user.player_id && jugadores.includes(user.player_id))) {
      res.status(403).json({ ok: false, error: 'forbidden', message: 'Solo pueden eliminar este partido sus jugadores y los administradores.' });
      return;
    }

    // Por id, como la edicion: por fecha y jugadores se borraban tambien las
    // revanchas del mismo dia. El resto confirma que es el partido que se veia.
    const borrado = id ? await sql`
      DELETE FROM matches
      WHERE id = ${id}
        AND date = ${date}
        AND player1a_id IS NOT DISTINCT FROM ${p1a_id}
        AND player1b_id IS NOT DISTINCT FROM ${p1b_id}
        AND player2a_id IS NOT DISTINCT FROM ${p2a_id}
        AND player2b_id IS NOT DISTINCT FROM ${p2b_id}` : { rowCount: 0 };
    if (!borrado.rowCount) {
      res.status(409).json({ ok: false, error: 'conflict', message: 'Ese partido ha cambiado o ya no existe. Recarga y vuelve a intentarlo.' });
      return;
    }
    await recalcularSinRuido('resultado borrado');
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('write:deleteResult error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

async function deleteName(req, res, user) {
  try {
    await ensureSchema();
    const data = await readBody(req);
    if (user.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'forbidden' });
      return;
    }
    const name = data && data.name ? String(data.name).trim() : '';
    if (!name) {
      res.status(200).json({ ok: false, error: 'empty' });
      return;
    }
    const result = await sql`UPDATE players SET active = FALSE WHERE name = ${name} RETURNING id`;
    res.status(200).json({ ok: true, deleted: result.rowCount > 0 });
  } catch (err) {
    console.error('write:deleteName error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

// «Editar» de la pantalla de jugadores (admin-jugadores.js). Desde el
// 2026-10-17. Detalle: ai_context/exportar_jugadores.md
// Del estado de la cuenta, aqui solo se vuelve a «pendiente»: aprobar y
// rechazar los hace la pantalla con approveUser y rejectUser (auth.js), que
// crean la ficha y mandan el correo. «Bloqueada» no tiene pantalla en la app.
const ROLES = ['member', 'admin'];

// Sin mayusculas, tildes ni espacios de mas, como claveDeNombre en auth.js.
const claveDeNombre = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

async function editarFicha(playerId, data) {
  const name = String(data.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60 || /[<>"'`&]/.test(name)) {
    return 'El nombre tiene que tener entre 2 y 60 caracteres, sin < > " \' ` ni &.';
  }
  const { rows } = await sql`SELECT id, name FROM players WHERE id <> ${playerId}`;
  const otro = rows.find((r) => claveDeNombre(r.name) === claveDeNombre(name));
  if (otro) return `Ya hay otro jugador con ese nombre (${otro.name}).`;
  const hecho = await sql`UPDATE players SET name = ${name}, active = ${data.active !== false} WHERE id = ${playerId}`;
  return hecho.rowCount ? null : 'Ese jugador ya no existe.';
}

// Las respuestas de la inscripcion, con las mismas reglas que el alta: todas
// las preguntas y un telefono que no este en otra cuenta.
async function inscripcionEditada(userId, datos) {
  if (!datos) return { form: undefined };
  const insc = validarInscripcion(datos);
  if (insc.error) return { fallo: insc.message.replace(' antes de crear la cuenta', '') };
  const repetido = await telefonoLibre(insc.form, userId);
  return repetido ? { fallo: 'Ese teléfono ya está en otra cuenta.' } : { form: insc.form };
}

async function editarCuenta(userId, data, admin) {
  const { rows } = await sql`SELECT role FROM users WHERE id = ${userId}`;
  if (!rows.length) return 'Esa cuenta ya no existe.';
  const role = String(data.role || rows[0].role);
  if (!ROLES.includes(role)) return 'Tipo de usuario no válido.';
  if (userId === admin.id && role !== rows[0].role) return 'No puedes cambiar el tipo de tu propia cuenta.';
  const { form, fallo } = await inscripcionEditada(userId, data.form);
  if (fallo) return fallo;
  if (data.status !== undefined && data.status !== 'pending') return 'Estado no válido.';
  if (data.status === 'pending' && userId === admin.id) return 'No puedes cambiar el estado de tu propia cuenta.';
  await sql`
    UPDATE users SET role = ${role},
      signup_form = COALESCE(${form ? JSON.stringify(form) : null}::jsonb, signup_form)
    WHERE id = ${userId}`;
  if (data.status === 'pending') await volverAPendiente(userId);
  return null;
}

// Desde el 2026-10-18 (lo pidio Adrian). Deja de poder entrar: sus sesiones
// se cierran, y las fechas de aprobado y rechazado se borran porque ya no
// dicen su estado. Volver a aprobarla pasa por approveUser, como un alta.
async function volverAPendiente(userId) {
  const hecho = await sql`
    UPDATE users SET status = 'pending', approved_at = NULL, rejected_at = NULL
    WHERE id = ${userId} AND status IN ('active', 'rejected') RETURNING id`;
  if (hecho.rowCount) await cerrarSesionesDe(userId);
}

async function updatePlayer(req, res, user) {
  if (user.role !== 'admin') {
    res.status(403).json({ ok: false, error: 'forbidden' });
    return;
  }
  try {
    await ensureSchema();
    const data = await readBody(req);
    const playerId = toInt(data && data.playerId);
    const userId = toInt(data && data.userId);
    const fallo = (playerId ? await editarFicha(playerId, data) : null)
      || (userId ? await editarCuenta(userId, data, user) : null);
    if (fallo) {
      res.status(400).json({ ok: false, error: 'bad_edit', message: fallo });
      return;
    }
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('write:updatePlayer error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

async function submitVote(req, res, user) {
  try {
    await ensureSchema();
    const data = await readBody(req);
    const date = data && data.date ? String(data.date) : '';
    const name = data && data.name ? String(data.name) : '';
    const slots = Array.isArray(data && data.slots)
      ? [...new Set(data.slots.map((slot) => String(slot || '').trim()))]
      : [];

    if (!date || !name) {
      res.status(400).send('missing data');
      return;
    }
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const fecha = partes && new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])));
    const fechaValida = fecha && fecha.getUTCFullYear() === Number(partes[1])
      && fecha.getUTCMonth() === Number(partes[2]) - 1 && fecha.getUTCDate() === Number(partes[3]);
    const horasValidas = new Set(Array.from({ length: 13 }, (_, i) => `${i + 9}:00`));
    if (!fechaValida || slots.some((hora) => !horasValidas.has(hora))) {
      res.status(400).send('invalid availability');
      return;
    }

    // Desde el 2026-10-17 cada uno apunta solo su disponibilidad (un admin, la
    // de cualquiera), y el jugador tiene que existir: antes cualquier nombre
    // valia y se creaba como ficha.
    const playerId = await getPlayerId(name);
    if (!playerId) {
      res.status(400).send('missing data');
      return;
    }
    if (user.role !== 'admin' && playerId !== user.player_id) {
      res.status(403).send('forbidden');
      return;
    }

    // Borrar lo anterior y guardar la nueva selección es una sola sentencia:
    // un fallo no puede dejar sólo una parte de las horas marcadas.
    await sql`
      WITH borradas AS (
        DELETE FROM availability WHERE player_id = ${playerId} AND date = ${date}
      )
      INSERT INTO availability (player_id, date, hour)
      SELECT ${playerId}, ${date}, hour FROM unnest(${slots}::text[]) AS horas(hour)
      ON CONFLICT (player_id, date, hour) DO NOTHING`;

    res.status(200).send('ok');
  } catch (err) {
    console.error('write:submitVote error', err);
    res.status(500).send('error');
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }
  // Desde el 2026-10-16 ninguna escritura es anonima:
  // ai_context/cuentas_y_sesiones.md
  const user = await exigirSesion(req, res);
  if (!user) return;
  const action = String(req.query?.action || req.body?.action || '').trim();

  switch (action) {
    case 'submitName':
      return submitName(req, res, user);
    case 'submitResult':
      return submitResult(req, res, user);
    case 'deleteResult':
      return deleteResult(req, res, user);
    case 'deleteName':
      return deleteName(req, res, user);
    case 'updatePlayer':
      return updatePlayer(req, res, user);
    case 'submitVote':
      return submitVote(req, res, user);
    case 'createPozo':
      return createPozo(req, res, user);
    case 'submitPozoResult':
      return submitPozoResult(req, res, user);
    case 'editPozoPlayers':
      return editPozoPlayers(req, res, user);
    case 'apocalipsis':
      return escribirApocalipsis(req, res, user);
    default:
      res.status(404).json({ ok: false, error: 'unknown_action' });
      return;
  }
}
