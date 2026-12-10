// Lo que `api/partidos.js` necesita para convivir con los amistosos, fuera de
// el para que no pase de 600 lineas: repartir la accion, juntar las listas y
// mirar el solape en los dos tipos.
//
// Detalle: ai_context/amistosos.md
import { readBody, toInt } from './_db.js';
import { partidoQueSePisa, jugadoresDe, creadosHoy } from './_partidos.js';
import { esAmistoso, amistosoQueSePisa, amistososCreadosHoy, ensureAmistososSchema } from './_amistosos.js';
import { misAmistosos, amistososAbiertos } from './_amistosos-lista.js';
import { ACCIONES_DE_AMISTOSO } from './_amistosos-api.js';
import { destinoDe } from './_mudanza.js';

export { ensureAmistososSchema, misAmistosos, amistososAbiertos };

// Los de ranking y los amistosos en una sola lista, por hora, para que las
// paginas no sepan de dos.
const porHora = (a, b) => new Date(a.empieza) - new Date(b.empieza);
export const juntos = (ranking, amistosos) => [...ranking, ...amistosos].sort(porHora);

// Una persona no juega dos partidos a la vez, sea cual sea su tipo.
export async function seSolapa(playerId, empieza, duracion, exceptoId) {
  return await partidoQueSePisa(playerId, empieza, duracion, exceptoId)
    || amistosoQueSePisa(playerId, empieza, duracion, null);
}

// El tope diario de creados cuenta los dos tipos.
export async function creadosHoyDeLosDos(playerId) {
  return await creadosHoy(playerId) + await amistososCreadosHoy(playerId);
}

// `editarPartido` mira el solape con los de ranking dentro de su sentencia;
// los amistosos se miran antes, aqui. Solo quienes conservan su plaza.
export async function algunoConAmistoso(partidoId, aQuitar, empieza, duracion) {
  for (const id of await jugadoresDe(partidoId)) {
    if (!aQuitar.includes(id) && await amistosoQueSePisa(id, empieza, duracion, null)) return true;
  }
  return false;
}

// La accion de amistoso que toca, o null si es de ranking. Por el id, que en
// los amistosos empieza en 1.000.000, y al crear por el tipo elegido.
// `readBody` devuelve el cuerpo ya leido tanto en Vercel como en el Express
// local, asi que la accion lo puede volver a pedir.
export async function deAmistoso(req, action) {
  if (!Object.prototype.hasOwnProperty.call(ACCIONES_DE_AMISTOSO, action)) return null;
  if (req.method === 'GET') return esAmistoso(toInt(req.query?.id)) ? ACCIONES_DE_AMISTOSO[action] : null;
  const data = await readBody(req);
  const va = action === 'crear' ? data?.tipo === 'amistoso' : esAmistoso(toInt(data?.id));
  return va ? ACCIONES_DE_AMISTOSO[action] : null;
}

// El partido que se pide cambio de tipo y vive en otro id: `uno` contesta
// `movido` y la pantalla se va alli (`irAlMovido` en vt-partido-tarjeta.js).
export async function movidoDe(req) {
  const id = toInt(req.query?.id);
  return id ? destinoDe(id) : null;
}
