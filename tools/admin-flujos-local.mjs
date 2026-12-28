// Recorre de extremo a extremo los flujos destructivos de administración
// contra el entorno LOCAL (docker compose): aprobar, bloquear y rechazar
// cuentas, dar de baja, borrar resultados y torneos, tablón, gráficas,
// partidos previstos y buzón. Crea sus propios datos con PREFIJO y los borra
// al terminar, falle o no. Detalle: ai_context/entorno_local_docker_y_proxies_neon.md
//
//   VT_ADMIN_PASSWORD=... node tools/admin-flujos-local.mjs
//
// La cuenta es la primera de ADMIN_EMAILS en .env (o VT_ADMIN_EMAIL) con la
// contraseña de pruebas puesta en la base local. Nunca se escriben aquí.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const BASE = 'http://localhost:3001';
const CONTENEDOR = 'padel-postgres';
const PREFIJO = '__admin_flujos_local__';

function sql(sentencia) {
  return execFileSync('docker', [
    'exec', CONTENEDOR, 'psql', '-U', 'postgres', '-d', 'padel',
    '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', sentencia
  ], { encoding: 'utf8' }).split('\n')
    .filter((linea) => !/^(INSERT|UPDATE|DELETE|SELECT) \d+( \d+)?$/.test(linea.trim()))
    .join('\n').trim();
}

function sqlId(sentencia) {
  const id = Number(sql(sentencia));
  if (!Number.isInteger(id) || id <= 0) throw new Error(`ID inválido de: ${sentencia.trim().slice(0, 60)}`);
  return id;
}

function exigir(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

async function peticion(url, opciones = {}) {
  const res = await fetch(BASE + url, opciones);
  const texto = await res.text();
  let cuerpo;
  try { cuerpo = JSON.parse(texto); } catch { cuerpo = texto; }
  if (!res.ok || (cuerpo && cuerpo.ok === false)) {
    throw new Error(`${opciones.method || 'GET'} ${url}: ${res.status} ${texto}`);
  }
  return { res, cuerpo };
}

function credenciales() {
  let email = process.env.VT_ADMIN_EMAIL;
  if (!email) {
    const linea = readFileSync('.env', 'utf8').split('\n').find((l) => l.startsWith('ADMIN_EMAILS='));
    email = linea?.slice('ADMIN_EMAILS='.length).split(',')[0].trim();
  }
  const password = process.env.VT_ADMIN_PASSWORD;
  exigir(email && password, 'Faltan VT_ADMIN_PASSWORD (y ADMIN_EMAILS en .env o VT_ADMIN_EMAIL).');
  return { email, password };
}

// Sólo la base local: /health tiene que decir «padel», que es la del compose.
async function comprobarEntorno() {
  const { cuerpo } = await peticion('/health');
  exigir(cuerpo.db === 'padel', `/health habla con «${cuerpo.db}», no con la base local padel.`);
}

async function iniciarSesion() {
  const login = await peticion('/api/auth?action=login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credenciales())
  });
  const cookie = login.res.headers.get('set-cookie').split(';', 1)[0];
  return (ruta, cuerpo) => peticion(ruta, {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo)
  }).then((r) => r.cuerpo);
}

function preparaLimpieza() {
  const maximo = (tabla) => Number(sql(`SELECT COALESCE(MAX(id), 0) FROM ${tabla}`));
  const base = { avisos: maximo('avisos'), tablon: maximo('tablon'), graficas: maximo('graficas') };
  return () => sql(`
    DELETE FROM avisos WHERE id > ${base.avisos};
    DELETE FROM tablon WHERE id > ${base.tablon};
    DELETE FROM graficas WHERE id > ${base.graficas};
    DELETE FROM buzon WHERE texto LIKE '${PREFIJO}%';
    DELETE FROM partidos_previstos WHERE sede_libre = '${PREFIJO}';
    DELETE FROM matches WHERE event_id IN (SELECT id FROM events WHERE name LIKE '${PREFIJO}%');
    DELETE FROM matches WHERE date LIKE '%/2099';
    DELETE FROM events WHERE name LIKE '${PREFIJO}%';
    DELETE FROM users WHERE email LIKE '${PREFIJO}%';
    DELETE FROM players WHERE name LIKE '${PREFIJO}%';
  `);
}

function restos() {
  return Number(sql(`
    SELECT
      (SELECT count(*) FROM users WHERE email LIKE '${PREFIJO}%') +
      (SELECT count(*) FROM players WHERE name LIKE '${PREFIJO}%') +
      (SELECT count(*) FROM events WHERE name LIKE '${PREFIJO}%') +
      (SELECT count(*) FROM matches WHERE date LIKE '%/2099') +
      (SELECT count(*) FROM partidos_previstos WHERE sede_libre = '${PREFIJO}') +
      (SELECT count(*) FROM buzon WHERE texto LIKE '${PREFIJO}%')`));
}

function cuentaPendiente(sufijo, telefono) {
  const formulario = JSON.stringify({
    fullName: `${PREFIJO} Persona`, phone: telefono, bkTest: 'si', bkLevel: 'intermedio',
    league: 'si', tournaments: 'si', rankingPerWeek: '1-2', availability: 'tardes'
  });
  return sqlId(`
    INSERT INTO users (email, requested_player_name, status, role, signup_form)
    VALUES ('${PREFIJO}${sufijo}@example.test', '${PREFIJO} Jugador ${sufijo}', 'pending', 'member',
      $json$${formulario}$json$::jsonb)
    RETURNING id`);
}

async function probarCuentas(post) {
  const aprobar = cuentaPendiente('aprobado', '699000031');
  const rechazar = cuentaPendiente('rechazado', '699000032');
  const estado = (id) => sql(`SELECT status FROM users WHERE id=${id}`);

  await post('/api/auth?action=approveUser', { id: aprobar, role: 'member' });
  exigir(estado(aprobar) === 'active', 'aprobar no activó la cuenta');
  exigir(sql(`SELECT initial_rating FROM players WHERE name='${PREFIJO} Jugador aprobado'`) === '1400',
    'aprobar no fijó el rating inicial');

  sql(`INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES ('${PREFIJO}sesion', ${aprobar}, now() + interval '1 day')`);
  await post('/api/auth?action=blockUser', { id: aprobar });
  exigir(estado(aprobar) === 'blocked', 'bloquear no cambió el estado');
  exigir(sql(`SELECT count(*) FROM sessions WHERE user_id=${aprobar}`) === '0', 'bloquear no cerró las sesiones');

  await post('/api/auth?action=rejectUser', { id: rechazar });
  exigir(estado(rechazar) === 'rejected', 'rechazar no cambió el estado');
  await post('/api/write?action=updatePlayer', { userId: rechazar, status: 'pending' });
  exigir(estado(rechazar) === 'pending', 'volver a pendiente no cambió el estado');
}

function jugadoresActivos() {
  const jugadores = sql('SELECT id || chr(9) || name FROM players WHERE active=TRUE ORDER BY id LIMIT 4')
    .split('\n').map((linea) => { const [id, name] = linea.split('\t'); return { id: Number(id), name }; });
  exigir(jugadores.length === 4, 'faltan jugadores activos para los datos de prueba');
  return jugadores;
}

async function probarJugadorYResultado(post, j) {
  const baja = `${PREFIJO} Jugador baja`;
  sql(`INSERT INTO players (name, active) VALUES ('${baja}', TRUE)`);
  await post('/api/write?action=deleteName', { name: baja });
  exigir(sql(`SELECT active FROM players WHERE name='${baja}'`) === 'f', 'dar de baja no desactivó al jugador');

  const evento = sqlId("SELECT id FROM events WHERE type='ranked' ORDER BY id LIMIT 1");
  const partido = sqlId(`
    INSERT INTO matches (date, format, event_id, player1a_id, player1b_id, player2a_id, player2b_id,
      set1_team1, set1_team2, set2_team1, set2_team2)
    VALUES ('30/11/2099', 'bo3_regular', ${evento}, ${j[0].id}, ${j[1].id}, ${j[2].id}, ${j[3].id}, 6, 2, 6, 3)
    RETURNING id`);
  await post('/api/write?action=deleteResult', {
    id: partido, date: '30/11/2099', p1a: j[0].name, p1b: j[1].name, p2a: j[2].name, p2b: j[3].name
  });
  exigir(sql(`SELECT count(*) FROM matches WHERE id=${partido}`) === '0', 'borrar resultado dejó el partido');
}

async function probarTorneo(post, j) {
  const torneo = sqlId(`
    INSERT INTO events (type, name, start_date, end_date)
    VALUES ('compas', '${PREFIJO} Torneo', '01/12/2099', '01/12/2099') RETURNING id`);
  sql(`INSERT INTO matches (date, format, event_id, player1a_id, player1b_id, player2a_id, player2b_id,
    set1_team1, set1_team2) VALUES ('01/12/2099', 'timed_games', ${torneo}, ${j[0].id},
    ${j[1].id}, ${j[2].id}, ${j[3].id}, 8, 6)`);
  const borrado = await post('/api/league-admin?action=deleteTournament', { event_id: torneo });
  exigir(borrado.partidos === 1, 'borrar torneo no contó su partido');
  exigir(sql(`SELECT count(*) FROM events WHERE id=${torneo}`) === '0', 'borrar torneo dejó el evento');
  exigir(sql(`SELECT count(*) FROM matches WHERE event_id=${torneo}`) === '0', 'borrar torneo dejó partidos');
}

async function probarTablon(post) {
  const aviso = await post('/api/tablon?action=crear', {
    titulo: `${PREFIJO} Aviso`, texto: 'Texto de prueba administrativa', categoria: 'general', imagen: null
  });
  await post('/api/tablon?action=borrar', { id: aviso.id });
  exigir(sql(`SELECT count(*) FROM tablon WHERE id=${aviso.id}`) === '0', 'borrar aviso dejó la fila');

  const grafica = await post('/api/tablon?action=subirGrafica', { imagen: 'data:image/png;base64,iVBORw0KGgo=' });
  await post('/api/tablon?action=borrarGrafica', { id: grafica.id });
  exigir(sql(`SELECT count(*) FROM graficas WHERE id=${grafica.id}`) === '0', 'borrar gráfica dejó la fila');
}

async function probarPartidoYBuzon(post, j) {
  const previsto = sqlId(`
    INSERT INTO partidos_previstos (empieza_at, duracion_min, sede, sede_libre, creador_player_id)
    VALUES (now() + interval '7 days', 60, 'otro', '${PREFIJO}', ${j[0].id}) RETURNING id`);
  sql(`INSERT INTO partido_plazas (partido_id, puesto, player_id) VALUES (${previsto}, 1, ${j[0].id})`);
  await post('/api/partidos?action=cancelar', { id: previsto });
  exigir(sql(`SELECT cancelado_at IS NOT NULL FROM partidos_previstos WHERE id=${previsto}`) === 't',
    'cancelar partido no lo marcó');

  // enviar sólo responde {ok:true}: el id se lee de la base.
  await post('/api/buzon?action=enviar', { tipo: 'sugerencia', texto: `${PREFIJO} Mensaje` });
  const mensaje = sqlId(`SELECT id FROM buzon WHERE texto = '${PREFIJO} Mensaje'`);
  await post('/api/buzon?action=procesar', { id: mensaje, respuesta: 'Procesado en prueba local' });
  exigir(sql(`SELECT procesado_at IS NOT NULL FROM buzon WHERE id=${mensaje}`) === 't',
    'procesar buzón no lo marcó');
  await post('/api/buzon?action=editar', { id: mensaje, anterior: 'Procesado en prueba local', respuesta: 'Respuesta corregida' });
  exigir(sql(`SELECT respuesta FROM buzon WHERE id=${mensaje}`) === 'Respuesta corregida',
    'editar la respuesta del buzón no la cambió');
}

async function main() {
  await comprobarEntorno();
  const limpiar = preparaLimpieza();
  limpiar();
  try {
    const post = await iniciarSesion();
    const jugadores = jugadoresActivos();
    await probarCuentas(post);
    await probarJugadorYResultado(post, jugadores);
    await probarTorneo(post, jugadores);
    await probarTablon(post);
    await probarPartidoYBuzon(post, jugadores);
    console.log('OK: cuentas (aprobar, bloquear, rechazar, a pendiente), baja de jugador, borrar resultado,');
    console.log('    borrar torneo, tablón, gráficas, cancelar partido previsto, procesar buzón y editar su respuesta.');
  } finally {
    limpiar();
    const quedan = restos();
    console.log(`Filas de prueba que quedan: ${quedan}`);
    if (quedan !== 0) process.exitCode = 1;
  }
}

await main();
