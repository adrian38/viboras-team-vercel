// Quien puede entrar en la app de reservas, la aplicacion hermana que lee
// esta misma base (ai_context/app_hermana_de_reservas.md). Se guarda en
// `users.booking_role`: NULL no entra, 'member' ve solo lo suyo y 'admin' lo
// ve todo.
//
// Desde aqui solo se da y se quita 'member'. El 'admin' de alli ve las cuentas
// y las reservas de todos, y varios administradores de aqui alli son uno mas:
// si se pudiera poner en esta pantalla, cualquiera de ellos se lo daria a si
// mismo. Ese se sigue cambiando con SQL.
//
// Quien lo tiene sale en `exportPlayers` (api/read.js), que ya trae todas las
// cuentas con su estado.
import { sql } from './_sql.js';
import { readBody, toInt } from './_db.js';

const ID_MAXIMO = 2147483647;

// Las condiciones van en el propio UPDATE: si otro administrador se adelanta,
// o la cuenta deja de estar activa entre medias, no se escribe nada.
const dar = (id) => sql`
  UPDATE users u SET booking_role = 'member'
  WHERE u.id = ${id} AND u.status = 'active' AND u.booking_role IS NULL
    AND NOT EXISTS (SELECT 1 FROM players p WHERE p.id = u.player_id AND p.active = false)
  RETURNING u.id`;

const quitar = (id) => sql`
  UPDATE users SET booking_role = NULL WHERE id = ${id} AND booking_role = 'member' RETURNING id`;

// Por que no se escribio: [codigo, error, frase].
async function motivo(id, acceso) {
  const { rows } = await sql`SELECT booking_role FROM users WHERE id = ${id}`;
  if (!rows.length) return [404, 'not_found', 'Esa cuenta ya no existe.'];
  if (rows[0].booking_role === 'admin') {
    return [403, 'booking_admin', 'Es administrador de la app de reservas: su acceso no se cambia desde aquí.'];
  }
  if (!acceso) return [409, 'no_access', 'Esa cuenta ya no tenía acceso.'];
  if (rows[0].booking_role) return [409, 'has_access', 'Esa cuenta ya tenía acceso.'];
  return [409, 'not_active', 'Sólo se puede dar acceso a una cuenta activa de alguien que no esté de baja.'];
}

export async function cambiarAccesoReservas(req, res, user) {
  const rechazar = (estado, error, message) => res.status(estado).json({ ok: false, error, message });
  if (user.role !== 'admin') {
    return rechazar(403, 'forbidden', 'Sólo los administradores dan acceso a la app de reservas.');
  }
  try {
    const data = await readBody(req);
    const id = toInt(data?.userId);
    if (!(id > 0 && id <= ID_MAXIMO) || typeof data.acceso !== 'boolean') {
      return rechazar(400, 'bad_data', 'Elige una cuenta.');
    }
    const { rowCount } = await (data.acceso ? dar(id) : quitar(id));
    if (!rowCount) return rechazar(...await motivo(id, data.acceso));
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('write:accesoReservas error', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
}
