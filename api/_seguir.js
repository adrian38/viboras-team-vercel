// Seguir a otro jugador: quien le sigue recibe un aviso cuando abre un partido
// o entra en uno, pero solo si puede apuntarse. Que haya plaza no basta: tiene
// que dar el nivel y no tener otro partido a esa hora, las mismas reglas que
// `apuntarme`. Pedido por Adrian, 2026-12-29.
//
// Al seguido se le dice quien ha empezado a seguirle. Cuantos te siguen lo ve
// todo el grupo; quienes son, solo tu en /cuenta.
//
// Los avisos salen de api/_partidos-avisos.js, por donde pasan los partidos de
// ranking y los amistosos. Detalle: ai_context/seguir_jugadores.md
import { sql } from './_sql.js';
import { ensureSchema, toInt } from './_db.js';
import { crearAviso, avisadosDe, ensureAvisosSchema } from './_avisos.js';
import { puedeEntrar } from './_avisos-prioridad.js';
import { conFotos } from './_foto.js';

let listo = null;

async function crearTabla() {
  await ensureSchema();
  await sql`
    CREATE TABLE IF NOT EXISTS seguidores (
      seguidor_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      seguido_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (seguidor_id, seguido_id),
      CHECK (seguidor_id <> seguido_id)
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS seguidores_seguido_idx ON seguidores(seguido_id)`;
}

export function ensureSeguirSchema() {
  if (!listo) listo = crearTabla().catch((err) => { listo = null; throw err; });
  return listo;
}

// Lo que se ensena de cada jugador a quien mira: cuantos le siguen y si le
// sigo yo. `loSigo` es null cuando no cabe seguirle: soy yo, o mi cuenta no
// tiene jugador. Los de baja no cuentan, igual que no salen en /comunidad.
export async function seguimiento(yo) {
  await ensureSeguirSchema();
  const { rows } = await sql`
    SELECT s.seguido_id AS id, count(*) FILTER (WHERE p.active)::int AS seguidores,
      bool_or(s.seguidor_id = ${yo || null}::int) AS lo_sigo
    FROM seguidores s JOIN players p ON p.id = s.seguidor_id
    GROUP BY s.seguido_id`;
  const filas = new Map(rows.map((r) => [r.id, r]));
  return (id) => ({
    seguidores: filas.get(id)?.seguidores || 0,
    loSigo: yo && id !== yo ? Boolean(filas.get(id)?.lo_sigo) : null
  });
}

// Quienes me siguen, con nombre. Solo para uno mismo.
export async function misSeguidores(playerId) {
  await ensureSeguirSchema();
  const { rows } = await sql`
    SELECT p.id, p.name AS nombre
    FROM seguidores s JOIN players p ON p.id = s.seguidor_id
    WHERE s.seguido_id = ${playerId} AND p.active = TRUE
    ORDER BY LOWER(p.name), p.name`;
  return conFotos(rows);
}

function rechazo(res, estado, codigo, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
}

// «Oti ha empezado a seguirte», una vez por persona: dejar de seguir y volver
// no lo repite. Lleva a su perfil, donde se le puede seguir tambien.
// Nunca lanza: ya le sigue.
async function avisarAlSeguido(user, seguidoId) {
  const contexto = { evento: 'seguidor', seguidorId: user.player_id };
  try {
    if ((await avisadosDe(contexto)).includes(seguidoId)) return;
    await crearAviso([seguidoId], `${user.player_name || 'Alguien'} ha empezado a seguirte.`,
      `/jugador?id=${user.player_id}`, { contexto });
  } catch (err) {
    console.error('avisos: seguidor nuevo', err);
  }
}

// Ya no le sigue: el aviso se quita de la campana, porque ahi seria mentira.
// Se da por visto y no se borra, para no repetirlo si vuelve a seguirle.
async function retirarAvisoDeSeguidor(seguidorId, seguidoId) {
  await ensureAvisosSchema();
  await sql`UPDATE avisos SET visto_at = now()
    WHERE player_id = ${seguidoId} AND visto_at IS NULL
      AND contexto @> jsonb_build_object('evento', 'seguidor', 'seguidorId', ${seguidorId}::int)`;
}

// POST action=seguir { id, seguir: true | false }. Dice como tiene que quedar
// y no «cambialo»: repetir la peticion no le da la vuelta.
export async function guardarSeguir(res, user, body) {
  const id = toInt(body?.id);
  if (!(id > 0 && id <= 2147483647) || typeof body?.seguir !== 'boolean') {
    return rechazo(res, 400, 'bad_request', 'Elige a quién quieres seguir.');
  }
  if (!user.player_id) return rechazo(res, 409, 'no_player', 'Tu cuenta todavía no tiene jugador asignado.');
  if (id === user.player_id) return rechazo(res, 400, 'self', 'No puedes seguirte a ti mismo.');
  await ensureSeguirSchema();
  if (body.seguir) {
    const { rows } = await sql`SELECT 1 FROM players WHERE id = ${id} AND active = TRUE`;
    if (!rows.length) return rechazo(res, 404, 'not_found', 'Ese jugador no está en el grupo.');
    const { rowCount } = await sql`INSERT INTO seguidores (seguidor_id, seguido_id) VALUES (${user.player_id}, ${id}) ON CONFLICT DO NOTHING`;
    if (rowCount) await avisarAlSeguido(user, id);
  } else {
    await sql`DELETE FROM seguidores WHERE seguidor_id = ${user.player_id} AND seguido_id = ${id}`;
    await retirarAvisoDeSeguidor(user.player_id, id);
  }
  const estado = await seguimiento(user.player_id);
  return res.status(200).json({ ok: true, ...estado(id) });
}

// Los seguidores a los que aun no se les ha contado que esos jugadores estan
// en este partido, y a cuales de ellos siguen. Borrarse y volver a entrar no
// manda otro aviso.
async function porContar(partidoId, seguidos, fuera) {
  await ensureSeguirSchema();
  await ensureAvisosSchema();
  const { rows } = await sql`
    SELECT s.seguidor_id AS id, array_agg(s.seguido_id) AS sigue
    FROM seguidores s JOIN players p ON p.id = s.seguidor_id
    WHERE s.seguido_id = ANY(${seguidos}::int[]) AND p.active = TRUE
      AND s.seguidor_id <> ALL(${fuera}::int[])
      AND EXISTS (SELECT 1 FROM users u WHERE u.player_id = p.id AND u.status = 'active')
      AND NOT EXISTS (
        SELECT 1 FROM avisos a WHERE a.player_id = s.seguidor_id
          AND a.contexto @> jsonb_build_object('evento', 'seguido', 'partidoId', ${partidoId}::int,
            'seguidos', jsonb_build_array(s.seguido_id)))
    GROUP BY s.seguidor_id`;
  return rows;
}

// Avisa a quien sigue a alguno de `quienes` ({ id, nombre }) y puede entrar.
// `fuera` son los que ya juegan y quien lo ha hecho. `frase` compone el texto
// con los nombres que sigue cada uno. Quien llama ya sabe que queda plaza.
//
// El texto no dice cuantas quedan: el aviso se retira de la bandeja en cuanto
// se llena (`estadoDe`), pero un «quedan 3» se quedaria viejo con el primero.
//
// Nunca lanza: la plaza ya esta guardada.
export async function avisarSeguidores(partido, quienes, fuera, frase) {
  try {
    const candidatos = await porContar(partido.id, quienes.map((q) => q.id), fuera.filter(Boolean));
    const entran = await Promise.all(candidatos.map((c) => puedeEntrar(partido, partido.id, c.id)));
    // Uno por grupo de seguidos y no uno por persona: comparten texto y envio.
    const envios = new Map();
    candidatos.filter((_, i) => entran[i]).forEach((c) => {
      const suyos = quienes.filter((q) => c.sigue.includes(q.id));
      const clave = suyos.map((q) => q.id).join();
      if (!envios.has(clave)) envios.set(clave, { suyos, destinos: [] });
      envios.get(clave).destinos.push(c.id);
    });
    for (const { suyos, destinos } of envios.values()) {
      const contexto = { evento: 'seguido', partidoId: partido.id, seguidos: suyos.map((q) => q.id) };
      await crearAviso(destinos, `${frase(suyos.map((q) => q.nombre))} Hay plaza y puedes apuntarte.`,
        `/partido?id=${partido.id}`, { contexto, venceEn: +new Date(partido.empieza_at) });
    }
  } catch (err) {
    console.error('avisos: seguidores', err);
  }
}
