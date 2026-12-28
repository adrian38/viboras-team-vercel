// Lo que pinta la campanita (auth-client.js). Una lista generica para que
// quepan otros avisos: los del propio jugador (_avisos.js: partidos por
// valorar, resultados editados) y, para administradores, las altas
// pendientes y el buzon. Vivia en `notifications` de api/auth.js, que llego al
// techo de 600 lineas. Detalle: ai_context/valoraciones_y_avisos.md
import { sql } from './_sql.js';
import { ensureAuthSchema } from './_auth.js';
import { avisosDeJugador } from './_avisos.js';
import { avisosDelBuzon } from './_buzon.js';
import { partidosDeMiSemana } from './_partidos-lista.js';
import { amistososDeMiSemana } from './_amistosos-lista.js';

let listo = null;
const MAXIMA_VIGENCIA_MS = 7 * 24 * 60 * 60 * 1000;

// Limpiar guarda las claves de los avisos informativos al pulsar. Lo que
// llegue después vuelve a salir. Las acciones vigentes conservan su clave.
async function crearTabla() {
  await ensureAuthSchema();
  await sql`
    CREATE TABLE IF NOT EXISTS campana_descartes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      clave TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, clave)
    )
  `;
}

function ensureCampanaSchema() {
  if (!listo) listo = crearTabla().catch((err) => { listo = null; throw err; });
  return listo;
}

async function altasPendientes() {
  const { rows } = await sql`
    SELECT u.id, COALESCE(p.name, u.requested_player_name, u.email) AS quien, u.created_at
    FROM users u LEFT JOIN players p ON p.id = u.player_id
    WHERE u.status = 'pending'
    ORDER BY u.created_at DESC
    LIMIT 20
  `;
  return rows.map((r) => ({ tipo: 'alta', seccion: 'pendientes', clave: `alta:${r.id}`, texto: `${r.quien} pide entrar`, cuando: r.created_at, enlace: '/cuenta' }));
}

async function todos(user) {
  const items = await avisosDeJugador(user.player_id);
  if (user.role !== 'admin') return items;
  items.push(...await altasPendientes());
  const buzon = await avisosDelBuzon(user.id).catch((err) => { console.error('auth: buzon', err); return []; });
  items.push(...buzon.map((it) => ({ ...it, seccion: 'pendientes' })));
  return items;
}

async function avisosSinDescartar(user) {
  await ensureCampanaSchema();
  const { rows } = await sql`SELECT clave FROM campana_descartes WHERE user_id = ${user.id}`;
  const descartados = new Set(rows.map((r) => r.clave));
  const items = await todos(user);
  const ahora = Date.now();
  return items.map(conCaducidad).filter((it) => it.caducaEn > ahora &&
    (!descartados.has(it.clave) || (it.tipo === 'aviso' && it.seccion !== 'otros')));
}

function conCaducidad(it) {
  const maximo = +new Date(it.cuando) + MAXIMA_VIGENCIA_MS;
  return { ...it, caducaEn: Math.min(maximo, it.caducaEn ?? maximo) };
}

const ORDEN_SECCION = { ahora: 0, pendientes: 1, otros: 2 };

function ordenar(a, b) {
  return ORDEN_SECCION[a.seccion] - ORDEN_SECCION[b.seccion]
    || (a.orden ?? 1) - (b.orden ?? 1)
    || (a.seccion === 'ahora' ? a.actualizarEn - b.actualizarEn : 0)
    || +new Date(b.cuando ?? 0) - +new Date(a.cuando ?? 0);
}

function visibles(items) {
  const grupos = new Set();
  let otros = 0;
  return items.sort(ordenar).filter((it) => {
    if (it.grupo && grupos.has(it.grupo)) return false;
    if (it.grupo) grupos.add(it.grupo);
    return it.seccion !== 'otros' || ++otros <= 20;
  });
}

export async function avisosDeCampana(user) {
  return visibles(await avisosSinDescartar(user));
}

// Lo que la barra de abajo necesita para pintarse, en una sola peticion.
//
// El numero de la pestana «Partidos» viaja con los avisos y no en una
// llamada propia porque `auth-client.js` ya pide esta en las 26 paginas, y
// con Neon en Frankfurt y arranques en frio una segunda pregunta por pagina
// se nota. Y cae a 0 si falla, como el buzon: un fallo contando partidos no
// puede dejar sin campanita.
export async function resumenDeCampana(user) {
  const items = await avisosSinDescartar(user);
  const vencimientos = items.flatMap((it) => [it.actualizarEn, it.caducaEn]).filter(Number.isFinite);
  const partidosSemana = user.player_id
    ? await partidosDeMiSemana(user.player_id).catch((err) => { console.error('campana: partidos', err); return 0; })
      + await amistososDeMiSemana(user.player_id).catch((err) => { console.error('campana: amistosos', err); return 0; })
    : 0;
  return { items: visibles(items), partidosSemana, actualizarEn: vencimientos.length ? Math.min(...vencimientos) : null };
}

// Los descartes anteriores tienen su propia caducidad, incluidos los que
// existían para tareas.
export async function limpiarCampana(user) {
  const claves = (await avisosSinDescartar(user)).filter((it) => it.seccion === 'otros').map((it) => it.clave);
  await sql`
    INSERT INTO campana_descartes (user_id, clave)
    SELECT ${user.id}, unnest(${claves}::text[])
    ON CONFLICT DO NOTHING`;
  await sql`DELETE FROM campana_descartes WHERE user_id = ${user.id} AND created_at < now() - interval '60 days'`;
}
