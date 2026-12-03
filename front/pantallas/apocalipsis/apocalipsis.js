// Lo que pinta /apocalipsis: la cabecera del torneo, tu partido, las jornadas
// con sus marcadores y los botones de pasar de fase. Las tablas (grupos,
// cuadro y clasificacion final) estan en apocalipsis-tablas.js, y preparar el
// torneo (jugadores, parejas y grupos) en apocalipsis-preparar.js.
//
// Todo lo que se ve sale de /api/read?action=getApocalipsis. Esta pagina no
// calcula ni cruces ni clasificaciones: eso vive en api/_apocalipsis-*.js.
//
// Detalle: ai_context/torneo_apocalipsis.md

const estado = { torneos: [], id: null, datos: null, editando: null, nombres: [], borrador: {} };

function el(tag, props, ...hijos) {
  const nodo = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') nodo.className = v;
    else if (k === 'texto') nodo.textContent = v;
    else if (k === 'onclick') nodo.addEventListener('click', v);
    else if (k === 'onchange') nodo.addEventListener('change', v);
    else if (v !== null && v !== undefined && v !== false) nodo.setAttribute(k, v);
  }
  for (const hijo of hijos.flat()) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    nodo.append(typeof hijo === 'string' ? document.createTextNode(hijo) : hijo);
  }
  return nodo;
}

function icono(nombre) {
  return el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true', texto: nombre });
}

function vaciar(id) {
  const nodo = document.getElementById(id);
  nodo.textContent = '';
  return nodo;
}

function titulo(texto) {
  return el('div', { class: 'vt-sec-title' }, el('h3', { texto }));
}

const esAdmin = () => Boolean(estado.datos && estado.datos.yo.esAdmin);
const puede = (permiso) => esAdmin() && estado.datos.permitidas.includes(permiso);
const conSigno = (n) => (n > 0 ? '+' : '') + n;

function parejaPorN(n) {
  return estado.datos.parejas.find((p) => p.n === n) || null;
}

function nombresDePareja(p) {
  return p ? `${p.drive.nombre} y ${p.reves.nombre}` : '';
}

function etiquetaDePareja(p) {
  if (!p) return '';
  return (p.codigo ? p.codigo + ' · ' : '') + nombresDePareja(p);
}

// --- Hablar con el servidor ------------------------------------------------

async function pedir(url, opciones) {
  const res = await fetch(url, opciones);
  let cuerpo = null;
  try { cuerpo = await res.json(); } catch { cuerpo = null; }
  return { ok: res.ok && cuerpo && cuerpo.ok !== false, status: res.status, cuerpo };
}

function avisar(texto) {
  document.getElementById('aviso').textContent = texto || '';
}

// Toda escritura pasa por aqui. Si el servidor contesta que el cambio borra
// resultados de jornadas posteriores, se pregunta antes de hacerlo: nunca se
// pierde un marcador sin que el administrador lo haya visto.
async function escribir(op, datos = {}) {
  avisar('');
  const mandar = (extra) => pedir('/api/write?action=apocalipsis', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op, eventId: estado.id, ...datos, ...extra })
  });
  const extra = {};
  let r = await mandar(extra);
  // Una correccion que deja un empate en un grupo pide antes su orden; puede
  // pasar en los dos grupos a la vez, de ahi las dos vueltas.
  for (let vuelta = 0; vuelta < 2 && r.status === 409 && r.cuerpo && r.cuerpo.error === 'empate'; vuelta++) {
    const orden = await pedirOrden(r.cuerpo.grupo, r.cuerpo.parejas, r.cuerpo.message);
    if (!orden) return null;
    extra.desempates = { ...(extra.desempates || {}), [r.cuerpo.grupo]: orden };
    r = await mandar(extra);
  }
  if (r.status === 409 && r.cuerpo && r.cuerpo.error === 'dependientes') {
    const si = await vtDialogo.confirmar({
      titulo: '¿Rehacer los cruces?',
      texto: `${r.cuerpo.message} Los partidos que no cambian se quedan como están.`,
      aceptar: `Sí, perder ${r.cuerpo.perdidos}`, peligro: true
    });
    if (!si) return null;
    r = await mandar({ ...extra, confirmar: true });
  }
  if (r.status === 409 && r.cuerpo && r.cuerpo.error === 'conflicto') {
    await recargar();
    avisar('Alguien acababa de cambiar este torneo y no se ha guardado lo tuyo. Ya ves cómo está ahora: hazlo otra vez si sigue haciendo falta.');
    return null;
  }
  if (!r.ok) {
    avisar((r.cuerpo && r.cuerpo.message) || 'No se ha podido guardar. Inténtalo otra vez.');
    return null;
  }
  return r.cuerpo;
}

async function recargar() {
  await cargarTorneo(estado.id);
  pintar();
}

// --- Carga -----------------------------------------------------------------

async function cargarLista() {
  const { cuerpo } = await pedir('/api/read?action=getApocalipsisLista&ts=' + Date.now());
  estado.torneos = (cuerpo && cuerpo.torneos) || [];
  const select = document.getElementById('torneoSelect');
  select.textContent = '';
  for (const t of estado.torneos) select.append(el('option', { value: String(t.id), texto: `${t.nombre} · ${t.fecha}` }));
  document.getElementById('selectorCaja').hidden = estado.torneos.length < 2;
}

async function cargarTorneo(id) {
  const { ok, cuerpo } = await pedir(`/api/read?action=getApocalipsis&id=${id}&ts=${Date.now()}`);
  estado.datos = ok ? cuerpo : null;
  estado.id = ok ? id : null;
  estado.borrador = {};
  if (ok) document.getElementById('torneoSelect').value = String(id);
  return ok;
}

// --- Cabecera --------------------------------------------------------------

function lineaDeDatos(d) {
  const c = d.config;
  const partes = [d.evento.fecha];
  if (c.horaInicio) partes.push(c.horaFin ? `${c.horaInicio} a ${c.horaFin}` : `desde las ${c.horaInicio}`);
  partes.push(`${c.participantes} jugadores`, `${d.formato.pistas} pistas`, `partidos de ${c.duracion} min`);
  if (c.precio !== null) partes.push(`${String(c.precio).replace('.', ',')} € por jugador`);
  return partes.join(' · ');
}

function pintarCabecera() {
  const d = estado.datos;
  const caja = vaciar('cabecera');
  caja.hidden = false;
  caja.append(
    el('span', { class: 'vt-label vt-gold', texto: 'Apocalipsis' }),
    el('h2', { texto: d.evento.nombre }),
    el('p', { class: 'vt-muted apo__datos', texto: lineaDeDatos(d) }),
    el('p', { class: 'vt-muted apo__datos', texto: 'Pistas del club: ' + d.config.pistas.map((p, i) => `${i + 1} → ${p}`).join(', ') }),
    el('div', { class: 'vt-row vt-mt-sm' },
      el('span', { class: 'vt-chip vt-chip--gold', texto: d.estadoTexto }),
      el('span', { class: 'vt-chip', texto: 'No cuenta para el rating' })));
  if (puede('configurar')) {
    caja.append(el('div', { class: 'vt-acciones' },
      el('button', { type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm', onclick: () => { window.location.href = '/apocalipsis-nuevo?id=' + estado.id; } },
        icono('tune'), 'Configurar')));
  }
}

// --- Tu partido ------------------------------------------------------------

// La pista del club tal como la apunto el administrador: «Pista 3» se queda
// asi y «3» o «Central» llevan delante «pista». null si es la misma que la
// del cruce («1» o «Pista 1» en la 1), porque entonces no dice nada nuevo.
function pistaDelClub(partido) {
  const nombre = partido.pistaClub;
  if (!nombre || [String(partido.pista), 'pista ' + partido.pista].includes(nombre.toLowerCase())) return null;
  return /^pista/i.test(nombre) ? nombre : 'pista ' + nombre;
}

function pistaParaLeer(partido) {
  const club = pistaDelClub(partido);
  return `Pista ${partido.pista}${club ? ` (${club} del club)` : ''}`;
}

function pintarTuPartido() {
  const d = estado.datos;
  const caja = vaciar('tuPartido');
  caja.hidden = true;
  if (!d.yo.pareja) return;
  for (const jornada of d.jornadas) {
    const p = jornada.partidos.find((x) => x.juegos1 === null && [x.pareja1, x.pareja2].some((q) => q && q.n === d.yo.pareja));
    if (!p) continue;
    const rival = parejaPorN((p.pareja1.n === d.yo.pareja ? p.pareja2 : p.pareja1).n);
    caja.hidden = false;
    caja.append(titulo(`Tu próximo partido · jornada ${jornada.numero}`),
      el('p', { texto: `${jornada.horario ? jornada.horario + ' · ' : ''}${pistaParaLeer(p)}${p.cruce ? ' · ' + p.cruce : ''}` }),
      el('p', { class: 'vt-muted', texto: 'Contra ' + etiquetaDePareja(rival) }));
    return;
  }
}

// --- Jornadas --------------------------------------------------------------

const FASES = { clasificatoria: 'Fase de grupos', semifinales: 'Semifinales y cruces', final: 'Jornada final' };

function marcadorDe(partido) {
  if (partido.juegos1 === null) return el('span', { class: 'pendiente', texto: 'sin resultado' });
  return el('span', { class: 'resultado', texto: `${partido.juegos1} – ${partido.juegos2}` });
}

function soyDe(partido) {
  const n = estado.datos.yo.pareja;
  return Boolean(n && [partido.pareja1, partido.pareja2].some((p) => p && p.n === n));
}

function equipoDe(partido, lado) {
  const pareja = lado === 1 ? partido.pareja1 : partido.pareja2;
  const equipo = lado === 1 ? partido.team1 : partido.team2;
  const nombres = equipo.map((j) => j.nombre).join(' y ');
  return (pareja && pareja.codigo ? pareja.codigo + ' · ' : '') + nombres;
}

function filaDePartido(partido, editable = true) {
  const gana1 = partido.gana && partido.pareja1 && partido.gana === partido.pareja1.n;
  const gana2 = partido.gana && partido.pareja2 && partido.gana === partido.pareja2.n;
  const clase = (g) => 'partido__equipo' + (g ? ' partido__equipo--gana' : '');
  const club = pistaDelClub(partido);
  const encima = [partido.cruce, club ? club + ' del club' : null].filter(Boolean).join(' · ');
  const arriba = encima.charAt(0).toUpperCase() + encima.slice(1);
  const fila = el('div', { class: 'partido' + (soyDe(partido) ? ' partido--mio' : '') },
    el('span', { class: 'partido__pista', texto: String(partido.pista) }),
    el('div', { class: 'vt-grow' },
      encima ? el('span', { class: 'partido__cruce', texto: arriba }) : null,
      el('div', { class: 'partido__equipos' },
        el('span', { class: clase(gana1), texto: equipoDe(partido, 1) }),
        marcadorDe(partido),
        el('span', { class: clase(gana2), texto: equipoDe(partido, 2) })),
      partido.faltaDesempate ? el('span', { class: 'partido__cruce', texto: 'Empate: falta decir quién pasa' }) : null,
      partido.empate && partido.gana ? el('span', { class: 'partido__cruce', texto: `Desempate: pasa ${partido.gana === partido.pareja1.n ? equipoDe(partido, 1) : equipoDe(partido, 2)}` }) : null));
  if (editable && puede('resultado') && estado.editando !== partido.id) {
    fila.append(el('button', {
      type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm', 'aria-label': 'Apuntar el resultado de la pista ' + partido.pista,
      onclick: () => { estado.editando = partido.id; pintarJornadas(); }
    }, icono('edit_note')));
  }
  if (editable && estado.editando === partido.id) return el('div', {}, fila, editorDeMarcador(partido));
  return fila;
}

function pintarJornadas() {
  const d = estado.datos;
  const caja = vaciar('jornadas');
  caja.hidden = !d.jornadas.some((j) => j.formada);
  if (caja.hidden) return;
  caja.append(titulo('Jornadas'));
  const abierta = d.jornadas.find((j) => j.formada && j.partidos.some((p) => p.juegos1 === null)) || null;
  for (const j of d.jornadas) {
    const cabeza = `Jornada ${j.numero}${j.horario ? ' · ' + j.horario : ''} · ${FASES[j.fase]}`;
    if (!j.formada) {
      caja.append(el('div', { class: 'ronda ronda--futura' }, el('h4', { texto: cabeza }),
        el('p', { class: 'vt-muted', texto: 'Se forma cuando un administrador cierre la jornada anterior.' })));
      continue;
    }
    // Abierta la que esta en juego y la del partido que se esta corrigiendo:
    // si no, el editor se pinta dentro de una jornada plegada y no se ve.
    const abrir = (abierta && abierta.numero === j.numero) || j.partidos.some((p) => p.id === estado.editando);
    const detalle = el('details', { class: 'ronda', open: abrir ? 'open' : null },
      el('summary', {}, el('h4', { texto: cabeza })));
    for (const p of j.partidos) detalle.append(filaDePartido(p));
    caja.append(detalle);
  }
}

// --- Marcador --------------------------------------------------------------

function cajaDeEquipo(partido, lado, valor) {
  const campo = el('input', {
    class: 'vt-input juegos', type: 'number', inputmode: 'numeric', min: '0', max: '99',
    value: valor === null ? '' : String(valor), 'aria-label': 'Juegos de ' + equipoDe(partido, lado)
  });
  const fila = el('div', { class: 'marcador__fila' }, el('span', { class: 'marcador__equipo', texto: equipoDe(partido, lado) }), campo);
  return { fila, campo };
}

function editorDeMarcador(partido) {
  const uno = cajaDeEquipo(partido, 1, partido.juegos1);
  const dos = cajaDeEquipo(partido, 2, partido.juegos2);
  const eliminatoria = estado.datos.jornadas.find((j) => j.partidos.includes(partido)).fase !== 'clasificatoria';
  const nota = el('div');
  const acciones = el('div', { class: 'vt-acciones' });
  const refrescar = () => {
    const a = uno.campo.value.trim();
    const b = dos.campo.value.trim();
    nota.textContent = '';
    if (a !== '' && a === b && eliminatoria) {
      nota.append(el('div', { class: 'empate' }, el('p', { class: 'empate__texto', texto: 'En la eliminatoria alguien tiene que pasar: al guardar te pregunto quién.' })));
    }
    acciones.textContent = '';
    acciones.append(...botonesDelEditor(partido, a, b, eliminatoria));
  };
  for (const c of [uno.campo, dos.campo]) c.addEventListener('input', refrescar);
  refrescar();
  return el('div', { class: 'marcador' }, uno.fila, dos.fila, nota, acciones);
}

function botonesDelEditor(partido, a, b, eliminatoria) {
  const listo = a !== '' && b !== '';
  const botones = [el('button', {
    type: 'button', class: 'vt-btn', disabled: listo ? null : 'disabled',
    onclick: () => guardarMarcador(partido, Number(a), Number(b), eliminatoria)
  }, icono('scoreboard'), 'Guardar resultado')];
  if (partido.juegos1 !== null) {
    botones.push(el('button', {
      type: 'button', class: 'vt-btn vt-btn--danger vt-btn--sm', texto: 'Borrar',
      onclick: async () => {
        if (await vtDialogo.confirmar({ titulo: '¿Borrar el resultado de esta pista?', aceptar: 'Borrar', peligro: true })) enviarMarcador(partido, { borrar: true });
      }
    }));
  }
  botones.push(el('button', { type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm', texto: 'Cancelar', onclick: () => { estado.editando = null; pintarJornadas(); } }));
  return botones;
}

async function guardarMarcador(partido, juegos1, juegos2, eliminatoria) {
  const datos = { juegos1, juegos2 };
  if (juegos1 === juegos2 && eliminatoria) {
    const ganador = await vtDialogo.elegir({
      titulo: '¿Quién pasa?',
      texto: 'Empate en un partido eliminatorio. Di qué pareja ganó el desempate.',
      opciones: [{ texto: equipoDe(partido, 1), valor: partido.pareja1.n }, { texto: equipoDe(partido, 2), valor: partido.pareja2.n }]
    });
    if (ganador === null) return;
    datos.ganador = ganador;
  }
  enviarMarcador(partido, datos);
}

async function enviarMarcador(partido, datos) {
  const r = await escribir('resultado', { matchId: partido.id, ...datos });
  if (!r) return;
  estado.editando = null;
  window.vtToast(r.perdidos ? `Guardado. Se han rehecho cruces y se han borrado ${r.perdidos} resultado(s).` : (r.cambios ? 'Guardado. Los cruces siguientes se han puesto al día.' : 'Resultado guardado'), r.perdidos ? 6000 : undefined);
  await recargar();
}

// --- Pasar de fase -----------------------------------------------------------

function botonDeFase(op, texto, condicion) {
  const caja = el('div', { class: 'vt-mt-sm' });
  caja.append(el('button', {
    type: 'button', class: 'vt-btn', disabled: condicion.ok ? null : 'disabled',
    onclick: async () => { if (await escribir(op)) { window.vtToast('Jornada creada'); await recargar(); } }
  }, icono('trophy'), texto));
  if (!condicion.ok) caja.append(el('p', { class: 'vt-small vt-mt-sm', texto: condicion.motivo }));
  return caja;
}

function pintarSiguiente() {
  const d = estado.datos;
  const caja = vaciar('siguiente');
  caja.hidden = true;
  if (puede('generarSemis')) {
    caja.hidden = false;
    caja.append(titulo('Cerrar la fase de grupos'),
      el('p', { class: 'vt-muted', texto: 'Con todos los resultados y sin empates por resolver, se forman las semifinales y los cruces del resto.' }),
      botonDeFase('generarSemis', 'Formar las semifinales', d.siguiente.semis));
  } else if (puede('generarFinal')) {
    caja.hidden = false;
    caja.append(titulo('Cerrar las semifinales'),
      el('p', { class: 'vt-muted', texto: 'Con todos los resultados de esta jornada se forma la jornada final, en la que cada pareja juega por su puesto.' }),
      botonDeFase('generarFinal', 'Formar la jornada final', d.siguiente.final));
  }
}

// --- Todo --------------------------------------------------------------------

function pintar() {
  avisar('');
  const d = estado.datos;
  const todas = ['cabecera', 'participantes', 'parejas', 'grupos', 'empezar', 'final', 'tuPartido', 'siguiente', 'clasificaciones', 'cuadro', 'jornadas', 'reglas'];
  document.getElementById('vacio').hidden = Boolean(d);
  if (!d) { for (const id of todas) vaciar(id).hidden = true; return; }
  pintarCabecera();
  pintarPreparacion();
  pintarFinal();
  pintarTuPartido();
  pintarSiguiente();
  pintarClasificaciones();
  pintarCuadro();
  pintarJornadas();
  pintarReglas();
}

function idPedido() {
  const enLaUrl = Number(new URLSearchParams(location.search).get('id'));
  if (enLaUrl && estado.torneos.some((t) => t.id === enLaUrl)) return enLaUrl;
  return estado.torneos.length ? estado.torneos[0].id : null;
}

async function arrancar() {
  const user = await window.vtMe;
  const admin = Boolean(user && user.role === 'admin');
  document.getElementById('crear').hidden = !admin;
  await cargarLista();
  const id = idPedido();
  if (id) await cargarTorneo(id);
  if (admin) {
    const { cuerpo } = await pedir('/api/read?action=getNames&ts=' + Date.now());
    estado.nombres = (cuerpo && cuerpo.names) || [];
  }
  pintar();
}

document.getElementById('torneoSelect').addEventListener('change', async (ev) => {
  estado.editando = null;
  await window.vtCargando.mientras(async () => { await cargarTorneo(Number(ev.target.value)); pintar(); }, 'Cargando el torneo');
});

// auth-client.js va con defer: window.vtMe existe en DOMContentLoaded.
document.addEventListener('DOMContentLoaded', () => {
  window.vtCargando.arranque(arrancar, 'Cargando el torneo');
});
