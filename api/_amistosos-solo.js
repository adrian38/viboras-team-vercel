// Las acciones que solo tiene un amistoso, por `api/partidos.js` (no caben
// mas funciones de Vercel: ya hay doce). No pasan por la sesion de alli: las
// de la pagina /amistoso son de quien no tiene cuenta, y cada manejador pide
// lo suyo (sesion, ser quien lo creo, ser administrador).
//
// Detalle: ai_context/amistosos.md
import { sinCache } from './_auth.js';
import { ensurePartidosSchema } from './_partidos.js';
import { ensureAmistososSchema } from './_amistosos.js';
import { ACCIONES_DE_INVITADO } from './_invitados-api.js';
import { ACCIONES_DE_ADMIN } from './_invitados-admin.js';
import { ACCIONES_DE_RESULTADO } from './_amistosos-resultado.js';
import { ACCIONES_DE_HISTORIAL } from './_amistosos-historial.js';
import { ACCIONES_A_MANO } from './_amistosos-a-mano.js';

const ACCIONES = { ...ACCIONES_DE_INVITADO, ...ACCIONES_DE_ADMIN, ...ACCIONES_DE_RESULTADO, ...ACCIONES_DE_HISTORIAL, ...ACCIONES_A_MANO };

// True si la accion era de estas y ya se contesto.
export async function atenderSoloAmistosos(req, res, action) {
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
