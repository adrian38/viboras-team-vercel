// Administracion de los invitados de amistoso. Solo administradores: es lo
// unico que ve su contacto.
//
// - Borrar contacto: correo, telefono y consentimiento.
// - Borrar invitado: sale de los amistosos que no han empezado; en los demas
//   queda como «Invitado», sin nombre ni contacto. Su enlace deja de
//   reconocerle. Los que juegan y quien esperaba plaza reciben los mismos
//   avisos que al quitarlo del partido.
// - Asociar a un socio: sus plazas ganan el `player_id` (conservan el
//   `invitado_id`), su cookie deja de valer, se borra su contacto de invitado
//   y el socio recibe un aviso. Se rechaza si en algun amistoso estan los dos
//   o si a la hora de uno que no ha empezado el socio ya juega otro partido.
//   Si esperaba plaza en alguno, sale de la espera: ya la tiene.
// - Deshacer la asociacion: las plazas que gano el socio vuelven a ser del
//   invitado, que vuelve a la lista sin contacto ni enlace (se borraron al
//   asociar), y el socio recibe un aviso. Se rechaza si alguno de esos
//   amistosos ya paso a ranking: alli juega el socio, no el invitado.
// - Juntar dos invitados que son la misma persona: las plazas del segundo
//   pasan al primero, que se queda con el contacto y con la cuenta pedida
//   desde su movil si no los tenia, y el segundo se borra.
//
// Detalle: ai_context/amistosos.md
import { readBody, toInt } from './_db.js';
import { sql } from './_sql.js';
import { usuarioDeLaPeticion } from './_auth.js';
import { crearAviso } from './_avisos.js';
import { cuandoDice, partidoDice } from './_partidos-avisos.js';
import { avisarInvitadoFuera } from './_invitados-avisos.js';
import { partidoQueSePisa } from './_amistosos.js';

function error(res, codigo, estado, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
}

async function exigirAdministrador(req, res) {
  const user = await usuarioDeLaPeticion(req);
  if (user?.role === 'admin') return user;
  error(res, user ? 'forbidden' : 'unauthorized', user ? 403 : 401, 'Solo para administradores.');
  return null;
}

// `grupo` junta a los que se unieron por el mismo contacto; `propuestas`,
// los socios con ese correo o ese telefono en su cuenta, o cuya cuenta se
// pidio desde el movil del invitado (`alta_user_id`), con el motivo en `por`.
// Uno subido a mano solo tiene su dia: la hora y el sitio no se apuntaron.
function subidoAMano(a) {
  const dia = new Date(a.empieza_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short' });
  return `${dia}, subido a mano`;
}

async function listar(req, res) {
  if (!await exigirAdministrador(req, res)) return;
  const { rows } = await sql`
    SELECT i.id, i.nombre, i.nivel, i.correo, i.telefono, i.consentido_at, i.created_at, i.usado_at,
      i.player_id, s.name AS socio, i.asociado_at, COALESCE(i.misma_persona_de, i.id) AS grupo,
      COALESCE((SELECT json_agg(json_build_object('id', p.id, 'empieza_at', p.empieza_at, 'duracion_min', p.duracion_min,
          'sede', p.sede, 'sede_libre', p.sede_libre, 'cancelado', p.cancelado_at IS NOT NULL, 'a_mano', p.a_mano) ORDER BY p.empieza_at DESC)
        FROM amistoso_plazas pl JOIN amistosos p ON p.id = pl.partido_id WHERE pl.invitado_id = i.id), '[]'::json) AS amistosos,
      COALESCE((SELECT json_agg(json_build_object('id', x.id, 'nombre', x.name, 'por', x.por) ORDER BY x.name)
        FROM (
          SELECT j.id, j.name, CASE
            WHEN u.id = i.alta_user_id THEN 'alta'
            WHEN i.correo IS NOT NULL AND lower(u.email) = i.correo THEN 'correo'
            ELSE 'telefono' END AS por
          FROM players j JOIN users u ON u.player_id = j.id AND u.status = 'active'
          WHERE i.player_id IS NULL AND (u.id = i.alta_user_id
            OR (i.correo IS NOT NULL AND lower(u.email) = i.correo)
            OR (i.telefono IS NOT NULL AND regexp_replace(COALESCE(u.signup_form->>'phone', ''), '[\\s().-]', '', 'g') = i.telefono))
        ) x
      ), '[]'::json) AS propuestas
    FROM amistoso_invitados i LEFT JOIN players s ON s.id = i.player_id
    WHERE i.borrado_at IS NULL
    ORDER BY lower(i.nombre), i.id`;
  const invitados = rows.map((i) => ({
    ...i, amistosos: i.amistosos.map((a) => ({ id: a.id, cancelado: a.cancelado, dice: a.a_mano ? subidoAMano(a) : partidoDice(a) }))
  }));
  res.status(200).json({ ok: true, invitados });
}

async function borrarContacto(req, res) {
  if (!await exigirAdministrador(req, res)) return;
  const data = await readBody(req);
  const { rowCount } = await sql`
    UPDATE amistoso_invitados SET correo = NULL, telefono = NULL, consentido_at = NULL
    WHERE id = ${toInt(data?.invitadoId)} AND borrado_at IS NULL`;
  if (!rowCount) return error(res, 'not_found', 404, 'Ese invitado ya no existe.');
  res.status(200).json({ ok: true });
}

// Su nombre y los partidos vivos de los que sale, con cuantas plazas tenian
// ocupadas antes. Null si ya no existe.
async function borrarInvitado(id) {
  const { rows } = await sql`
    WITH persona AS (
      SELECT id, nombre FROM amistoso_invitados WHERE id = ${id} AND borrado_at IS NULL FOR UPDATE
    ), fuera AS (
      DELETE FROM amistoso_plazas pl USING amistosos p, persona i
      WHERE pl.invitado_id = i.id AND pl.player_id IS NULL AND p.id = pl.partido_id AND p.empieza_at > now()
      RETURNING p.id, p.empieza_at, p.duracion_min, p.sede, p.sede_libre, p.cancelado_at,
        (SELECT count(*)::int FROM amistoso_plazas q WHERE q.partido_id = p.id) AS ocupadas
    ), borrado AS (
      UPDATE amistoso_invitados v SET nombre = 'Invitado', correo = NULL, telefono = NULL, consentido_at = NULL,
        token_hash = NULL, borrado_at = now()
      FROM persona i WHERE v.id = i.id
    )
    SELECT i.nombre, COALESCE((SELECT json_agg(f) FROM fuera f WHERE f.cancelado_at IS NULL), '[]'::json) AS partidos
    FROM persona i`;
  return rows[0] || null;
}

async function borrar(req, res) {
  const user = await exigirAdministrador(req, res);
  if (!user) return;
  const data = await readBody(req);
  const borrado = await borrarInvitado(toInt(data?.invitadoId));
  if (!borrado) return error(res, 'not_found', 404, 'Ese invitado ya no existe.');
  for (const p of borrado.partidos) await avisarInvitadoFuera(p, borrado.nombre, user, p.ocupadas);
  res.status(200).json({ ok: true });
}

// Un amistoso en el que estan los dos: invitado y socio, o dos invitados.
async function chocanEn(invitadoId, condicion) {
  const { rows } = await sql`
    SELECT p.empieza_at, p.duracion_min, p.sede, p.sede_libre
    FROM amistoso_plazas a JOIN amistoso_plazas b ON b.partido_id = a.partido_id AND b.puesto <> a.puesto
    JOIN amistosos p ON p.id = a.partido_id
    WHERE a.invitado_id = ${invitadoId}
      AND ((${condicion.playerId}::int IS NOT NULL AND b.player_id = ${condicion.playerId})
        OR (${condicion.invitadoId}::int IS NOT NULL AND b.invitado_id = ${condicion.invitadoId}))
    ORDER BY p.empieza_at LIMIT 1`;
  return rows[0] || null;
}

// Un amistoso del invitado, sin empezar, a cuya hora el socio ya juega otro
// partido, amistoso o de ranking: la misma regla que al apuntarse.
async function sePisaCon(invitadoId, playerId) {
  const { rows } = await sql`
    SELECT p.id, p.empieza_at, p.duracion_min
    FROM amistoso_plazas pl JOIN amistosos p ON p.id = pl.partido_id
    WHERE pl.invitado_id = ${invitadoId} AND pl.player_id IS NULL
      AND p.cancelado_at IS NULL AND p.cerrado_at IS NULL AND p.empieza_at > now()
    ORDER BY p.empieza_at`;
  for (const p of rows) if (await partidoQueSePisa(playerId, p.empieza_at, p.duracion_min, p.id)) return p;
  return null;
}

async function asociar(req, res) {
  if (!await exigirAdministrador(req, res)) return;
  const data = await readBody(req);
  const invitadoId = toInt(data?.invitadoId);
  const playerId = toInt(data?.playerId);
  const choque = await chocanEn(invitadoId, { playerId, invitadoId: null });
  if (choque) return error(res, 'both_in', 409, `En el partido del ${cuandoDice(choque)} están los dos: quita a uno antes.`);
  const pisado = await sePisaCon(invitadoId, playerId);
  if (pisado) return error(res, 'overlap', 409, `A la hora del partido del ${cuandoDice(pisado)} ese socio ya juega otro: tiene que salir de uno antes.`);
  const { rows } = await sql`
    WITH invitado AS (
      UPDATE amistoso_invitados SET player_id = ${playerId}, asociado_at = now(),
        token_hash = NULL, correo = NULL, telefono = NULL, consentido_at = NULL
      WHERE id = ${invitadoId} AND player_id IS NULL AND borrado_at IS NULL
        AND EXISTS (SELECT 1 FROM players j WHERE j.id = ${playerId})
      RETURNING id, nombre
    ), plazas AS (
      UPDATE amistoso_plazas pl SET player_id = ${playerId}
      FROM invitado i WHERE pl.invitado_id = i.id AND pl.player_id IS NULL
      RETURNING pl.partido_id
    ), espera AS (
      DELETE FROM amistoso_espera e USING plazas p WHERE e.partido_id = p.partido_id AND e.player_id = ${playerId}
    )
    SELECT (SELECT nombre FROM invitado) AS nombre, (SELECT count(*)::int FROM plazas) AS partidos`;
  if (!rows[0]?.nombre) return error(res, 'not_found', 404, 'Ese invitado o ese socio ya no existen.');
  const { nombre, partidos } = rows[0];
  if (partidos) {
    const cuantos = partidos === 1 ? 'un amistoso' : `${partidos} amistosos`;
    await crearAviso([playerId], `Un administrador ha unido a tu ficha ${cuantos} que jugaste como invitado (${nombre}).`, '/partidos')
      .catch((err) => console.error('Aviso de asociar invitado', err));
  }
  res.status(200).json({ ok: true, partidos });
}

// Un amistoso de ese invitado que ya se mudo a ranking (fase 2).
async function mudadoCon(invitadoId) {
  const { rows } = await sql`
    SELECT p.empieza_at, p.duracion_min, p.sede, p.sede_libre
    FROM amistoso_plazas pl JOIN amistosos p ON p.id = pl.partido_id
    JOIN amistoso_mudanzas m ON m.origen_id = p.id
    WHERE pl.invitado_id = ${invitadoId} AND pl.player_id IS NOT NULL
    ORDER BY p.empieza_at LIMIT 1`;
  return rows[0] || null;
}

async function separar(req, res) {
  if (!await exigirAdministrador(req, res)) return;
  const data = await readBody(req);
  const invitadoId = toInt(data?.invitadoId);
  const mudado = await mudadoCon(invitadoId);
  if (mudado) return error(res, 'moved', 409, `El partido del ${cuandoDice(mudado)} ya es de ranking y allí juega como socio: no se puede deshacer.`);
  const { rows } = await sql`
    WITH antes AS (
      SELECT id, nombre, player_id FROM amistoso_invitados
      WHERE id = ${invitadoId} AND player_id IS NOT NULL AND borrado_at IS NULL FOR UPDATE
    ), plazas AS (
      UPDATE amistoso_plazas pl SET player_id = NULL
      FROM antes a WHERE pl.invitado_id = a.id AND pl.player_id = a.player_id
      RETURNING pl.partido_id
    ), invitado AS (
      UPDATE amistoso_invitados i SET player_id = NULL, asociado_at = NULL
      FROM antes a WHERE i.id = a.id RETURNING i.id
    )
    SELECT a.nombre, a.player_id, (SELECT count(*)::int FROM plazas) AS partidos
    FROM antes a WHERE EXISTS (SELECT 1 FROM invitado)`;
  if (!rows.length) return error(res, 'not_found', 404, 'Ese invitado ya no existe o no está asociado.');
  const { nombre, player_id: playerId, partidos } = rows[0];
  if (partidos) {
    const cuantos = partidos === 1 ? 'un amistoso' : `${partidos} amistosos`;
    await crearAviso([playerId], `Un administrador ha deshecho la unión con el invitado ${nombre}: ${cuantos} ya no salen en tu ficha.`, '/partidos')
      .catch((err) => console.error('Aviso de separar invitado', err));
  }
  res.status(200).json({ ok: true, partidos });
}

async function juntar(req, res) {
  if (!await exigirAdministrador(req, res)) return;
  const data = await readBody(req);
  const quedaId = toInt(data?.conId);
  const seVaId = toInt(data?.invitadoId);
  if (!quedaId || quedaId === seVaId) return error(res, 'bad_request', 400, 'Elige con qué invitado juntarlo.');
  const choque = await chocanEn(seVaId, { playerId: null, invitadoId: quedaId });
  if (choque) return error(res, 'both_in', 409, `En el partido del ${cuandoDice(choque)} están los dos: quita a uno antes.`);
  const { rows } = await sql`
    WITH dos AS (
      SELECT q.id AS queda, v.id AS seva, v.correo, v.telefono, v.consentido_at, v.alta_user_id,
        q.correo IS NULL AND q.telefono IS NULL AS sin_contacto
      FROM amistoso_invitados q, amistoso_invitados v
      WHERE q.id = ${quedaId} AND v.id = ${seVaId} AND q.borrado_at IS NULL AND v.borrado_at IS NULL
        AND q.player_id IS NULL AND v.player_id IS NULL
    ), plazas AS (
      UPDATE amistoso_plazas pl SET invitado_id = d.queda FROM dos d WHERE pl.invitado_id = d.seva
    ), contacto AS (
      UPDATE amistoso_invitados q SET alta_user_id = COALESCE(q.alta_user_id, d.alta_user_id),
        correo = CASE WHEN d.sin_contacto THEN d.correo ELSE q.correo END,
        telefono = CASE WHEN d.sin_contacto THEN d.telefono ELSE q.telefono END,
        consentido_at = CASE WHEN d.sin_contacto THEN d.consentido_at ELSE q.consentido_at END
      FROM dos d WHERE q.id = d.queda
    )
    UPDATE amistoso_invitados v SET nombre = 'Invitado', correo = NULL, telefono = NULL, consentido_at = NULL,
      token_hash = NULL, borrado_at = now(), misma_persona_de = d.queda
    FROM dos d WHERE v.id = d.seva RETURNING v.id`;
  if (!rows.length) return error(res, 'not_found', 404, 'Alguno de los dos ya no existe o ya es socio.');
  res.status(200).json({ ok: true });
}

export const ACCIONES_DE_ADMIN = {
  invitados: ['GET', listar],
  'invitado-borrar-contacto': ['POST', borrarContacto],
  'invitado-borrar': ['POST', borrar],
  'invitado-asociar': ['POST', asociar],
  'invitado-separar': ['POST', separar],
  'invitado-juntar': ['POST', juntar]
};
