// Las acciones de invitado, por `api/partidos.js` (no caben mas funciones de
// Vercel: ya hay doce). Las de la pagina `/amistoso` no piden sesion: entra
// cualquiera con el enlace. `quitar-invitado` es de quien creo el partido o
// de un administrador, y las de `_invitados-admin.js`, solo de
// administradores.
//
// Detalle: ai_context/amistosos.md
import { readBody, toInt } from './_db.js';
import { usuarioDeLaPeticion, sinCache } from './_auth.js';
import { ensurePartidosSchema } from './_partidos.js';
import {
  ensureAmistososSchema, esAmistoso, partidoVivo, ocupantesDe, ocupadasDe, jugadoresDe, enEsperaDe
} from './_amistosos.js';
import { unAmistoso } from './_amistosos-lista.js';
import { avisarApuntado, partidoDice } from './_partidos-avisos.js';
import { avisarPlazaLibre } from './_partidos-editar.js';
import { crearAviso } from './_avisos.js';
import { destinoDe } from './_mudanza.js';
import {
  amistosoDelEnlace, invitadoDeLaPeticion, leerInvitado, leerContacto, crearInvitado,
  anadirContacto, apuntarInvitado, quitarInvitado, ponerCookie, quitarCookie, nivelesDeInvitado
} from './_invitados.js';
import { ACCIONES_DE_ADMIN } from './_invitados-admin.js';

function error(res, codigo, estado, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
}

// Lo que ve el invitado: el partido sin ids de socios, y el mismo si esta.
function vistaDe(partido, yo) {
  const plazas = partido.plazas.map((p) => ({
    puesto: p.puesto,
    ocupada: Boolean(p.playerId || p.invitadoId),
    nombre: p.nombre,
    invitado: Boolean(p.invitadoId),
    nivel: p.invitadoId ? p.nivelDicho : p.categoria,
    soyYo: Boolean(yo && p.invitadoId === yo.id),
    organiza: Boolean(p.playerId) && p.playerId === partido.creadorId
  }));
  const campos = ['empieza', 'duracion', 'sedeNombre', 'sedePistas', 'nivelesTexto', 'tipo', 'tipoTexto',
    'creadorNombre', 'libres', 'cancelado', 'cerrado', 'admiteCambios', 'jugado'];
  return { ...Object.fromEntries(campos.map((c) => [c, partido[c]])), plazas };
}

// El amistoso del enlace, siguiendo un cambio de tipo. Null si no existe.
async function delEnlace(token) {
  const id = await amistosoDelEnlace(token);
  if (!id) return null;
  const destino = await destinoDe(id);
  return { id: destino || id, aRanking: Boolean(destino && !esAmistoso(destino)) };
}

async function ver(req, res) {
  const enlace = await delEnlace(req.query?.t);
  if (!enlace) return error(res, 'not_found', 404, 'Ese enlace no es de ningún partido.');
  // Un socio con sesion ve el partido de verdad, con todo lo suyo.
  if (await usuarioDeLaPeticion(req)) return res.status(200).json({ ok: true, socio: true, id: enlace.id });
  if (enlace.aRanking) return res.status(200).json({ ok: true, aRanking: true });
  const yo = await invitadoDeLaPeticion(req);
  if (yo) ponerCookie(req, res, yo.token);
  const partido = await unAmistoso(enlace.id, null);
  res.status(200).json({
    ok: true,
    partido: vistaDe(partido, yo),
    yo: yo ? { nombre: yo.nombre, nivel: yo.nivel, tieneContacto: yo.tiene_contacto } : null,
    niveles: nivelesDeInvitado()
  });
}

async function apuntarme(req, res) {
  const data = await readBody(req);
  const enlace = await delEnlace(data?.t);
  if (!enlace || enlace.aRanking) return error(res, 'not_found', 404, 'Ese enlace no es de ningún amistoso.');
  const partido = await partidoVivo(enlace.id);
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya no admite gente.');
  if (await ocupadasDe(partido.id) >= 4) return error(res, 'full', 409, 'Se ha ocupado la última plaza.');
  let yo = data?.nuevo ? null : await invitadoDeLaPeticion(req);
  if (!yo) {
    const leido = leerInvitado(data);
    if (leido.error) return error(res, leido.error[0], 400, leido.error[1]);
    const creado = await crearInvitado(leido.datos);
    yo = { ...creado.invitado, token: creado.token };
  }
  ponerCookie(req, res, yo.token);
  const puesto = await apuntarInvitado(partido.id, yo.id);
  if (puesto === 'already_in') return error(res, 'already_in', 409, 'Ya estabas apuntado.');
  if (puesto === 'full') return error(res, 'full', 409, 'Se ha ocupado la última plaza.');
  if (puesto === 'too_late') return error(res, 'too_late', 409, 'Ese partido ya no admite gente.');
  await avisarApuntado(partido, { id: null, nombre: `${yo.nombre} (invitado)` }, await ocupantesDe(partido.id))
    .catch((err) => console.error('Aviso de invitado', err));
  res.status(200).json({ ok: true, puesto });
}

async function contacto(req, res) {
  const yo = await invitadoDeLaPeticion(req);
  if (!yo) return error(res, 'no_guest', 403, 'Apúntate primero a un partido.');
  const data = await readBody(req);
  const leido = leerContacto(data);
  if (leido.error) return error(res, leido.error[0], 400, leido.error[1]);
  if (!leido.datos.correo && !leido.datos.telefono) return error(res, 'bad_request', 400, 'Escribe un correo o un teléfono.');
  if (!await anadirContacto(yo.id, leido.datos)) {
    return error(res, 'has_contact', 409, 'Ya nos diste un contacto. Para cambiarlo o borrarlo, pídeselo a un administrador.');
  }
  res.status(200).json({ ok: true });
}

// «No soy X»: este movil deja de ser ese invitado. El invitado sigue.
async function noSoy(req, res) {
  quitarCookie(req, res);
  res.status(200).json({ ok: true });
}

async function quitar(req, res) {
  const user = await usuarioDeLaPeticion(req);
  if (!user) return error(res, 'unauthorized', 401, 'Entra en /cuenta para usar la aplicación.');
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya ha empezado o no existe.');
  if (partido.creador_player_id !== user.player_id && user.role !== 'admin') {
    return error(res, 'forbidden', 403, 'Solo pueden quitar a alguien quien creó el partido y los administradores.');
  }
  const estaba = await ocupadasDe(partido.id);
  const nombre = await quitarInvitado(partido.id, toInt(data?.invitadoId));
  if (!nombre) return error(res, 'not_joined', 409, 'Esa persona ya no está en el partido.');
  const quien = user.player_name || 'Alguien';
  const otros = (await jugadoresDe(partido.id)).filter((id) => id !== user.player_id);
  await crearAviso(otros, `${quien} ha quitado a ${nombre} (invitado) del partido del ${partidoDice(partido)}.`, `/partido?id=${partido.id}`)
    .catch((err) => console.error('Aviso de invitado quitado', err));
  if (estaba === 4) await avisarPlazaLibre(partido, await enEsperaDe(partido.id)).catch(() => {});
  res.status(200).json({ ok: true });
}

const ACCIONES = {
  'invitado-ver': ['GET', ver],
  'invitado-apuntarme': ['POST', apuntarme],
  'invitado-contacto': ['POST', contacto],
  'invitado-no-soy': ['POST', noSoy],
  'quitar-invitado': ['POST', quitar],
  ...ACCIONES_DE_ADMIN
};

// True si la accion era de invitado y ya se contesto.
export async function atenderInvitados(req, res, action) {
  if (!Object.prototype.hasOwnProperty.call(ACCIONES, action)) return false;
  const [metodo, manejador] = ACCIONES[action];
  if (req.method !== metodo) {
    res.setHeader('allow', metodo);
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return true;
  }
  sinCache(res);
  try {
    await ensurePartidosSchema();
    await ensureAmistososSchema();
    await manejador(req, res);
  } catch (err) {
    console.error(`partidos:${action} error`, err);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'server_error' });
  }
  return true;
}
