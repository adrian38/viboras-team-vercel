import { sql } from './_sql.js';
import { ensureSchema, getPlayerId, jugadorConEseNombre, nombreDeJugadorValido, readBody, toInt, EVENTOS_DE_TORNEO } from './_db.js';
import { validateBo1Score, validateBo3Score } from './_score.js';
import { partidoDelCuerpo, problemaDelPartido, noJuegaEn } from './_resultado.js';
import { submitResults, cerrarConvocatoriaDe, conflictoDeConvocatoria, borrarResultadoConConvocatoria } from './_resultados-lote.js';
import { exigirSesion, cerrarSesionesDe } from './_auth.js';
import { validarInscripcion, telefonoLibre } from './_inscripcion.js';
import { avisarEdicion, avisarPartidoNuevo, avisarResultadoNuevo } from './_avisos.js';
import { recalcularSinRuido } from './_rating.js';
import { darDeBaja, estaDeBaja, sinAcceso } from './_baja.js';
import { createPozo, editPozoPlayers, submitPozoResult } from './_pozo-api.js';
import { escribirApocalipsis } from './_apocalipsis-api.js';
import { guardarDisponibilidad, hoyEnMadrid } from './_disponibilidad.js';
import { franjasDelDia } from './_horario.js';
import { cambiarAccesoReservas } from './_reservas.js';
import { pedirPista, anularPista } from './_reservas-pista.js';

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
async function contextoDeResultado(id) {
  if (!id) return null;
  const { rows } = await sql`
    SELECT m.format, e.type FROM matches m LEFT JOIN events e ON e.id = m.event_id
    WHERE m.id = ${id}`;
  return rows[0] || null;
}

// true si el partido es de un torneo y ya ha respondido 403.
function vetadoPorTorneo(res, contexto) {
  const tipo = String(contexto?.type || '').toLowerCase();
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
    const name = data && data.name ? String(data.name).trim().replace(/\s+/g, ' ') : '';
    if (!name) {
      res.status(400).json({ ok: false, error: 'empty', message: 'Introduce un nombre completo.' });
      return;
    }
    const existente = await jugadorConEseNombre(name);
    if (!existente && !nombreDeJugadorValido(name)) {
      res.status(400).json({ ok: false, error: 'bad_name', message: 'El nombre tiene que tener entre 2 y 60 caracteres, sin < > " \' ` ni &.' });
      return;
    }
    let added = false;
    if (existente && (existente.active || existente.name !== name)) {
      const baja = existente.active ? '' : ' Está dado de baja: reactívalo desde su ficha.';
      res.status(409).json({ ok: false, error: 'name_taken', message: `Ya hay un jugador con ese nombre (${existente.name}).${baja}` });
      return;
    }
    if (!existente) {
      const result = await sql`INSERT INTO players (name, active) VALUES (${name}, TRUE) RETURNING id`;
      added = result.rowCount > 0;
    } else {
      await sql`UPDATE players SET active = TRUE WHERE id = ${existente.id}`;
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
// fuese de otro evento. La version devuelta por getResults detecta tambien
// una correccion que solo cambio el marcador o el formato.
//
// Solo editan los cuatro jugadores del partido (los de antes de la edicion) y
// los administradores. Y un jugador tiene que seguir siendo uno de los cuatro
// despues de editar (Adrian, 2026-12-07): si no, podia cambiar a los cuatro y
// dejar un partido de otros, que es justo lo que noJuegaEn cierra al subir
// uno nuevo. El aviso a los demas sale solo si cambia el marcador y lo
// cambia uno de los jugadores (editado). Devuelve forbidden, fuera, el id de
// la fila editada o null si no la encontro (y submitResult responde 409).
const RECHAZOS_DE_EDICION = {
  forbidden: 'Solo pueden editar este partido sus jugadores y los administradores.',
  fuera: 'No puedes quitarte del partido al editarlo. Si no jugaste, que lo corrija uno de los cuatro o un administrador.'
};

async function updateExistingMatch(original, m, user) {
  const id = toInt(original.id);
  const o_p1a = await getPlayerId(original.p1a);
  const o_p1b = await getPlayerId(original.p1b);
  const o_p2a = await getPlayerId(original.p2a);
  const o_p2b = await getPlayerId(original.p2b);
  const o_date = String(original.date || '').trim();
  const jugadores = [o_p1a, o_p1b, o_p2a, o_p2b, m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  if (user.role !== 'admin' && !(user.player_id && jugadores.slice(0, 4).includes(user.player_id))) return 'forbidden';
  if (noJuegaEn(user, m)) return 'fuera';
  // Las pestañas que se abrieron antes de tener versión deben recargar.
  if (!id || typeof original.version !== 'string' || !/^\d+$/.test(original.version)) return null;
  const cambiaDatos = o_date !== m.date || jugadores.slice(0, 4).some((j, i) => j !== jugadores[i + 4]);
  if (cambiaDatos) {
    const conflicto = await conflictoDeConvocatoria(id, m);
    if (conflicto) return conflicto;
  }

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
        set2_team2 AS a22, set3_team1 AS a13, set3_team2 AS a23,
        format AS formato_anterior
      FROM matches WHERE id = ${id}
    ) AS antes
    WHERE matches.id = ${id}
      AND matches.xmin::text = ${original.version}
      AND date = ${o_date}
      AND player1a_id IS NOT DISTINCT FROM ${o_p1a}
      AND player1b_id IS NOT DISTINCT FROM ${o_p1b}
      AND player2a_id IS NOT DISTINCT FROM ${o_p2a}
      AND player2b_id IS NOT DISTINCT FROM ${o_p2b}
    RETURNING matches.id, antes.*`;
  return editado(upd, user, jugadores, m, cambiaDatos);
}

// Desde el 2026-10-18 (lo pidio Adrian) solo avisa un cambio del resultado
// guardado, hecho por uno de los jugadores del partido: corregir la fecha o
// un nombre no avisa, y un administrador que no juega ese partido tampoco.
async function editado(resultado, user, jugadores, m, cambiaDatos) {
  if (!resultado.rowCount) return null;
  const a = resultado.rows[0];
  const sets = [[a.a11, m.s11], [a.a21, m.s21], [a.a12, m.s12], [a.a22, m.s22], [a.a13, m.s13], [a.a23, m.s23]];
  const cambioElResultado = sets.some(([antes, ahora]) => String(antes ?? '') !== String(ahora ?? ''));
  const juegaEl = Boolean(user.player_id) && jugadores.slice(0, 4).includes(user.player_id);
  if (cambioElResultado || cambiaDatos || a.formato_anterior !== m.format) await recalcularSinRuido('resultado editado');
  if (cambioElResultado && juegaEl) {
    await avisarEdicion(user, jugadores, m.date, a.id).catch((err) => console.error('Aviso de resultado editado', err));
  }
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

// Los dos avisos de un partido recien insertado: «compruébalo» (igual que una
// edicion posterior) y el push de valorar a los companeros.
// Devuelve el id del partido para los clientes del endpoint individual.
async function avisarAltaDePartido(user, m) {
  const nuevo = await insertMatch(m);
  const jugadores = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  await avisarResultadoNuevo(user, jugadores, m.date, nuevo);
  await avisarPartidoNuevo(user, jugadores, m.date, nuevo);
  return nuevo;
}

async function submitResult(req, res, user) {
  try {
    await ensureSchema();
    const data = await readBody(req);
    if (!data || typeof data !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid request' });
      return;
    }

    // La edición toma el formato histórico de la fila. El marcador se
    // valida antes de escribir.
    const original = data._original;
    const contexto = await contextoDeResultado(toInt(original?.id));
    if (vetadoPorTorneo(res, contexto)) return;
    const esAUnSet = contexto?.format === 'bo1_regular';
    const scoreError = esAUnSet ? validateBo1Score(data) : validateBo3Score(data);
    if (scoreError) {
      res.status(400).json({ ok: false, error: 'invalid_score', message: scoreError });
      return;
    }

    const m = await partidoDelCuerpo(data);
    if (esAUnSet) m.format = 'bo1_regular';
    const problema = problemaDelPartido(m);
    if (problema) {
      res.status(400).json({ ok: false, error: 'bad_match', message: problema });
      return;
    }

    const editada = (original && typeof original === 'object') ? await updateExistingMatch(original, m, user) : null;
    if (RECHAZOS_DE_EDICION[editada]) {
      res.status(403).json({ ok: false, error: 'forbidden', message: RECHAZOS_DE_EDICION[editada] });
      return;
    }
    if (editada?.message) return res.status(400).json({ ok: false, error: 'bad_match', message: editada.message });
    if (editada) return res.status(200).json({ ok: true });
    // Una edicion que no encuentra su partido no se convierte en un partido
    // nuevo: casi siempre es que otro lo edito mientras tanto, y guardarlo
    // lo duplicaria.
    if (original && typeof original === 'object') {
      res.status(409).json({ ok: false, error: 'conflict', message: 'Alguien ha editado este partido mientras lo tenías abierto. Recarga y vuelve a intentarlo.' });
      return;
    }

    const ajeno = noJuegaEn(user, m);
    if (ajeno) {
      res.status(403).json({ ok: false, error: 'forbidden', message: ajeno });
      return;
    }
    const matchId = await avisarAltaDePartido(user, m);
    await cerrarConvocatoriaDe(m, matchId);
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
    if (vetadoPorTorneo(res, await contextoDeResultado(id))) return;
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
    if (!id || !await borrarResultadoConConvocatoria(id, date, jugadores)) {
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
    const result = await sql`UPDATE players SET active = FALSE WHERE name = ${name} RETURNING id, name`;
    const salidas = result.rowCount ? await darDeBaja(result.rows[0]) : {};
    res.status(200).json({ ok: true, deleted: result.rowCount > 0, ...salidas });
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

// La ficha y la cuenta se comprueban las dos antes de guardar ninguna: cada una
// devuelve { fallo } o { guardar }. Hasta el 2026-12-28 la ficha se guardaba
// primero, y si fallaba la cuenta el jugador quedaba dado de baja con sus
// plazas puestas mientras la pantalla decia «No se pudo guardar».
async function fichaEditada(playerId, data) {
  const name = String(data.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60 || /[<>"'`&]/.test(name)) {
    return { fallo: 'El nombre tiene que tener entre 2 y 60 caracteres, sin < > " \' ` ni &.' };
  }
  const otro = await jugadorConEseNombre(name, playerId);
  if (otro) return { fallo: `Ya hay otro jugador con ese nombre (${otro.name}).` };
  const { rowCount } = await sql`SELECT 1 FROM players WHERE id = ${playerId}`;
  if (!rowCount) return { fallo: 'Ese jugador ya no existe.' };
  return {
    guardar: () => sql`UPDATE players SET name = ${name}, active = ${data.active !== false} WHERE id = ${playerId}`
  };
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

async function cuentaEditada(userId, data, admin) {
  const { rows } = await sql`SELECT role FROM users WHERE id = ${userId}`;
  if (!rows.length) return { fallo: 'Esa cuenta ya no existe.' };
  const role = String(data.role || rows[0].role);
  if (!ROLES.includes(role)) return { fallo: 'Tipo de usuario no válido.' };
  if (userId === admin.id && role !== rows[0].role) return { fallo: 'No puedes cambiar el tipo de tu propia cuenta.' };
  const { form, fallo } = await inscripcionEditada(userId, data.form);
  if (fallo) return { fallo };
  if (data.status !== undefined && data.status !== 'pending') return { fallo: 'Estado no válido.' };
  if (data.status === 'pending' && userId === admin.id) return { fallo: 'No puedes cambiar el estado de tu propia cuenta.' };
  return {
    guardar: async () => {
      await sql`
        UPDATE users SET role = ${role},
          signup_form = COALESCE(${form ? JSON.stringify(form) : null}::jsonb, signup_form)
        WHERE id = ${userId}`;
      if (data.status === 'pending') await volverAPendiente(userId);
    }
  };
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

// Despues de guardar: asi nadie le vuelve a apuntar entre medias.
async function salidasDe(playerId, userId, data) {
  if (playerId && data.active === false) {
    return darDeBaja({ id: playerId, name: String(data.name).trim().replace(/\s+/g, ' ') });
  }
  return userId && data.status === 'pending' ? sinAcceso(userId) : {};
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
    const partes = [];
    if (playerId) partes.push(await fichaEditada(playerId, data));
    if (userId) partes.push(await cuentaEditada(userId, data, user));
    const { fallo } = partes.find((p) => p.fallo) || {};
    if (fallo) {
      res.status(400).json({ ok: false, error: 'bad_edit', message: fallo });
      return;
    }
    for (const parte of partes) await parte.guardar();
    res.status(200).json({ ok: true, ...await salidasDe(playerId, userId, data) });
  } catch (err) {
    console.error('write:updatePlayer error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

const votoRechazado = (res, estado, error, message) => res.status(estado).json({ ok: false, error, message });

async function submitVote(req, res, user) {
  try {
    await ensureSchema();
    const data = await readBody(req);
    const date = data && data.date ? String(data.date) : '';
    const name = data && data.name ? String(data.name) : '';
    const slots = Array.isArray(data && data.slots)
      ? [...new Set(data.slots.map((slot) => String(slot || '').trim()))]
      : [];

    if (!date || !name) return votoRechazado(res, 400, 'missing_data', 'Elige un jugador.');
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const fecha = partes && new Date(Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])));
    const fechaValida = fecha && fecha.getUTCFullYear() === Number(partes[1])
      && fecha.getUTCMonth() === Number(partes[2]) - 1 && fecha.getUTCDate() === Number(partes[3]);
    // Las franjas del horario de las pistas de ese dia (api/_horario.js).
    const horasValidas = new Set(franjasDelDia(date));
    if (!fechaValida || slots.some((hora) => !horasValidas.has(hora))) {
      return votoRechazado(res, 400, 'bad_slots', 'Ese día o esas horas no valen. Recarga la página y vuelve a marcarlas.');
    }
    // Un dia que ya paso no se vota: getSlots borra las franjas vencidas en la
    // siguiente lectura, asi que se guardaba algo que desaparecia sin avisar.
    if (date < hoyEnMadrid()) return votoRechazado(res, 409, 'past_date', 'Ese día ya ha pasado: ya no se puede apuntar disponibilidad.');

    // Desde el 2026-10-17 cada uno apunta solo su disponibilidad (un admin, la
    // de cualquiera), y el jugador tiene que existir: antes cualquier nombre
    // valia y se creaba como ficha.
    const playerId = await getPlayerId(name);
    if (!playerId) return votoRechazado(res, 400, 'unknown_player', 'Ese jugador no está en la lista.');
    if (user.role !== 'admin' && playerId !== user.player_id) {
      return votoRechazado(res, 403, 'forbidden', 'Solo puedes apuntar tu propia disponibilidad.');
    }
    // getSlots no ensena las horas de un dado de baja: guardarlas seria mentir.
    if (playerId === user.player_id && estaDeBaja(res, user)) return;

    await guardarDisponibilidad(playerId, date, slots);

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('write:submitVote error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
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
    case 'submitResults':
      return submitResults(req, res, user);
    case 'submitResult':
      return submitResult(req, res, user);
    case 'deleteResult':
      return deleteResult(req, res, user);
    case 'deleteName':
      return deleteName(req, res, user);
    case 'updatePlayer':
      return updatePlayer(req, res, user);
    case 'accesoReservas':
      return cambiarAccesoReservas(req, res, user);
    case 'pedirPista':
      return pedirPista(req, res, user);
    case 'anularPista':
      return anularPista(req, res, user);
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
