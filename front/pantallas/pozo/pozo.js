// Lo que pinta /pozo: tu pista primero, luego las rondas y la clasificacion.
//
// Todo lo que se ve sale de /api/read?action=getPozo. Esta pagina no calcula
// ni emparejamientos ni clasificacion: eso vive en api/_pozo-motor.js y basta
// con un sitio. Aqui solo se pinta, se manda el marcador y —si eres
// administrador— se cambian los jugadores.
//
// Detalle: ai_context/pozo_americano.md

const JUGADORES_POR_PISTA = 4;

// `lista` son los nombres de los puestos mientras se editan, antes de
// guardarlos; `nombres`, los del grupo, para los desplegables.
const estado = { pozos: [], id: null, datos: null, editando: null, lista: null, nombres: [], fallo: false };

// front/comun/vt-dom.js
const el = vtDom.el;

function icono(nombre, pequeno) {
  const span = el('span', { class: 'ms' + (pequeno ? ' ms--sm' : '') + ' notranslate', translate: 'no', 'aria-hidden': 'true' });
  span.textContent = nombre;
  return span;
}

function vaciar(id) {
  const nodo = document.getElementById(id);
  nodo.textContent = '';
  return nodo;
}

function nombresDe(equipo) {
  return equipo.map((j) => j.nombre).join(' y ');
}

function soyDe(partido) {
  const yo = estado.datos && estado.datos.yo.playerId;
  if (!yo) return false;
  return [...partido.team1, ...partido.team2].some((j) => j.id === yo);
}

// --- Carga ---------------------------------------------------------------

// { ok, status, cuerpo } sin lanzar: front/comun/vt-api.js.
const pedir = vtApi.respuesta;

async function cargarLista() {
  const { ok, cuerpo } = await pedir('/api/read?action=getPozos&ts=' + Date.now()).catch(() => ({ ok: false }));
  estado.fallo = !ok;
  estado.pozos = (cuerpo && cuerpo.pozos) || [];
  const select = document.getElementById('pozoSelect');
  select.textContent = '';
  for (const p of estado.pozos) {
    select.append(el('option', { value: String(p.id), texto: `${p.nombre} · ${p.fecha}` }));
  }
  document.getElementById('selectorCaja').hidden = estado.pozos.length < 2;
}

async function cargarPozo(id) {
  const { ok, cuerpo } = await pedir(`/api/read?action=getPozo&id=${id}&ts=${Date.now()}`).catch(() => ({ ok: false }));
  estado.pedido = id;
  estado.fallo = !ok;
  if (!ok) { estado.datos = null; return false; }
  estado.datos = cuerpo;
  estado.id = id;
  vtEstadoUrl.poner({ id });
  // Lo que viene de la base manda: una lista a medio editar de otro pozo —o
  // del mismo antes de guardar— no se arrastra.
  estado.lista = null;
  document.getElementById('pozoSelect').value = String(id);
  window.vtControles?.actualizar(document.getElementById('pozoSelect'));
  return true;
}

// --- Marcador ------------------------------------------------------------

function editorDeMarcador(partido) {
  const yo = estado.datos.yo.playerId;
  return vtMarcadorTorneo.crear({
    equipos: [partido.team1, partido.team2].map((equipo, i) => ({
      nombre: nombresDe(equipo), juegos: i === 0 ? partido.juegos1 : partido.juegos2,
      propio: equipo.some((j) => j.id === yo)
    })),
    guardar: (datos) => enviar(partido, datos),
    borrar: partido.juegos1 !== null && (() => enviar(partido, { borrar: true })),
    cancelar: estado.editando === partido.id && (() => { estado.editando = null; pintar(); })
  });
}

async function escribir(accion, datos, aviso) {
  aviso.textContent = '';
  const eventId = estado.id;
  const rev = estado.datos.evento.rev ?? 0;
  const mandar = (extra) => pedir('/api/write?action=' + accion, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId, rev, ...datos, ...extra })
  }).catch(() => ({ ok: false }));
  let r = await mandar();
  if (estado.id !== eventId) return null;
  if (r.status === 409 && r.cuerpo?.error === 'dependientes') {
    if (!await vtMarcadorTorneo.confirmarPerdida(r.cuerpo) || estado.id !== eventId) return null;
    r = await mandar({ confirmar: true });
  }
  if (estado.id !== eventId) return null;
  if (r.status === 409 && r.cuerpo?.error === 'conflicto') {
    estado.editando = null;
    await cargarPozo(eventId);
    pintar();
  }
  if (!r.ok) {
    aviso.textContent = r.cuerpo?.message || 'No se ha podido guardar. Inténtalo otra vez.';
    return null;
  }
  return r.cuerpo;
}

async function enviar(partido, datos) {
  const respuesta = await escribir('submitPozoResult', { matchId: partido.id, ...datos }, document.getElementById('aviso'));
  if (!respuesta) return;
  estado.editando = null;
  const { perdidos } = respuesta;
  window.vtToast(perdidos ? `Guardado. Se han borrado ${perdidos} ${perdidos === 1 ? 'resultado' : 'resultados'} de rondas posteriores.` : 'Resultado guardado',
    perdidos ? 6000 : undefined);
  await cargarPozo(estado.id);
  pintar();
}

// --- Pintado -------------------------------------------------------------

function rondaEnJuego() {
  const formadas = estado.datos.rondas.filter((r) => r.formada);
  return formadas.length ? formadas[formadas.length - 1] : null;
}

// Desde el 2026-11-12 el marcador lo mete solo un administrador. Lo decidio
// el grupo: durante las dos horas nadie anda con el movil, asi que cada pista
// apunta en la hoja y despues unos pocos lo suben. Ya no depende del partido
// ni de la ronda, asi que no recibe ninguno de los dos.
function puedoEditar() {
  return estado.datos.yo.esAdmin;
}

function pintarCabecera() {
  const caja = vaciar('cabecera');
  const ev = estado.datos.evento;
  const ultima = rondaEnJuego();
  const faltan = ultima ? ultima.partidos.filter((p) => p.juegos1 === null) : [];

  caja.append(
    el('span', { class: 'vt-label vt-gold', texto: 'Pozo americano' }),
    el('h2', { class: 'pozo__titulo', texto: ev.nombre }),
    el('p', { class: 'vt-muted', texto: `${ev.fecha} · ${ev.pistas} pistas · ${ev.siembra ? ev.siembra.length : ev.pistas * 4} jugadores` })
  );
  if (!ultima) return;
  const resumen = faltan.length
    ? `Ronda ${ultima.numero} de ${ev.rondas} · falta el resultado de ${faltan.length === 1 ? 'la pista ' + faltan[0].pista : faltan.length + ' pistas'}`
    : (ultima.numero >= ev.rondas ? 'Torneo terminado' : `Ronda ${ultima.numero} de ${ev.rondas} · completa`);
  caja.append(el('p', { class: 'vt-chip vt-chip--gold', texto: resumen }));
}

function pintarTuPista() {
  const caja = vaciar('tuPista');
  const ultima = rondaEnJuego();
  if (!ultima) { caja.hidden = true; return; }
  const mio = ultima.partidos.find((p) => soyDe(p));
  if (!mio) { caja.hidden = true; return; }

  caja.hidden = false;
  caja.append(
    el('div', { class: 'vt-sec-title' }, el('h3', { texto: `Tu pista · ronda ${ultima.numero}` })),
    el('p', { class: 'vt-muted', texto: `Pista ${mio.pista} · ganar vale ${mio.puntos[0]} ${mio.puntos[0] === 1 ? 'punto' : 'puntos'}, perder ${mio.puntos[1]}` })
  );
  if (puedoEditar()) {
    if (estado.editando !== mio.id) caja.append(editorDeMarcador(mio));
  } else caja.append(el('p', { class: 'vt-muted', texto: 'Al acabar, apuntad parejas y resultado en la hoja. De subirlo se encarga un administrador.' }));
}

function marcadorDe(partido) {
  if (partido.juegos1 === null) return el('span', { class: 'pendiente', texto: 'sin resultado' });
  const texto = `${partido.juegos1} – ${partido.juegos2}`;
  return el('span', { class: 'resultado', texto });
}

function filaDePartido(partido) {
  // Un marcador igualado no lo gana nadie: el partido sigue sin resolver, lo
  // mismo que si no hubiera resultado. Guardarlo ya no se puede, pero un pozo
  // de antes del 2026-11-12 puede tenerlo.
  const resuelto = partido.juegos1 !== null && partido.juegos1 !== partido.juegos2;
  const gana1 = resuelto && partido.juegos1 > partido.juegos2;
  const gana2 = resuelto && !gana1;
  const clase = (gano) => 'partido__equipo' + (gano ? ' partido__equipo--gana' : '');

  const fila = el('div', { class: 'partido' + (soyDe(partido) ? ' partido--mio' : '') },
    el('span', { class: 'vt-pista', texto: String(partido.pista) }),
    el('div', { class: 'partido__equipos' },
      el('span', { class: clase(gana1), texto: nombresDe(partido.team1) }),
      marcadorDe(partido),
      el('span', { class: clase(gana2), texto: nombresDe(partido.team2) })));

  if (puedoEditar() && estado.editando !== partido.id) {
    fila.append(el('button', {
      type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm partido__accion',
      'aria-label': (partido.juegos1 === null ? 'Apuntar' : 'Corregir') + ' el resultado de la pista ' + partido.pista,
      onclick: () => { estado.editando = partido.id; pintar(); }
    }, icono('edit_note', true), partido.juegos1 === null ? 'Apuntar resultado' : 'Corregir resultado'));
  }
  if (estado.editando === partido.id) return el('div', {}, fila, editorDeMarcador(partido));
  return fila;
}

function pintarRondas() {
  const caja = vaciar('rondas');
  const ultima = rondaEnJuego();
  caja.append(el('div', { class: 'vt-sec-title' }, el('h3', { texto: 'Rondas' })));

  for (const ronda of estado.datos.rondas) {
    if (!ronda.formada) {
      caja.append(el('div', { class: 'ronda ronda--futura' },
        el('h4', { texto: `Ronda ${ronda.numero}` }),
        el('p', { class: 'vt-muted', texto: 'Se formará cuando la ronda anterior tenga todos los resultados.' })));
      continue;
    }
    const abierta = ronda.numero === ultima?.numero || ronda.partidos.some((p) => p.id === estado.editando);
    const detalle = el('details', { class: 'ronda vt-plegable', open: abierta ? '' : null });
    detalle.append(el('summary', {}, el('h4', { texto: `Ronda ${ronda.numero}` })));
    for (const partido of ronda.partidos) detalle.append(filaDePartido(partido));
    caja.append(detalle);
  }
}

function filaDeClasificacion(fila, yo) {
  const medalla = fila.puesto <= 3 ? ' vt-puesto--' + fila.puesto : '';
  return el('tr', { class: fila.playerId === yo ? 'vt-table__yo' : null },
    el('td', { class: 'vt-num' }, el('span', { class: 'vt-puesto' + medalla, texto: String(fila.puesto) })),
    el('td', { texto: fila.nombre }),
    el('td', { class: 'vt-num', texto: String(fila.ganados) }),
    el('td', { class: 'vt-num', texto: String(fila.puntos) }),
    el('td', { class: 'vt-num', texto: (fila.difJuegos > 0 ? '+' : '') + fila.difJuegos }));
}

function pintarClasificacion() {
  const caja = vaciar('clasificacion');
  const yo = estado.datos.yo.playerId;
  const cuerpo = el('tbody');
  for (const fila of estado.datos.clasificacion) cuerpo.append(filaDeClasificacion(fila, yo));

  caja.append(
    el('div', { class: 'vt-sec-title' }, el('h3', { texto: 'Clasificación' })),
    el('div', { class: 'vt-table-wrap' },
      el('table', { class: 'vt-table' },
        el('thead', {}, el('tr', {},
          el('th', { class: 'vt-num', texto: '#' }),
          el('th', { texto: 'Jugador' }),
          el('th', { class: 'vt-num', texto: 'Gan.' }),
          el('th', { class: 'vt-num', texto: 'Pts' }),
          el('th', { class: 'vt-num', texto: 'Dif' }))),
        cuerpo)),
    el('p', { class: 'vt-small pozo__nota',
      texto: 'Orden: partidos ganados → puntos → diferencia de juegos.' }));
}

// --- Cambiar jugadores ---------------------------------------------------

// Un jugador que no aparece y entra otro, un nombre metido por equivocacion,
// dos puestos cambiados: hasta el 2026-11-12 la lista solo se podia escribir
// al crear el torneo. Se manda entera, y el servidor vuelve a montar la ronda
// 1 con ella (api/_pozo.js:cambiarSiembra).
//
// El puesto es lo que se juega, igual que en /pozo-nuevo: los cuatro primeros
// empiezan en la ultima pista, el 1.º y el 2.º son una pareja y el 3.º y el
// 4.º la otra, y dentro de la pareja el primero va al drive.
function pistaDelPuesto(i) {
  return estado.datos.evento.pistas - Math.floor(i / JUGADORES_POR_PISTA);
}

function listaGuardada() {
  return estado.datos.jugadores.map((j) => j.nombre);
}

function haCambiado() {
  const guardada = listaGuardada();
  return estado.lista.some((nombre, i) => nombre !== guardada[i]);
}

// Los del grupo mas los que ya juegan: `getNames` solo trae los activos, y a
// un jugador del torneo dado de baja despues hay que poder seguir viendolo en
// su puesto. Sin esto el desplegable no tendria su nombre y lo cambiaria por
// otro sin que nadie lo pidiera.
function opcionesDelPuesto() {
  const todos = new Set(estado.nombres);
  for (const nombre of listaGuardada()) todos.add(nombre);
  return [...todos].sort((a, b) => a.localeCompare(b, 'es'));
}

// Elegir a alguien que ya juega cambia a los dos de sitio; elegir a alguien
// de fuera sustituye, y el que sale se queda fuera del torneo.
function ponerEn(i, nombre) {
  const estaba = estado.lista.indexOf(nombre);
  const salia = estado.lista[i];
  estado.lista[i] = nombre;
  if (estaba !== -1 && estaba !== i) estado.lista[estaba] = salia;
  pintarPuestos();
}

function moverPuesto(i, salto) {
  const destino = i + salto;
  if (destino < 0 || destino >= estado.lista.length) return;
  const lista = estado.lista;
  [lista[i], lista[destino]] = [lista[destino], lista[i]];
  pintarPuestos();
}

function selectorDePuesto(nombre, i, opciones) {
  const caja = el('select', { class: 'vt-select vt-orden__cuerpo', 'aria-label': `Quién juega en el puesto ${i + 1}` });
  for (const uno of opciones) caja.append(el('option', { value: uno, texto: uno }));
  caja.value = nombre;
  caja.addEventListener('change', () => ponerEn(i, caja.value));
  return caja;
}

function filaDePuesto(nombre, i, opciones) {
  const flecha = (texto, salto, etiqueta) => el('button', {
    type: 'button', class: 'vt-btn vt-btn--quiet vt-btn--sm vt-orden__accion',
    'aria-label': `${etiqueta} a ${nombre}`, texto, onclick: () => moverPuesto(i, salto)
  });
  return el('li', { class: 'vt-orden__fila' + (i % JUGADORES_POR_PISTA === 2 ? ' vt-orden__fila--aparte' : '') },
    el('span', { class: 'vt-orden__num', texto: String(i + 1) }),
    selectorDePuesto(nombre, i, opciones),
    el('span', { class: 'vt-orden__nota', texto: i % 2 === 0 ? 'drive' : 'revés' }),
    flecha('↑', -1, 'Subir'),
    flecha('↓', 1, 'Bajar'));
}

function pintarPuestos() {
  const lista = vaciar('puestos');
  const opciones = opcionesDelPuesto();
  estado.lista.forEach((nombre, i) => {
    if (i % JUGADORES_POR_PISTA === 0) {
      lista.append(el('li', { class: 'vt-orden__titulo', texto: `Pista ${pistaDelPuesto(i)}` }));
    }
    lista.append(filaDePuesto(nombre, i, opciones));
  });
  const cambiada = haCambiado();
  document.getElementById('guardarJugadores').disabled = !cambiada;
  document.getElementById('deshacerJugadores').disabled = !cambiada;
}

function pintarJugadores() {
  const caja = document.getElementById('jugadores');
  caja.hidden = !estado.datos.yo.esAdmin;
  if (caja.hidden) return;
  if (!estado.lista) estado.lista = listaGuardada();
  document.getElementById('avisoJugadores').textContent = '';
  document.getElementById('jugadoresTexto').textContent = 'Cada puesto es el que se juega: los cuatro'
    + ` primeros empiezan en la pista ${estado.datos.evento.pistas} y el primero de cada pareja va al drive.`
    + ' Elegir a alguien que ya juega los cambia de sitio; elegir a alguien de fuera sustituye.'
    + ' Al guardar, la pista cuyos cuatro jugadores cambien pierde su resultado y las rondas siguientes'
    + ' se vuelven a formar.';
  pintarPuestos();
}

async function guardarJugadores() {
  const aviso = document.getElementById('avisoJugadores');
  const boton = document.getElementById('guardarJugadores');
  boton.disabled = true;
  const cuerpo = await escribir('editPozoPlayers', { jugadores: estado.lista }, aviso);
  if (!cuerpo) {
    boton.disabled = !estado.lista || !haCambiado();
    return;
  }
  window.vtToast(cuerpo.perdidos
    ? `Jugadores cambiados. Se han borrado ${cuerpo.perdidos} ${cuerpo.perdidos === 1 ? 'resultado' : 'resultados'}.`
    : 'Jugadores cambiados', cuerpo.perdidos ? 6000 : undefined);
  await cargarPozo(estado.id);
  pintar();
  document.getElementById('jugadores').open = true;
}

function pintar() {
  document.getElementById('aviso').textContent = '';
  document.getElementById('fallo').hidden = !estado.fallo;
  if (!estado.datos) {
    // «Todavía no hay ningún pozo» solo si el servidor dijo que no los hay.
    document.getElementById('vacio').hidden = estado.fallo;
    if (estado.fallo) window.vtCargando.fallo(document.getElementById('fallo'), 'No se pudo cargar el pozo.', arrancar);
    document.getElementById('jugadores').hidden = true;
    for (const id of ['cabecera', 'tuPista', 'rondas', 'clasificacion']) vaciar(id).hidden = true;
    return;
  }
  document.getElementById('vacio').hidden = true;
  for (const id of ['cabecera', 'rondas', 'clasificacion']) document.getElementById(id).hidden = false;
  pintarCabecera();
  pintarTuPista();
  pintarRondas();
  pintarClasificacion();
  pintarJugadores();
}

// --- Arranque ------------------------------------------------------------

function idPedido() {
  const enLaUrl = Number(new URLSearchParams(location.search).get('id'));
  if (enLaUrl && estado.pozos.some((p) => p.id === enLaUrl)) return enLaUrl;
  return estado.pozos.length ? estado.pozos[0].id : null;
}

// Los nombres del grupo, para los desplegables de los puestos. Solo le hacen
// falta a un administrador, asi que a los demas no se les pide. Si falla, los
// desplegables se quedan con los que ya juegan: se pueden cambiar de sitio
// pero no sustituir, y eso es mejor que no poder abrir la lista.
async function cargarNombres() {
  const { cuerpo } = await pedir('/api/read?action=getNames&ts=' + Date.now());
  estado.nombres = (cuerpo && cuerpo.names) || [];
}

async function arrancar() {
  const user = await window.vtMe;
  const esAdmin = Boolean(user && user.role === 'admin');
  if (esAdmin) document.getElementById('crear').hidden = false;
  await cargarLista();
  const id = estado.pedido || idPedido();
  if (id) await cargarPozo(id);
  if (esAdmin) await cargarNombres().catch(() => { estado.nombres = []; });
  pintar();
}

document.getElementById('pozoSelect').addEventListener('change', async (ev) => {
  estado.editando = null;
  await window.vtCargando.mientras(async () => {
    await cargarPozo(Number(ev.target.value));
    pintar();
  }, 'Cargando el torneo');
});

document.getElementById('guardarJugadores').addEventListener('click', guardarJugadores);

// «Deshacer» no llama al servidor: tira la lista a medio editar y vuelve a la
// que esta guardada.
document.getElementById('deshacerJugadores').addEventListener('click', () => {
  estado.lista = null;
  pintarJugadores();
});

// auth-client.js va con defer: window.vtMe existe en DOMContentLoaded, no
// antes, y este script se ejecuta al final del body, que es antes.
document.addEventListener('DOMContentLoaded', () => {
  window.vtCargando.arranque(arrancar, 'Cargando el pozo');
});
