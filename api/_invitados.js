// Invitados de amistoso: quien se apunta por el enlace sin tener cuenta.
//
// - El enlace es `/amistoso?t=<enlace_token>`, aleatorio y guardado en
//   `amistosos`: los ids son correlativos y no pueden ser la puerta.
// - Al apuntarse recibe la cookie `vt_invitado` (httpOnly, distinta de la de
//   sesion). En la base solo su SHA-256. Le reconoce en el enlace de
//   cualquier amistoso mientras exista; se renueva al usarla.
// - Da nombre y nivel; el nivel no filtra. Contacto opcional, solo con
//   consentimiento, y solo lo ven los administradores.
// - Sin avisos, sin lista de espera, y no borra nada: le quitan quien creo el
//   partido y los administradores.
// - Mismo correo o telefono que otro invitado: se une al primero como «misma
//   persona», sin decirselo a la pagina (si dijera «eres Juan», con su numero
//   cualquiera se haria pasar por el). Se guarda siempre el primero del grupo,
//   aunque coincida con otro: si no, el tercero de una cadena quedaba fuera.
//
// Detalle: ai_context/amistosos.md
import { randomBytes, createHash } from 'node:crypto';
import { sql } from './_sql.js';
import { leerCookies, esHttps, correoValido } from './_auth.js';
import { NIVELES } from './_partidos.js';
import { ensureAmistososSchema } from './_amistosos.js';

export const COOKIE_INVITADO = 'vt_invitado';
const CUATROCIENTOS_DIAS = 400 * 24 * 60 * 60;
const NOMBRE_MAXIMO = 40;

const sha256 = (texto) => createHash('sha256').update(String(texto)).digest('hex');
const aleatorio = () => randomBytes(18).toString('base64url');

export const nivelesDeInvitado = () => Object.values(NIVELES);

function cabecera(req, valor, segundos) {
  const partes = [`${COOKIE_INVITADO}=${valor}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${segundos}`];
  if (esHttps(req)) partes.push('Secure');
  return partes.join('; ');
}

export function ponerCookie(req, res, token) {
  res.setHeader('Set-Cookie', cabecera(req, token, CUATROCIENTOS_DIAS));
}

export function quitarCookie(req, res) {
  res.setHeader('Set-Cookie', cabecera(req, '', 0));
}

// El enlace de un amistoso, creado la primera vez que alguien lo pide.
export async function tokenDelEnlace(partidoId) {
  const { rows } = await sql`
    UPDATE amistosos SET enlace_token = COALESCE(enlace_token, ${aleatorio()})
    WHERE id = ${partidoId} RETURNING enlace_token`;
  return rows.length ? rows[0].enlace_token : null;
}

// El enlace para invitados de un amistoso, para la pantalla del socio.
export async function enlaceParaInvitados(partido) {
  return partido.tipo === 'amistoso' && partido.admiteCambios ? `/amistoso?t=${await tokenDelEnlace(partido.id)}` : null;
}

export async function amistosoDelEnlace(token) {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(String(token || ''))) return null;
  const { rows } = await sql`SELECT id FROM amistosos WHERE enlace_token = ${token}`;
  return rows.length ? rows[0].id : null;
}

// El invitado de la cookie, si sigue existiendo y no se asocio a un socio.
export async function invitadoDeLaPeticion(req) {
  const token = leerCookies(req)[COOKIE_INVITADO];
  if (!token) return null;
  const { rows } = await sql`
    UPDATE amistoso_invitados SET usado_at = now()
    WHERE token_hash = ${sha256(token)} AND player_id IS NULL
    RETURNING id, nombre, nivel, (correo IS NOT NULL OR telefono IS NOT NULL) AS tiene_contacto`;
  return rows.length ? { ...rows[0], token } : null;
}

// Al pedir una cuenta desde un movil que se apunto como invitado, se anota
// que esa cuenta salio de ahi: Administracion la propone al asociar. No
// asocia nada (lo hace un administrador) y nunca tumba el alta.
export async function anotarAltaDeInvitado(req, userId) {
  const token = leerCookies(req)[COOKIE_INVITADO];
  if (!token) return;
  try {
    await ensureAmistososSchema();
    await sql`
      UPDATE amistoso_invitados SET alta_user_id = ${userId}
      WHERE token_hash = ${sha256(token)} AND player_id IS NULL AND borrado_at IS NULL`;
  } catch (err) {
    console.error('invitados: anotar alta', err);
  }
}

// Nombre y nivel obligatorios; contacto solo con la casilla marcada.
// Devuelve { datos } o { error: [codigo, texto] }.
export function leerInvitado(data) {
  const nombre = String(data?.nombre || '').trim().replace(/\s+/g, ' ');
  const nivel = String(data?.nivel || '');
  if (nombre.length < 2 || nombre.length > NOMBRE_MAXIMO || /[<>"'`&]/.test(nombre)) {
    return { error: ['bad_name', `Escribe tu nombre, entre 2 y ${NOMBRE_MAXIMO} caracteres y sin signos raros.`] };
  }
  if (!nivelesDeInvitado().includes(nivel)) return { error: ['bad_level', 'Elige tu nivel.'] };
  const contacto = leerContacto(data);
  return contacto.error ? contacto : { datos: { nombre, nivel, ...contacto.datos } };
}

export function leerContacto(data) {
  const correo = String(data?.correo || '').trim().toLowerCase() || null;
  const telefono = String(data?.telefono || '').replace(/[\s().-]/g, '') || null;
  if (correo && !correoValido(correo)) return { error: ['bad_email', 'Ese correo no parece válido.'] };
  if (telefono && !/^\+?\d{9,15}$/.test(telefono)) return { error: ['bad_phone', 'Ese teléfono no parece válido.'] };
  if ((correo || telefono) && data?.consiento !== true) {
    return { error: ['no_consent', 'Para guardar tu contacto marca la casilla; si no, déjalo vacío.'] };
  }
  return { datos: { correo, telefono } };
}

export async function crearInvitado({ nombre, nivel, correo, telefono }) {
  const token = aleatorio() + aleatorio();
  const { rows } = await sql`
    INSERT INTO amistoso_invitados (nombre, nivel, correo, telefono, consentido_at, token_hash, misma_persona_de)
    SELECT ${nombre}, ${nivel}, ${correo}, ${telefono},
      CASE WHEN ${correo}::text IS NULL AND ${telefono}::text IS NULL THEN NULL ELSE now() END,
      ${sha256(token)},
      (SELECT min(COALESCE(misma_persona_de, id)) FROM amistoso_invitados
        WHERE (${correo}::text IS NOT NULL AND correo = ${correo})
           OR (${telefono}::text IS NOT NULL AND telefono = ${telefono}))
    RETURNING id, nombre, nivel`;
  return { invitado: rows[0], token };
}

// Solo si no dio contacto: el suyo no lo cambia ni lo borra, eso lo hace un
// administrador.
export async function anadirContacto(invitadoId, { correo, telefono }) {
  const { rows } = await sql`
    UPDATE amistoso_invitados
    SET correo = ${correo}, telefono = ${telefono}, consentido_at = now(),
      misma_persona_de = COALESCE(misma_persona_de, (SELECT min(COALESCE(o.misma_persona_de, o.id)) FROM amistoso_invitados o
        WHERE o.id <> ${invitadoId}
          AND ((${correo}::text IS NOT NULL AND o.correo = ${correo})
            OR (${telefono}::text IS NOT NULL AND o.telefono = ${telefono}))))
    WHERE id = ${invitadoId} AND correo IS NULL AND telefono IS NULL
    RETURNING id`;
  return rows.length > 0;
}

// La plaza libre mas baja de un amistoso vivo. Un invitado no tiene lado de
// pista guardado. 'full', 'already_in', 'too_late' o el puesto.
export async function apuntarInvitado(partidoId, invitadoId) {
  for (let intento = 0; intento < 2; intento += 1) {
    try {
      const { rows } = await sql`
        INSERT INTO amistoso_plazas (partido_id, puesto, invitado_id)
        SELECT p.id, h.n, ${invitadoId}
        FROM amistosos p, generate_series(1, 4) AS h(n)
        WHERE p.id = ${partidoId} AND p.cancelado_at IS NULL AND p.cerrado_at IS NULL AND p.empieza_at > now()
          AND NOT EXISTS (SELECT 1 FROM amistoso_plazas q WHERE q.partido_id = p.id AND q.puesto = h.n)
        ORDER BY h.n LIMIT 1
        RETURNING puesto`;
      if (rows.length) return rows[0].puesto;
      return await estadoSinPlaza(partidoId, invitadoId);
    } catch (err) {
      if (err?.code !== '23505') throw err;
      if (String(err.constraint || '').includes('invitado')) return 'already_in';
    }
  }
  return 'full';
}

async function estadoSinPlaza(partidoId, invitadoId) {
  const { rows } = await sql`
    SELECT p.cancelado_at IS NULL AND p.cerrado_at IS NULL AND p.empieza_at > now() AS vivo,
      EXISTS (SELECT 1 FROM amistoso_plazas q WHERE q.partido_id = p.id AND q.invitado_id = ${invitadoId}) AS dentro
    FROM amistosos p WHERE p.id = ${partidoId}`;
  if (!rows.length || !rows[0].vivo) return 'too_late';
  return rows[0].dentro ? 'already_in' : 'full';
}

// El recien creado que no consiguio plaza. No tumba la respuesta.
export async function olvidarInvitado(invitadoId) {
  await sql`
    DELETE FROM amistoso_invitados i
    WHERE i.id = ${invitadoId} AND NOT EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.invitado_id = i.id)`
    .catch((err) => console.error('invitados: olvidar', err));
}

// Quitar a un invitado de un amistoso que no ha empezado. Devuelve su nombre.
export async function quitarInvitado(partidoId, invitadoId) {
  const { rows } = await sql`
    DELETE FROM amistoso_plazas pl USING amistoso_invitados i, amistosos p
    WHERE pl.partido_id = ${partidoId} AND pl.invitado_id = ${invitadoId} AND pl.player_id IS NULL
      AND i.id = pl.invitado_id AND p.id = pl.partido_id AND p.empieza_at > now() AND p.cancelado_at IS NULL
    RETURNING i.nombre`;
  return rows.length ? rows[0].nombre : null;
}
