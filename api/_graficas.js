// Graficas de /statistics: los administradores suben imagenes (las graficas
// de la temporada que hasta ahora se mandaban por WhatsApp) y todo el grupo
// las ve en la pestana «Graficas», con el visor de zoom del tablon.
// Detalle: ai_context/graficas_de_estadisticas.md
//
// Viven en api/tablon.js como acciones propias y no en un endpoint nuevo: el
// proyecto esta en las 12 funciones del plan Hobby ([[recordatorios_y_cron]]).
import { sql } from '@vercel/postgres';
import { ensureAuthSchema } from './_auth.js';
import { imagenValida } from './_tablon.js';

let listo = null;

// Fuera de ensureSchema(), que esta en el techo de tamano, igual que `tablon`
// ([[tamano_del_codigo_y_trinquete]]). La imagen va como data URL en la fila
// por lo mismo que la del tablon: no hay almacenamiento de ficheros.
async function crearTablas() {
  await ensureAuthSchema();
  await sql`
    CREATE TABLE IF NOT EXISTS graficas (
      id SERIAL PRIMARY KEY,
      imagen TEXT NOT NULL,
      autor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
}

export function ensureGraficasSchema() {
  if (!listo) listo = crearTablas().catch((err) => { listo = null; throw err; });
  return listo;
}

// La lista no lleva las imagenes: cinco graficas son cerca de un mega de
// base64. La pagina pide cada una por su id cuando se acerca a la pantalla.
// Orden: la ultima subida primero; la pagina sube un lote al reves para que
// se lea en el orden en que se eligio.
export async function listaDeGraficas() {
  await ensureGraficasSchema();
  const { rows } = await sql`
    SELECT g.id, g.created_at, COALESCE(p.name, u.email) AS autor
    FROM graficas g
    LEFT JOIN users u ON u.id = g.autor_id
    LEFT JOIN players p ON p.id = u.player_id
    ORDER BY g.id DESC
    LIMIT 100`;
  return rows.map((r) => ({ id: r.id, cuando: r.created_at, autor: r.autor || null }));
}

export async function imagenDeGrafica(id) {
  await ensureGraficasSchema();
  const { rows } = await sql`SELECT imagen FROM graficas WHERE id = ${id}`;
  return rows.length ? rows[0].imagen : null;
}

// Devuelve el id nuevo, o null si la imagen no vale (formato o tamano: el
// mismo tope que las fotos del tablon, IMAGEN_MAXIMA en _tablon.js).
// No avisa al grupo: un lote de cinco graficas serian cinco push.
export async function subirGrafica(user, imagen) {
  const valida = imagenValida(imagen);
  if (!valida) return null;
  await ensureGraficasSchema();
  const { rows } = await sql`
    INSERT INTO graficas (imagen, autor_id) VALUES (${valida}, ${user.id})
    RETURNING id`;
  return rows[0].id;
}

export async function borrarGrafica(id) {
  await ensureGraficasSchema();
  const { rowCount } = await sql`DELETE FROM graficas WHERE id = ${id}`;
  return rowCount > 0;
}
