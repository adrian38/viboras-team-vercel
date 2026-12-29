// Lo que la pagina /cuenta-nueva ensena de quien ha entrado: su cuenta, su
// ficha de inscripcion, sus partidos, lo que le han valorado, lo que tiene
// votado y sus dispositivos.
//
// Todo de uno mismo: ninguna consulta recibe un id de jugador de fuera, el de
// la sesion y ya. La excepcion es action=jugador, el perfil publico de otro
// jugador, que solo lee y deja fuera todo lo personal (ver jugadorPublico).
// De escritura hay cuatro acciones: el lado de pista, la ficha de inscripcion,
// la foto (api/_foto.js) y a quien sigo (api/_seguir.js), las cuatro sobre lo
// de uno mismo. action=foto por
// GET es la otra lectura de otro jugador: la imagen de su circulo.
//
// Lo que la pagina ensena y aqui no esta es el rating, que lo calcula el
// navegador a partir del historico. El motor ya esta triplicado
// (ai_context/motor_de_rating_duplicado.md) y una cuarta copia en el servidor
// seria la peor de todas. De el solo sale la salida inicial, que si es un
// dato guardado.
//
// `matches.date` es texto en dos formatos (DD/MM/AAAA y AAAA-MM-DD), como en
// api/_avisos.js: lo que no encaja en ninguno queda en NULL y fuera, en vez
// de romper la consulta.
import { sql } from './_sql.js';
import { exigirSesion, sinCache } from './_auth.js';
import { ensureSchema, readBody, EVENTOS_DE_TORNEO } from './_db.js';
import { hoyEnMadrid } from './_disponibilidad.js';
import { franjasDelDia } from './_horario.js';
import { ensureAvisosSchema, partidosParaValorar } from './_avisos.js';
import { describirInscripcion, validarInscripcion, telefonoLibre } from './_inscripcion.js';
import { ensurePushSchema } from './_push.js';
import { ensureBuzonSchema } from './_buzon.js';
import { ensureFotoSchema, versionDeFoto, guardarFoto, servirFoto } from './_foto.js';
import { seguimiento, misSeguidores, guardarSeguir } from './_seguir.js';
import { estaDeBaja } from './_baja.js';

// Donde juega cada uno. La lista manda: lo que no este aqui se rechaza,
// aunque la pagina lo deje. Misma regla que las opciones de _inscripcion.js.
const LADOS = ['drive', 'reves', 'ambos'];

// Los partidos del jugador con el equipo en el que jugo y los sets de cada
// pareja ya contados. La base de casi todo lo que sigue.
//
// Sin los de torneo: regla de Adrian (2026-11-27), igual que no dan rating
// (ai_context/los_torneos_no_puntuan_para_el_rating.md). Una derrota en el
// pozo cortaba la racha sin salir en el historico de partidos.
function partidosDe(playerId) {
  return sql`
    WITH mios AS (
      SELECT m.*,
        CASE WHEN ${playerId} IN (m.player1a_id, m.player1b_id) THEN 1 ELSE 2 END AS equipo,
        CASE
          WHEN m.date ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN m.date::date
          WHEN m.date ~ '^\\d{2}/\\d{2}/\\d{4}$' THEN to_date(m.date, 'DD/MM/YYYY')
        END AS dia
      FROM matches m
      WHERE ${playerId} IN (m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id)
        AND NOT EXISTS (
          SELECT 1 FROM events e
          WHERE e.id = m.event_id AND e.type = ANY(${EVENTOS_DE_TORNEO})
        )
    )
    SELECT id, dia, equipo,
      player1a_id, player1b_id, player2a_id, player2b_id,
      -- Los partidos de torneo (timed_games) guardan JUEGOS en estas mismas
      -- columnas, no sets: cuentan para ganados y perdidos, pero sumarlos al
      -- marcador de sets mezclaria dos unidades distintas.
      format IN ('bo3_regular', 'bo3_stb', 'bo1_regular') AS por_sets,
      (CASE WHEN set1_team1 > set1_team2 THEN 1 ELSE 0 END
       + CASE WHEN set2_team1 > set2_team2 THEN 1 ELSE 0 END
       + CASE WHEN set3_team1 > set3_team2 THEN 1 ELSE 0 END) AS sets1,
      (CASE WHEN set1_team2 > set1_team1 THEN 1 ELSE 0 END
       + CASE WHEN set2_team2 > set2_team1 THEN 1 ELSE 0 END
       + CASE WHEN set3_team2 > set3_team1 THEN 1 ELSE 0 END) AS sets2
    FROM mios
    ORDER BY dia DESC NULLS LAST, id DESC`;
}

// Partidos seguidos ganados contando desde el ultimo. Un empate a sets no
// cuenta como victoria y corta la racha, que es lo que es.
function rachaDe(filas) {
  let racha = 0;
  for (const f of filas) {
    const mios = f.equipo === 1 ? f.sets1 : f.sets2;
    const suyos = f.equipo === 1 ? f.sets2 : f.sets1;
    if (mios <= suyos) break;
    racha += 1;
  }
  return racha;
}

// El otro de tu pareja, o los dos de enfrente, con cuantas veces y cuantas
// ganando. `cuenta` es un Map de id a { veces, ganados }.
function sumarCompanerosYRivales(filas) {
  const companeros = new Map();
  const rivales = new Map();
  const anotar = (mapa, id, gano) => {
    if (!id) return;
    const r = mapa.get(id) || { veces: 0, ganados: 0 };
    r.veces += 1;
    if (gano) r.ganados += 1;
    mapa.set(id, r);
  };
  for (const f of filas) {
    const gano = (f.equipo === 1 ? f.sets1 : f.sets2) > (f.equipo === 1 ? f.sets2 : f.sets1);
    const mi = f.equipo === 1 ? [f.player1a_id, f.player1b_id] : [f.player2a_id, f.player2b_id];
    const otra = f.equipo === 1 ? [f.player2a_id, f.player2b_id] : [f.player1a_id, f.player1b_id];
    anotar(companeros, mi.find((id) => id !== f.player_id_mio), gano);
    for (const id of otra) anotar(rivales, id, gano);
  }
  return { companeros, rivales };
}

// El de mas veces, con su nombre. null si no hay ninguno.
async function masFrecuente(mapa) {
  let mejor = null;
  for (const [id, r] of mapa) {
    if (!mejor || r.veces > mejor.veces) mejor = { id, ...r };
  }
  if (!mejor) return null;
  const { rows } = await sql`
    SELECT p.name, f.updated_at AS foto_at
    FROM players p LEFT JOIN player_photos f ON f.player_id = p.id
    WHERE p.id = ${mejor.id}`;
  if (!rows.length) return null;
  return {
    id: mejor.id,
    nombre: rows[0].name,
    foto: versionDeFoto(rows[0].foto_at),
    veces: mejor.veces,
    porcentaje: Math.round((mejor.ganados / mejor.veces) * 100)
  };
}

function totales(filas) {
  const t = { jugados: filas.length, ganados: 0, setsFavor: 0, setsContra: 0 };
  for (const f of filas) {
    const mios = f.equipo === 1 ? f.sets1 : f.sets2;
    const suyos = f.equipo === 1 ? f.sets2 : f.sets1;
    if (f.por_sets) {
      t.setsFavor += mios;
      t.setsContra += suyos;
    }
    if (mios > suyos) t.ganados += 1;
  }
  t.porcentaje = t.jugados ? Math.round((t.ganados / t.jugados) * 100) : 0;
  return t;
}

// Un partido organizado y todavia sin resultado esta en `matches` con el
// marcador a 0-0 (asi lo deja /day al formar las parejas). No se ha jugado:
// contarlo lo meteria en los perdidos y hundiria el porcentaje.
function decidido(f) {
  return f.sets1 + f.sets2 > 0;
}

async function partidos(playerId) {
  const { rows: todas } = await partidosDe(playerId);
  const rows = todas.filter(decidido);
  // El id propio no viene en la fila: se lo ponemos para no pasarlo por
  // parametro a cada ayudante.
  for (const f of rows) f.player_id_mio = playerId;
  const { companeros, rivales } = sumarCompanerosYRivales(rows);
  const ultimo = rows.find((f) => f.dia);
  return {
    ...totales(rows),
    racha: rachaDe(rows),
    ultimo: ultimo ? ultimo.dia : null,
    companero: await masFrecuente(companeros),
    rival: await masFrecuente(rivales)
  };
}

// La calificacion de estrellas NO se calcula aqui, aunque las opiniones si
// salgan de esta consulta. Lleva dentro la fiabilidad del ranking —el RD de
// Glicko— y el RD
// solo existe en el navegador: lo saca el motor recorriendo el historico
// (ai_context/motor_de_rating_duplicado.md). Calcularlo tambien aqui seria
// una cuarta copia del motor en el servidor.
//
// Asi que de aqui salen las opiniones en crudo y la cuenta la echa
// cuenta-perfil.js cuando cuenta-rating.js le pasa el RD.

// Lo que le han votado a uno, agregado: nunca dice quien voto que. Lo
// comparten /cuenta y el perfil publico (/jugador). Mismo filtro que read.js
// (getNivelVotos): solo cuentan los votos entre jugadores que siguen en el
// partido.
async function opiniones(playerId) {
  const { rows } = await sql`
    SELECT
      count(*) FILTER (WHERE f.actitud = 'buen_rollo')::int AS buen_rollo,
      count(*) FILTER (WHERE f.actitud = 'neutro')::int AS neutro,
      count(*) FILTER (WHERE f.actitud = 'mejorable')::int AS mejorable,
      count(*) FILTER (WHERE f.nivel IS NOT NULL)::int AS nivel_votos,
      COALESCE(SUM(CASE f.nivel
        WHEN 'por_debajo' THEN -1 WHEN 'por_encima' THEN 1 ELSE 0 END), 0)::int AS nivel_neto
    FROM match_feedback_por_dia f
    WHERE f.rated_player_id = ${playerId}`;
  const v = rows[0];
  const votos = v.buen_rollo + v.neutro + v.mejorable;
  return {
    votos,
    // De 0 a 1, en crudo: la nota se compone en el navegador. null cuando
    // todavia no le ha votado nadie, que no es lo mismo que un cero.
    buenRollo: votos ? v.buen_rollo / votos : null,
    nivelVotos: v.nivel_votos,
    nivelNeto: v.nivel_neto
  };
}

async function valoraciones(playerId) {
  const v = await opiniones(playerId);
  // El filtro no sobra: partidosParaValorar() devuelve TODOS los partidos
  // recientes con lo que falta de cada uno, no solo los que tienen algo
  // pendiente. Sin el, un jugador al dia veia «te faltan 8 valoraciones»
  // teniendo las ocho hechas. Mismo filtro que la campanita (_avisos.js:132).
  const pendientes = (await partidosParaValorar(playerId))
    .filter((p) => p.faltanActitud > 0 || p.faltanNivel > 0);
  return { ...v, pendientes: pendientes.length };
}

// La ficha cuenta las mismas franjas que se pueden ver y marcar en /day.
async function disponibilidad(playerId) {
  const { rows } = await sql`
    SELECT date, array_agg(hour) AS horas
    FROM availability
    WHERE player_id = ${playerId} AND date >= ${hoyEnMadrid()}
      AND date ~ '^\\d{4}-\\d{2}-\\d{2}$'
    GROUP BY date ORDER BY date`;
  const dias = rows.map(({ date, horas }) => {
    const visibles = franjasDelDia(date);
    return { dia: date, horas: horas.filter((hora) => visibles.includes(hora)).length };
  }).filter(({ horas }) => horas > 0);
  return {
    franjas: dias.reduce((n, r) => n + r.horas, 0),
    dias
  };
}

async function dispositivos(userId) {
  // Las dos tablas las crea quien las usa, y puede que nadie lo haya hecho
  // todavia en este arranque: sin esto, un grupo sin push rompe la pagina.
  await ensurePushSchema();
  await ensureBuzonSchema();
  const { rows } = await sql`
    SELECT
      (SELECT count(*) FROM push_subscriptions WHERE user_id = ${userId})::int AS push,
      (SELECT count(*) FROM buzon WHERE user_id = ${userId})::int AS buzon`;
  return rows[0];
}

// Las respuestas de la inscripcion con su titulo y su texto, en el orden en
// que se preguntaron. El formulario vive en _inscripcion.js: si cambia una
// opcion alli, aqui sale sola.
// El nivel BK no se edita: de el salen los puntos de partida del rating, asi
// que lo cambia un administrador. El nombre del grupo y el correo tampoco,
// pero esos ni siquiera estan en el formulario.
const NO_SE_EDITA = ['bkLevel'];

function ficha(form) {
  const datos = form || {};
  const hayForm = Boolean(form);
  return describirInscripcion().map(({ campo, titulo, opciones }) => {
    const valor = datos[campo];
    const texto = opciones ? (opciones.find(([v]) => v === valor) || [])[1] : valor;
    return {
      campo,
      titulo,
      valor: texto || null,
      crudo: valor === undefined ? null : valor,
      opciones: opciones || null,
      // Sin formulario no hay nada que editar: las cuentas anteriores al
      // 2026-10-17 no lo rellenaron y validarlo a medias lo rechazaria entero.
      editable: hayForm && !NO_SE_EDITA.includes(campo)
    };
  });
}

async function cuenta(userId) {
  const { rows } = await sql`
    SELECT u.email, u.role, u.status, u.created_at, u.email_verified_at, u.signup_form,
           u.player_id, p.name AS player_name, p.initial_rating, p.court_side,
           f.updated_at AS foto_at
    FROM users u LEFT JOIN players p ON p.id = u.player_id
    LEFT JOIN player_photos f ON f.player_id = u.player_id
    WHERE u.id = ${userId}`;
  const u = rows[0] || {};
  return {
    nombre: u.player_name || null,
    // Sin jugador no hay donde colgar la foto: la pagina esconde el boton.
    jugador: u.player_id || null,
    foto: versionDeFoto(u.foto_at),
    correo: u.email,
    correoVerificado: Boolean(u.email_verified_at),
    alta: u.created_at,
    rol: u.role,
    estado: u.status,
    salida: u.initial_rating === null || u.initial_rating === undefined ? null : Number(u.initial_rating),
    // Quien no lo ha elegido juega en los dos lados mientras no diga otra
    // cosa: es lo que hacia el grupo antes de que existiera el campo.
    lado: LADOS.includes(u.court_side) ? u.court_side : 'ambos',
    ficha: ficha(u.signup_form)
  };
}

// Sin ficha de jugador no hay partidos, ni valoraciones, ni disponibilidad:
// todo eso cuelga de players.id. La cuenta si existe, asi que se responde lo
// que hay y la pagina esconde el resto.
async function todo(req, res, user) {
  const datos = { ok: true, cuenta: await cuenta(user.id), dispositivos: await dispositivos(user.id) };
  if (user.player_id) {
    await ensureAvisosSchema();
    datos.partidos = await partidos(user.player_id);
    datos.valoraciones = await valoraciones(user.player_id);
    datos.disponibilidad = await disponibilidad(user.player_id);
    datos.seguidores = await misSeguidores(user.player_id);
  }
  res.status(200).json(datos);
}

// El perfil de OTRO jugador, el que se abre tocando su tarjeta en /comunidad
// (/jugador?id=N). Solo lectura y solo lo que el grupo ya ve o puede ver:
// nombre, lado, horarios generales (los mismos de /comunidad), salida del
// rating, partidos y las opiniones agregadas. Fuera, a proposito: correo,
// telefono, nombre y apellidos y el resto de la ficha de inscripcion (son de
// los administradores), las horas votadas en /day (privadas,
// ai_context/disponibilidad_quien_la_ve.md), dispositivos y pendientes.
// Los de baja no salen, igual que en /comunidad.
// De sus seguidores sale cuantos son, no quienes (api/_seguir.js).
async function jugadorPublico(req, res, user) {
  const id = Number(req.query?.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ ok: false, error: 'bad_id' });
    return;
  }
  const { rows } = await sql`
    SELECT p.id, p.name, p.court_side, p.initial_rating,
      (SELECT u.signup_form->>'availability' FROM users u
        WHERE u.player_id = p.id AND u.status = 'active' ORDER BY u.id LIMIT 1) AS horarios,
      (SELECT f.updated_at FROM player_photos f WHERE f.player_id = p.id) AS foto_at
    FROM players p WHERE p.id = ${id} AND p.active = TRUE`;
  if (!rows.length) {
    res.status(404).json({ ok: false, error: 'not_found', message: 'Ese jugador no está en el grupo.' });
    return;
  }
  const p = rows[0];
  const textos = Object.fromEntries(describirInscripcion().flatMap((c) => c.opciones || []));
  await ensureAvisosSchema();
  res.status(200).json({
    ok: true,
    jugador: {
      id: p.id,
      nombre: p.name,
      foto: versionDeFoto(p.foto_at),
      lado: LADOS.includes(p.court_side) ? p.court_side : 'ambos',
      horarios: textos[p.horarios] || null,
      salida: p.initial_rating === null ? null : Number(p.initial_rating),
      ...(await seguimiento(user.player_id))(p.id)
    },
    partidos: await partidos(p.id),
    valoraciones: await opiniones(p.id)
  });
}

// Lo unico que se escribe desde aqui, y solo sobre la ficha de uno mismo.
// Sin ficha de jugador no hay donde guardarlo: la cuenta todavia no esta
// enlazada con ningun jugador.
async function guardarLado(req, res, user) {
  const lado = String((await readBody(req))?.lado || '');
  if (!LADOS.includes(lado)) {
    res.status(400).json({ ok: false, error: 'bad_side', message: 'Elige drive, revés o los dos.' });
    return;
  }
  if (!user.player_id) {
    res.status(409).json({ ok: false, error: 'no_player', message: 'Tu cuenta todavía no tiene jugador asignado.' });
    return;
  }
  await sql`UPDATE players SET court_side = ${lado} WHERE id = ${user.player_id}`;
  res.status(200).json({ ok: true, lado });
}

// Un campo del formulario de inscripcion. Se valida el formulario ENTERO con
// el cambio dentro (validarInscripcion), no el campo suelto: es la misma
// puerta por la que entro el alta, asi que nadie puede dejar aqui algo que no
// habria podido escribir al registrarse.
async function guardarFicha(req, res, user) {
  const datos = await readBody(req);
  const campo = String(datos?.campo || '');
  // La sesion no trae el formulario: se lee aqui, que ademas es la version
  // que hay ahora mismo y no la que vio la pagina hace diez minutos.
  const { rows } = await sql`SELECT signup_form FROM users WHERE id = ${user.id}`;
  const actual = rows.length ? rows[0].signup_form : null;
  const editable = ficha(actual).find((f) => f.campo === campo && f.editable);
  if (!editable) {
    res.status(400).json({ ok: false, error: 'bad_field', message: 'Ese dato no se puede cambiar desde aquí.' });
    return;
  }
  const propuesta = { ...actual, [campo]: String(datos?.valor ?? '') };
  const { form, error, message } = validarInscripcion(propuesta);
  if (error) {
    res.status(400).json({ ok: false, error, message });
    return;
  }
  const chocado = campo === 'phone' ? await telefonoLibre(form, user.id) : null;
  if (chocado) {
    res.status(409).json({ ok: false, ...chocado });
    return;
  }
  await sql`UPDATE users SET signup_form = ${JSON.stringify(form)}::jsonb WHERE id = ${user.id}`;
  res.status(200).json({ ok: true, ficha: ficha(form) });
}

export default async function handler(req, res) {
  const user = await exigirSesion(req, res);
  if (!user) return;
  const accion = String(req.query?.action || '');
  const escribe = req.method === 'POST' && ['lado', 'ficha', 'foto', 'seguir'].includes(accion);
  if (req.method !== 'GET' && !escribe) {
    res.setHeader('allow', 'GET, POST');
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }
  try {
    await ensureSchema();
    await ensureFotoSchema();
    // La imagen lleva su propia cache: sinCache se la quitaria.
    if (accion === 'foto' && !escribe) { await servirFoto(req, res); return; }
    sinCache(res);
    if (accion === 'foto') await guardarFoto(res, user, await readBody(req));
    // Un dado de baja no cuenta como seguidor ni tiene perfil al que llevar el
    // aviso de «ha empezado a seguirte».
    else if (accion === 'seguir' && escribe) { if (!estaDeBaja(res, user)) await guardarSeguir(res, user, await readBody(req)); }
    else if (accion === 'lado' && escribe) await guardarLado(req, res, user);
    else if (escribe) await guardarFicha(req, res, user);
    else if (accion === 'jugador') await jugadorPublico(req, res, user);
    else await todo(req, res, user);
  } catch (err) {
    console.error('perfil error', err);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'server_error' });
  }
}
