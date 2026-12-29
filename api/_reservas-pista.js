// Pedir la pista de un partido completo desde /partido, ver como va y anularla.
//
// La reserva la hace el panel de reservas (la app hermana): aqui solo se apunta
// la peticion en `reservas_pista` y se lee lo que el panel escribe. Las tablas
// y la regla de que peticion sigue valiendo, en `_reservas-tablas.js`; los
// avisos y las que hay que anular, en `_reservas-repaso.js`.
//
// Se llega por /api/read?action=getReservaPista y /api/write?action=pedirPista
// y anularPista: `api/partidos.js` esta en su techo de lineas.
//
// Detalle: ai_context/reservar_pista_desde_un_partido.md
import { sql } from './_sql.js';
import { readBody, toInt } from './_db.js';
import { sinCache } from './_auth.js';
import { unPartido } from './_partidos-lista.js';
import { esAmistoso } from './_amistosos.js';
import { unAmistoso } from './_amistosos-lista.js';
import { ensureReservasPistaSchema, panelVivo, VIVOS } from './_reservas-tablas.js';
import { anularLasQueNoValen, anunciar } from './_reservas-repaso.js';

// Las pistas que el panel sabe reservar en cada sede, numeradas desde el 1. Las
// dos descubiertas de Artxanda no estan en su lista. «Otro sitio» no se puede.
const PISTAS = { san_inazio: 8, artxanda: 4, zorrotza: 2 };

const HORA = 3600000;
const DOS_DIAS = 48 * HORA;
const ID_MAXIMO = 2147483647;

// Una reserva es una hora: un partido de dos son dos, con dos cuentas.
const horasDe = (partido) => Array.from({ length: Math.floor(partido.duracion / 60) },
  (_, i) => new Date(+new Date(partido.empieza) + i * HORA));

const diaYHora = (cuando) => new Date(cuando).toLocaleString('es-ES', {
  timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});

const leerPartido = (id, playerId) => (esAmistoso(id) ? unAmistoso(id, playerId) : unPartido(id, playerId));

// Las de un partido, con quien la pidio. Por hora sale la que la ocupa y, si no
// hay ninguna, el ultimo intento que fallo. Una anulada no se ensena: la hora
// vuelve a estar libre. Con `cuadra` falso solo sale la ya reservada, que es
// una pista pagada para lo que el partido era antes.
async function reservasDe(partidoId) {
  const { rows } = await sql`
    SELECT DISTINCT ON (b.franja, b.sede) b.*, j.name AS quien
    FROM reservas_buzon b LEFT JOIN players j ON j.id = b.player_id
    WHERE b.partido_id = ${partidoId}
      AND (b.estado = 'reservada' OR (b.cuadra AND b.estado <> 'anulada'))
    ORDER BY b.franja, b.sede, (b.estado = ANY(${VIVOS})) DESC, b.id DESC`;
  return rows;
}

// Una cuenta de Bilbao Kirolak solo admite una pista pendiente, y la web lo
// dice despues de cobrar. Ocupada va desde que se reserva (48 h antes, o ya si
// esta abierta) hasta que se juega; dos que se pisan no caben. `ocupada_hasta`
// lo dice el panel, de lo que se reservo alli.
async function cuentasDe(userId, empieza) {
  const { rows } = await sql`
    WITH desde AS (SELECT GREATEST(now(), ${empieza}::timestamptz - interval '48 hours') AS t)
    SELECT c.cuenta_id AS id, c.nombre,
      NULLIF(GREATEST(COALESCE(c.ocupada_hasta, '-infinity'), COALESCE(max(r.franja + interval '1 hour'), '-infinity')), '-infinity') AS hasta
    FROM reservas_cuentas c CROSS JOIN desde d
    LEFT JOIN reservas_pista r ON r.cuenta_id = c.cuenta_id AND r.estado = ANY(${VIVOS})
      AND r.franja + interval '1 hour' > d.t
      AND GREATEST(r.creada_at, r.franja - interval '48 hours') < ${empieza}::timestamptz + interval '1 hour'
    WHERE c.user_id = ${userId}
    GROUP BY c.cuenta_id, c.nombre, c.ocupada_hasta
    ORDER BY lower(c.nombre), c.cuenta_id`;
  const desde = Math.max(Date.now(), +new Date(empieza) - DOS_DIAS);
  return rows.map((c) => ({ id: c.id, nombre: c.nombre, ocupadaHasta: c.hasta && +new Date(c.hasta) > desde ? c.hasta : null }));
}

// Las pistas que otro partido del grupo ya tiene o va a por ellas, por hora.
// Una reservada ocupa la que cogio de verdad y suelta la que pedia; una dudosa
// puede tener cualquiera de las dos. No se dice de quien son: es otro partido.
async function pistasDeOtros(partido) {
  const { rows } = await sql`
    SELECT r.franja, n.pista FROM reservas_pista r
    CROSS JOIN LATERAL unnest(CASE WHEN r.estado = 'reservada' THEN ARRAY[COALESCE(r.pista, r.pista_pedida)]
      ELSE ARRAY[r.pista_pedida, r.pista] END) AS n(pista)
    WHERE r.sede = ${partido.sede} AND r.partido_id <> ${partido.id} AND r.estado = ANY(${VIVOS})
      AND r.franja >= ${partido.empieza}::timestamptz
      AND r.franja < ${partido.empieza}::timestamptz + ${partido.duracion} * interval '1 minute'
      AND n.pista IS NOT NULL`;
  return (franja) => [...new Set(rows.filter((r) => +new Date(r.franja) === +franja).map((r) => r.pista))];
}

async function autorizado(userId) {
  const { rows } = await sql`
    SELECT 1 FROM users WHERE id = ${userId} AND status = 'active' AND booking_role IS NOT NULL`;
  return rows.length > 0;
}

const sePuedeReservar = (partido) => partido.admiteCambios && partido.estoyDentro && partido.libres === 0
  && Boolean(PISTAS[partido.sede]);

function aReserva(fila, userId, vivo) {
  const enCurso = ['pedida', 'programada', 'intentando'].includes(fila.estado);
  const mia = fila.user_id === userId;
  return {
    id: fila.id, franja: fila.franja, estado: fila.estado, pista: fila.pista, pistaPedida: fila.pista_pedida,
    motivo: fila.motivo, quien: fila.quien, mia, cuadra: fila.cuadra,
    anulando: enCurso && !fila.vale,
    // La que se puso en la app de reservas se quita alli.
    puedoAnular: mia && enCurso && fila.vale && fila.origen === 'viboras',
    sinRespuesta: enCurso && !vivo
  };
}

// Lo que ve quien juega: como van las horas y, si puede pedir, con que. A quien
// no puede (no tiene acceso a la app de reservas, o ninguna cuenta alli) le
// llega `puedoPedir` falso y solo el estado.
export async function getReservaPista(req, res, user) {
  sinCache(res);
  try {
    const id = toInt(req.query?.partido);
    if (!(id > 0 && id <= ID_MAXIMO)) return void res.status(400).json({ ok: false, error: 'bad_data', message: 'Falta el partido.' });
    await ensureReservasPistaSchema();
    const partido = await leerPartido(id, user.player_id);
    if (!partido) return void res.status(404).json({ ok: false, error: 'not_found', message: 'Ese partido ya no existe.' });
    if (!partido.estoyDentro) return void res.status(200).json({ ok: true, reservas: [], horas: [], cuentas: [], puedoPedir: false });
    const vivo = await panelVivo();
    const reservas = (await reservasDe(id)).map((r) => aReserva(r, user.id, vivo));
    const tomadas = reservas.filter((r) => VIVOS.includes(r.estado) && r.cuadra).map((r) => +new Date(r.franja));
    const deOtros = await pistasDeOtros(partido);
    const horas = horasDe(partido).map((franja) => ({ franja, libre: !tomadas.includes(+franja), ocupadas: deOtros(franja) }));
    const cuentas = vivo && sePuedeReservar(partido) && horas.some((h) => h.libre) && await autorizado(user.id)
      ? await cuentasDe(user.id, partido.empieza) : [];
    res.status(200).json({
      ok: true, reservas, horas, cuentas, puedoPedir: cuentas.length > 0, pistas: PISTAS[partido.sede] || 0
    });
  } catch (err) {
    console.error('read:getReservaPista error', err);
    res.status(500).json({ ok: false, error: 'server_error', message: 'No se pudo ver cómo va la pista.' });
  }
}

// `puedoReservar` en cada partido de una lista: lo mismo que `puedoPedir` en
// getReservaPista, para que la tarjeta de /partidos ofrezca «Reservar pista»
// solo donde el formulario se va a abrir. Una consulta para todos, y ninguna si
// no hay ningun partido completo. Si falla, la lista sale igual, sin el boton.
export async function conReservaPista(partidos, user) {
  const ids = partidos.filter(sePuedeReservar).map((p) => p.id);
  if (!ids.length) return partidos;
  try {
    await ensureReservasPistaSchema();
    if (!await panelVivo() || !await autorizado(user.id)) return partidos;
    const { rows: cuentas } = await sql`SELECT 1 FROM reservas_cuentas WHERE user_id = ${user.id} LIMIT 1`;
    if (!cuentas.length) return partidos;
    const { rows } = await sql`
      SELECT partido_id, franja FROM reservas_buzon
      WHERE partido_id = ANY(${ids}::int[]) AND cuadra AND estado = ANY(${VIVOS})`;
    const tomada = (id, franja) => rows.some((r) => r.partido_id === id && +new Date(r.franja) === +franja);
    return partidos.map((p) => ({ ...p,
      puedoReservar: ids.includes(p.id) && horasDe(p).some((franja) => !tomada(p.id, franja)) }));
  } catch (err) {
    console.error('Reservar pista en la lista', err);
    return partidos;
  }
}

const esPista = (n, partido) => Number.isInteger(n) && n >= 1 && n <= PISTAS[partido.sede];

// Lo que llega del formulario, o la frase que lo rechaza. «Días festivos» y la
// segunda pista solo significan algo si puede coger otra, como en el panel.
function leerPeticion(data, partido) {
  const franja = horasDe(partido).find((h) => +h === +new Date(data?.franja));
  if (!franja) return { falta: 'Esa hora ya no es la del partido. Recarga y vuelve a mirarlo.' };
  if (!esPista(data.pista, partido)) return { falta: 'Elige la pista.' };
  const otraLibre = data.otraLibre === true;
  const segunda = otraLibre && data.segundaPista ? data.segundaPista : null;
  if (segunda !== null && !esPista(segunda, partido)) return { falta: 'Esa segunda pista no existe.' };
  if (segunda === data.pista) return { falta: 'La segunda pista tiene que ser otra.' };
  return { franja, pista: data.pista, otraLibre, festivo: otraLibre && data.festivo === true, segunda };
}

// Por que no se puede pedir, como [codigo, error, frase], o null.
async function impedimento(partido, user) {
  if (!partido) return [404, 'not_found', 'Ese partido ya no existe.'];
  if (!partido.estoyDentro) return [403, 'not_joined', 'Sólo puede reservar la pista quien juega el partido.'];
  if (!partido.admiteCambios) return [409, 'too_late', 'Ese partido ya ha empezado o se ha cancelado.'];
  if (partido.libres > 0) return [409, 'not_full', 'El partido ya no está completo.'];
  if (!PISTAS[partido.sede]) return [409, 'bad_place', 'En ese sitio no se puede reservar desde aquí.'];
  if (!await autorizado(user.id)) return [403, 'no_access', 'No tienes acceso a la app de reservas. Pídeselo a un administrador.'];
  if (!await panelVivo()) return [503, 'panel_down', 'El equipo que hace las reservas no contesta. Resérvala tú en Bilbao Kirolak o prueba más tarde.'];
  return null;
}

// La frase si otro partido va a por alguna de las dos pistas, o null.
async function pistaDeOtro(partido, { franja, pista, segunda }) {
  const ocupadas = (await pistasDeOtros(partido))(franja);
  const cual = [pista, segunda].find((n) => ocupadas.includes(n));
  return cual ? `La pista ${cual} a esa hora ya es para otro partido del grupo. Elige otra.` : null;
}

async function insertar(partido, user, cuentaId, p) {
  const { rows } = await sql`
    INSERT INTO reservas_pista (partido_id, franja, sede, user_id, cuenta_id, pista_pedida, otra_libre, festivo, segunda_pista)
    VALUES (${partido.id}, ${p.franja.toISOString()}, ${partido.sede}, ${user.id}, ${cuentaId}, ${p.pista}, ${p.otraLibre}, ${p.festivo}, ${p.segunda})
    ON CONFLICT DO NOTHING RETURNING id`;
  return rows[0]?.id || null;
}

export async function pedirPista(req, res, user) {
  const rechazar = (estado, error, message) => res.status(estado).json({ ok: false, error, message });
  try {
    const data = await readBody(req);
    const id = toInt(data?.partidoId);
    if (!(id > 0 && id <= ID_MAXIMO)) return rechazar(400, 'bad_data', 'Falta el partido.');
    await ensureReservasPistaSchema();
    const partido = await leerPartido(id, user.player_id);
    const no = await impedimento(partido, user);
    if (no) return rechazar(...no);
    const peticion = leerPeticion(data, partido);
    if (peticion.falta) return rechazar(400, 'bad_data', peticion.falta);
    // Lo que quedara de antes de un cambio del partido suelta su cuenta.
    await anularLasQueNoValen();
    const cuenta = (await cuentasDe(user.id, partido.empieza)).find((c) => c.id === data.cuentaId);
    if (!cuenta) return rechazar(403, 'bad_account', 'Esa cuenta ya no es tuya en la app de reservas. Elige otra.');
    if (cuenta.ocupadaHasta) {
      return rechazar(409, 'busy_account', `«${cuenta.nombre}» ya tiene una pista pendiente hasta el ${diaYHora(cuenta.ocupadaHasta)}, y Bilbao Kirolak sólo deja una.`);
    }
    const ajena = await pistaDeOtro(partido, peticion);
    if (ajena) return rechazar(409, 'court_taken', ajena);
    const nueva = await insertar(partido, user, cuenta.id, peticion);
    if (!nueva) {
      // Otro se ha adelantado en este instante: con la pista o con la hora.
      const pista = await pistaDeOtro(partido, peticion);
      if (pista) return rechazar(409, 'court_taken', pista);
      const otra = (await reservasDe(partido.id)).find((r) => +new Date(r.franja) === +peticion.franja && r.cuadra);
      return rechazar(409, 'taken', otra?.quien ? `De esa hora ya se encarga ${otra.quien}.` : 'De esa hora ya se encarga otro de los que jugáis.');
    }
    // La peticion ya esta hecha: que falle el aviso no la deshace.
    await anunciar(nueva).catch((err) => console.error('Aviso de la pista pedida', err));
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('write:pedirPista error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}

// Solo quien la pidio. Si el panel aun no la ha cogido, queda anulada ya; si
// la tiene, se le dice y contesta el: puede estar a mitad del pago.
export async function anularPista(req, res, user) {
  const rechazar = (estado, error, message) => res.status(estado).json({ ok: false, error, message });
  try {
    const data = await readBody(req);
    const id = toInt(data?.id);
    if (!(id > 0 && id <= ID_MAXIMO)) return rechazar(400, 'bad_data', 'Falta la reserva.');
    await ensureReservasPistaSchema();
    const { rows } = await sql`
      UPDATE reservas_pista SET anular_at = now(), cambiada_at = now(),
        estado = CASE WHEN estado = 'pedida' THEN 'anulada' ELSE estado END
      WHERE id = ${id} AND user_id = ${user.id} AND origen = 'viboras' AND estado IN ('pedida', 'programada', 'intentando')
      RETURNING estado`;
    if (!rows.length) return rechazar(409, 'too_late', 'Esa reserva ya no se puede anular desde aquí.');
    res.status(200).json({ ok: true, anulada: rows[0].estado === 'anulada' });
  } catch (err) {
    console.error('write:anularPista error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}
