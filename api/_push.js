// Avisos push al movil (Web Push): lo mismo que la campanita, pero llega con la
// app cerrada. Cada dispositivo que acepta deja aqui su suscripcion, ligada a
// la cuenta y no al jugador, porque los administradores sin ficha tambien
// reciben avisos (las altas pendientes).
//
// Sin VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY no falla: no manda nada y el
// navegador no ofrece activarlos. Detalle: ai_context/avisos_push.md
import { sql } from './_sql.js';
import webpush from 'web-push';
import { randomUUID } from 'node:crypto';
import { ensureAuthSchema } from './_auth.js';

let listo = null;

const TITULOS = {
  cancelacion: 'Partido cancelado', cambio: 'Cambio en tu partido', plaza: 'Hay una plaza libre',
  '48h': 'Próxima reserva de pista', 'reserva:1': 'Abre la reserva de pista', 'reserva:2': 'Abre la segunda franja',
  dia: 'Recordatorio de partido', '2h': 'Tu partido empieza pronto', resultado: 'Falta subir el resultado',
  'marcador-publicado': 'Resultado publicado', 'marcador-cambiado': 'Resultado corregido',
  valorar: 'Valora tu partido', 'valorar-torneo': 'Valora el torneo', completo: 'Partido completo',
  tablon: 'Nuevo anuncio del tablón', alta: 'Solicitud de alta', buzon: 'Nuevo mensaje en el buzón',
  'buzon-respuesta': 'Respuesta del buzón'
};
// `alta` es urgente porque quien se registra espera la aprobacion: con
// prioridad normal el servicio puede guardarlo hasta que el movil despierte.
const URGENTES = new Set(['cancelacion', 'cambio', 'plaza', 'reserva:1', 'reserva:2', '2h', 'alta']);

// Igual que avisos y match_feedback: fuera de ensureSchema, que esta en el
// techo de tamano (ai_context/tamano_del_codigo_y_trinquete.md).
async function crearTabla() {
  await ensureAuthSchema();
  await sql`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS push_delivery_tests (
      id SERIAL PRIMARY KEY,
      batch_id TEXT NOT NULL,
      receipt_token TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      service TEXT NOT NULL,
      send_status INTEGER,
      send_error TEXT,
      received_at TIMESTAMPTZ,
      shown_at TIMESTAMPTZ,
      clicked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_received_at TIMESTAMPTZ`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_shown_at TIMESTAMPTZ`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_clicked_at TIMESTAMPTZ`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_send_status INTEGER`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_send_error TEXT`;
  await sql`ALTER TABLE push_delivery_tests ADD COLUMN IF NOT EXISTS subscription_id INTEGER REFERENCES push_subscriptions(id) ON DELETE SET NULL`;
  await sql`CREATE INDEX IF NOT EXISTS push_delivery_tests_batch ON push_delivery_tests (user_id, batch_id)`;
}

export function ensurePushSchema() {
  if (!listo) listo = crearTabla().catch((err) => { listo = null; throw err; });
  return listo;
}

export function clavePublica() {
  return process.env.VAPID_PUBLIC_KEY || null;
}

// Apple rechaza el envio si el asunto no es un mailto: o una https:// valida.
function asunto() {
  if (process.env.VAPID_SUBJECT) return process.env.VAPID_SUBJECT;
  const admin = String(process.env.ADMIN_EMAILS || '').split(',')[0].trim();
  return admin ? `mailto:${admin}` : 'mailto:admin@viboras.invalid';
}

let configurado = null;
function configurar() {
  if (configurado !== null) return configurado;
  configurado = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  if (configurado) webpush.setVapidDetails(asunto(), process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  return configurado;
}

// El servidor hace un POST a la direccion que manda el navegador. Solo a los
// servicios de push de los navegadores: si no, cualquier miembro podria hacer
// que la funcion llamase a donde quisiera.
const SERVICIOS = ['.googleapis.com', '.push.apple.com', '.mozilla.com', '.notify.windows.com'];

export function endpointValido(texto) {
  let url;
  try { url = new URL(String(texto || '')); } catch { return false; }
  if (url.protocol !== 'https:' || url.href.length > 1000) return false;
  return SERVICIOS.some((s) => url.hostname.endsWith(s));
}

async function guardarResultadoEntrega(subscriptionId, receiptToken, estado, error = null) {
  await sql`
    UPDATE push_delivery_tests
    SET send_status = ${estado}, send_error = ${error}
    WHERE receipt_token = ${receiptToken}`;
  await sql`
    UPDATE push_subscriptions
    SET last_send_status = ${estado}, last_send_error = ${error}, updated_at = now()
    WHERE id = ${subscriptionId}`;
}

async function registrarEntrega(userId, batchId, s) {
  const receiptToken = randomUUID();
  await sql`
    INSERT INTO push_delivery_tests (batch_id, receipt_token, user_id, service, subscription_id)
    VALUES (${batchId}, ${receiptToken}, ${userId}, ${servicioDe(s.endpoint)}, ${s.id})`;
  return receiptToken;
}

async function enviarUno(userId, batchId, s, aviso, opciones) {
  const receiptToken = await registrarEntrega(userId, batchId, s);
  const envio = { TTL: opciones.ttl, timeout: 5000, urgency: aviso.urgente === false ? 'normal' : 'high' };
  if (opciones.topic) envio.topic = opciones.topic;
  const datos = {
    title: aviso.title || 'Víboras Team', body: aviso.body || '',
    url: aviso.url || '/', tag: aviso.tag, receiptToken
  };
  if (Number.isInteger(aviso.unread)) datos.unread = aviso.unread;
  if (typeof aviso.urgente === 'boolean') datos.urgente = aviso.urgente;
  if (aviso.recordatorioPartidoId) datos.recordatorioPartidoId = aviso.recordatorioPartidoId;
  if (aviso.partidoCanceladoId) datos.partidoCanceladoId = aviso.partidoCanceladoId;
  const cuerpo = JSON.stringify(datos);
  try {
    const r = await webpush.sendNotification(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      cuerpo,
      envio
    );
    await guardarResultadoEntrega(s.id, receiptToken, r.statusCode);
    return { servicio: servicioDe(s.endpoint), estado: r.statusCode };
  } catch (err) {
    const estado = err.statusCode || 0;
    // 404 y 410: la app se desinstalo o el permiso se retiro.
    if (err.statusCode === 404 || err.statusCode === 410) {
      await sql`DELETE FROM push_subscriptions WHERE id = ${s.id}`;
    } else {
      console.error('push: envio fallido', err.statusCode || '', err.body || err.message);
    }
    const error = String(err.body || err.message).slice(0, 120);
    await guardarResultadoEntrega(s.id, receiptToken, estado, error);
    return { servicio: servicioDe(s.endpoint), estado, error };
  }
}

function servicioDe(endpoint) {
  try { return new URL(endpoint).hostname; } catch { return '?'; }
}

async function probarUno(userId, batchId, s) {
  return enviarUno(userId, batchId, s, {
    title: 'Víboras Team', body: 'Aviso de prueba: la entrega funciona.',
    url: '/cuenta', tag: 'prueba'
  }, { ttl: 60 });
}

export async function pushDePrueba(userId, endpoint) {
  if (!configurar()) return { ok: false, error: 'sin_claves' };
  await ensurePushSchema();
  await sql`DELETE FROM push_delivery_tests WHERE created_at < now() - interval '7 days'`;
  const { rows } = await sql`
    SELECT id, endpoint, p256dh, auth
    FROM push_subscriptions
    WHERE user_id = ${userId} AND endpoint = ${endpoint}`;
  const testId = randomUUID();
  const dispositivos = await Promise.all(rows.map((s) => probarUno(userId, testId, s)));
  return { ok: true, testId, dispositivos };
}

export async function estadoPrueba(userId, testId) {
  const { rows } = await sql`
    SELECT service AS servicio, send_status AS estado, send_error AS error,
      received_at IS NOT NULL AS recibido,
      shown_at IS NOT NULL AS mostrado,
      clicked_at IS NOT NULL AS pulsado
    FROM push_delivery_tests
    WHERE user_id = ${userId} AND batch_id = ${testId}
    ORDER BY id`;
  return { ok: true, dispositivos: rows };
}

export async function confirmarPrueba(receiptToken, fase) {
  if (!/^[0-9a-f-]{36}$/.test(receiptToken)) return false;
  let resultado;
  if (fase === 'recibido') {
    resultado = await sql`UPDATE push_delivery_tests SET received_at = COALESCE(received_at, now())
      WHERE receipt_token = ${receiptToken} RETURNING id, subscription_id`;
  } else if (fase === 'mostrado') {
    resultado = await sql`UPDATE push_delivery_tests SET shown_at = COALESCE(shown_at, now())
      WHERE receipt_token = ${receiptToken} RETURNING id, subscription_id`;
  } else if (fase === 'pulsado') {
    resultado = await sql`UPDATE push_delivery_tests SET clicked_at = COALESCE(clicked_at, now())
      WHERE receipt_token = ${receiptToken} RETURNING id, subscription_id`;
  } else {
    return false;
  }
  const { rows } = resultado;
  const subscriptionId = rows[0]?.subscription_id;
  if (subscriptionId && fase === 'recibido') await sql`
    UPDATE push_subscriptions SET last_received_at = now() WHERE id = ${subscriptionId}`;
  if (subscriptionId && fase === 'mostrado') await sql`
    UPDATE push_subscriptions SET last_shown_at = now(), verified_at = COALESCE(verified_at, now()) WHERE id = ${subscriptionId}`;
  if (subscriptionId && fase === 'pulsado') await sql`
    UPDATE push_subscriptions SET last_clicked_at = now() WHERE id = ${subscriptionId}`;
  return rows.length > 0;
}

// El numero viaja cifrado dentro del push. Calcularlo aqui evita depender de
// que el service worker conserve una cookie de sesion cuando despierta con la
// app cerrada. La fuente sigue siendo exactamente la misma que la campanita.
async function contarAvisos(rows) {
  const ids = [...new Set(rows.map((s) => s.user_id).filter(Boolean))];
  if (!ids.length) return new Map();
  const { avisosDeCampana } = await import('./_campana.js');
  const { rows: users } = await sql`
    SELECT id, player_id, role FROM users
    WHERE status = 'active' AND id = ANY(${ids}::int[])`;
  const pares = await Promise.all(users.map(async (user) => {
    try {
      return [user.id, (await avisosDeCampana(user)).length];
    } catch (err) {
      console.error('push: no se pudo contar la campana', user.id, err);
      return [user.id, null];
    }
  }));
  return new Map(pares);
}

// Nunca lanza: un push que no sale no puede tumbar el guardado de un partido.
// Se espera a que salgan todos: en Vercel la funcion se congela al responder.
async function mandar(consulta, aviso) {
  if (!configurar()) return [];
  try {
    await ensurePushSchema();
    await sql`DELETE FROM push_delivery_tests WHERE created_at < now() - interval '7 days'`;
    const { rows } = await consulta();
    const batchId = randomUUID();
    const partidoId = aviso.recordatorioPartidoId || aviso.partidoCanceladoId;
    const topic = partidoId ? `partido-${partidoId}` : aviso.matchId ? `marcador-${aviso.matchId}` : undefined;
    const cuerpo = {
      title: aviso.titulo || TITULOS[aviso.evento] || 'Víboras Team', body: aviso.texto, url: aviso.enlace || '/',
      urgente: URGENTES.has(aviso.evento),
      tag: topic, recordatorioPartidoId: aviso.recordatorioPartidoId, partidoCanceladoId: aviso.partidoCanceladoId
    };
    const cantidades = await contarAvisos(rows);
    if (aviso.recordatorioPartidoId) {
      const { rowCount } = await sql`
        SELECT id FROM partidos_previstos
        WHERE id = ${aviso.recordatorioPartidoId} AND cancelado_at IS NULL AND cerrado_at IS NULL`;
      if (!rowCount) return [];
    }
    const ttlBase = aviso.recordatorioPartidoId ? 5 * 60 : 24 * 60 * 60;
    const ttl = aviso.venceEn ? Math.min(ttlBase, Math.floor((aviso.venceEn - Date.now()) / 1000)) : ttlBase;
    if (ttl <= 0) return [];
    return await Promise.all(rows.map((s) => enviarUno(
      s.user_id, batchId, s, { ...cuerpo, unread: cantidades.get(s.user_id) },
      { ttl, topic }
    )));
  } catch (err) {
    console.error('push: error', err);
    return [];
  }
}

// A los dispositivos de las cuentas activas de esos jugadores.
export function pushAJugadores(playerIds, aviso) {
  const ids = [...new Set(playerIds.filter(Boolean))];
  if (!ids.length) return Promise.resolve();
  return mandar(() => sql`
    SELECT s.id, s.user_id, s.endpoint, s.p256dh, s.auth
    FROM push_subscriptions s JOIN users u ON u.id = s.user_id
    WHERE u.status = 'active' AND u.player_id = ANY(${ids}::int[])`, aviso);
}

export function pushAAdmins(aviso) {
  return mandar(() => sql`
    SELECT s.id, s.user_id, s.endpoint, s.p256dh, s.auth
    FROM push_subscriptions s JOIN users u ON u.id = s.user_id
    WHERE u.status = 'active' AND u.role = 'admin'`, aviso);
}
