// Preparar un Apocalipsis en /apocalipsis: participantes y reservas, parejas,
// grupos, y empezar o cancelar. Lo edita un administrador hasta que el torneo
// empieza; los demas lo ven sin botones.
//
// Cada lista se edita en un borrador (estado.borrador) y se manda entera al
// guardar, como la de cambiar jugadores de /pozo: asi el servidor valida una
// sola forma de describirla (api/_apocalipsis-preparar.js).
//
// Detalle: ai_context/torneo_apocalipsis.md

const LADO = { drive: 'Drive', reves: 'Revés', ambos: 'Ambos' };

function botonPeque(texto, accion, clase = 'vt-btn--quiet', etiqueta = null) {
  return el('button', { type: 'button', class: `vt-btn ${clase} vt-btn--sm`, 'aria-label': etiqueta, texto, onclick: accion });
}

const rating = (j) => (Number.isFinite(j && j.rating) ? Math.round(j.rating) : '—');

// --- Participantes -----------------------------------------------------------

function borradorDeJugadores() {
  const d = estado.datos;
  if (!estado.borrador.jugadores) {
    estado.borrador.jugadores = d.jugadores.map((j) => ({ nombre: j.nombre, lado: j.lado }));
    estado.borrador.reservas = d.reservas.map((j) => ({ nombre: j.nombre, lado: j.lado }));
  }
  return estado.borrador;
}

// Los del grupo (getNames) y los invitados de otros torneos, que son fichas
// inactivas y getNames no trae.
function candidatos() {
  return [...new Set([...estado.nombres, ...(estado.datos.invitados || [])])].sort((a, b) => a.localeCompare(b, 'es'));
}

const esInvitado = (nombre) => (estado.datos.invitados || []).includes(nombre);

// Leida, va al lado del nombre; editable, debajo del desplegable, que ocupa
// la celda.
function marcaDeInvitado(editable) {
  const chip = el('span', { class: 'vt-chip' + (editable ? '' : ' apo__invitado'), texto: 'Invitado' });
  return editable ? el('div', { class: 'vt-mt-xs' }, chip) : chip;
}

function fichaPorNombre(nombre) {
  const d = estado.datos;
  return [...d.jugadores, ...d.reservas].find((j) => j.nombre === nombre) || null;
}

function selectorDeNombre(actual, alCambiar) {
  const b = borradorDeJugadores();
  const usados = new Set([...b.jugadores, ...b.reservas].map((j) => j.nombre));
  const caja = el('select', { class: 'vt-select', 'aria-label': 'Jugador', onchange: () => alCambiar(caja.value) });
  const nombres = candidatos();
  for (const n of nombres) if (n === actual || !usados.has(n)) caja.append(el('option', { value: n, texto: n }));
  if (!nombres.includes(actual)) caja.append(el('option', { value: actual, texto: actual }));
  caja.value = actual;
  return caja;
}

function selectorDeLado(fila) {
  const caja = el('select', { class: 'vt-select', 'aria-label': 'Lado en este torneo', onchange: () => { fila.lado = caja.value; } });
  for (const [v, t] of Object.entries(LADO)) caja.append(el('option', { value: v, texto: t }));
  caja.value = fila.lado || 'ambos';
  return caja;
}

function filaDeInscrito(fila, i, lista, editable, esReserva) {
  const f = fichaPorNombre(fila.nombre);
  const perfil = f && f.ladoPerfil ? `perfil: ${LADO[f.ladoPerfil]}` : 'sin lado en el perfil';
  const celdas = [
    el('td', { class: 'vt-num', texto: String(i + 1) }),
    el('td', {}, editable ? selectorDeNombre(fila.nombre, (n) => { lista[i] = { nombre: n, lado: null }; pintarParticipantes(); }) : fila.nombre,
      (f && f.invitado) || esInvitado(fila.nombre) ? marcaDeInvitado(editable) : null),
    el('td', {}, editable && fila.lado !== null ? selectorDeLado(fila) : (LADO[fila.lado] || 'el del perfil'), el('div', { class: 'vt-small', texto: perfil })),
    el('td', { class: 'vt-num', texto: String(rating(f)) }),
    el('td', { texto: f && f.categoria ? f.categoria : '—' })
  ];
  if (!esReserva) celdas.push(el('td', { texto: f && f.codigo ? f.codigo : (f && f.pareja ? 'Pareja ' + f.pareja : '—') }));
  if (editable) celdas.push(el('td', {}, accionesDeInscrito(i, lista, esReserva)));
  return el('tr', {}, celdas);
}

function accionesDeInscrito(i, lista, esReserva) {
  const b = borradorDeJugadores();
  const mover = (de, a) => { a.push(...de.splice(i, 1)); pintarParticipantes(); };
  const plazas = estado.datos.formato.jugadores;
  return [
    esReserva
      ? (b.jugadores.length < plazas ? botonPeque('↑', () => mover(b.reservas, b.jugadores), 'vt-btn--quiet', 'Inscribir') : null)
      : botonPeque('↓', () => mover(b.jugadores, b.reservas), 'vt-btn--quiet', 'Pasar a reservas'),
    botonPeque('✕', () => { lista.splice(i, 1); pintarParticipantes(); }, 'vt-btn--danger', 'Quitar')
  ];
}

function tablaDeInscritos(lista, editable, esReserva) {
  const cabeza = ['#', 'Jugador', 'Lado', 'Rating', 'Categoría'];
  if (!esReserva) cabeza.push('Pareja');
  if (editable) cabeza.push('');
  return el('div', { class: 'vt-table-wrap' },
    el('table', { class: 'vt-table apo__tabla' },
      el('thead', {}, el('tr', {}, cabeza.map((t) => el('th', { texto: t })))),
      el('tbody', {}, lista.length ? lista.map((f, i) => filaDeInscrito(f, i, lista, editable, esReserva))
        : el('tr', {}, el('td', { class: 'vt-vacio', colspan: String(cabeza.length), texto: 'Nadie todavía' })))));
}

function anadirJugador() {
  const b = borradorDeJugadores();
  const usados = new Set([...b.jugadores, ...b.reservas].map((j) => j.nombre));
  const select = el('select', { class: 'vt-select', id: 'nuevoJugador' }, el('option', { value: '', texto: '-- Nombre --' }));
  for (const n of candidatos()) if (!usados.has(n)) select.append(el('option', { value: n, texto: n }));
  const meter = (destino) => {
    const n = select.vtCombo ? select.vtCombo.valorFirme() : select.value;
    if (!n) return;
    destino.push({ nombre: n, lado: null });
    pintarParticipantes();
  };
  const caja = el('div', { class: 'vt-field vt-mt-md' }, el('label', { for: 'nuevoJugador', texto: 'Añadir jugador' }), select,
    el('div', { class: 'vt-row vt-mt-sm' },
      b.jugadores.length < estado.datos.formato.jugadores ? botonPeque('Inscribir', () => meter(b.jugadores), 'vt-btn--ghost') : null,
      botonPeque('A reservas', () => meter(b.reservas), 'vt-btn--ghost')));
  setTimeout(() => window.vtCombo && window.vtCombo.montar(select), 0);
  return caja;
}

async function guardarParticipantes() {
  const b = borradorDeJugadores();
  const r = await escribir('jugadores', { jugadores: b.jugadores, reservas: b.reservas });
  if (!r) return;
  window.vtToast(r.deshechas ? 'Guardado. Han cambiado los jugadores: hay que volver a hacer las parejas.' : 'Participantes guardados', r.deshechas ? 6000 : undefined);
  await recargar();
}

function pintarParticipantes() {
  const d = estado.datos;
  const caja = vaciar('participantes');
  caja.hidden = false;
  const editable = puede('jugadores');
  const b = editable ? borradorDeJugadores() : { jugadores: d.jugadores, reservas: d.reservas };
  const libres = d.formato.jugadores - b.jugadores.length;
  caja.append(titulo('Participantes'),
    el('p', { class: 'vt-muted', texto: `${b.jugadores.length} de ${d.formato.jugadores} · ${libres > 0 ? libres + ' plazas libres' : 'completo'} · ${b.reservas.length} en reserva` }),
    tablaDeInscritos(b.jugadores, editable, false));
  if (b.reservas.length || editable) caja.append(el('h4', { class: 'apo__sub', texto: 'Reservas' }), tablaDeInscritos(b.reservas, editable, true));
  if (!editable) return;
  caja.append(anadirJugador(), formularioDeInvitado(),
    el('p', { class: 'vt-small vt-mt-sm', texto: 'El lado es el de este torneo y no cambia el perfil. Quien entra nuevo arranca con el de su perfil. Cambiar a uno por otro en su fila conserva las parejas; quitar o añadir las deshace.' }),
    el('div', { class: 'vt-acciones' }, el('button', { type: 'button', class: 'vt-btn', onclick: guardarParticipantes }, icono('save'), 'Guardar participantes')));
}

// --- Invitados ------------------------------------------------------------------

// Alguien de fuera del grupo. Se crea su ficha (inactiva y marcada como
// invitado, api/_apocalipsis-preparar.js) y entra en la lista como cualquier
// nombre: se puede inscribir, mandar a reservas o elegir en la fila de otro
// para sustituirlo. Nivel y posicion son obligatorios y no llevan ninguno
// marcado de entrada: marcar uno seria inventarse el del invitado.
const NIVEL = { iniciacion: 'Iniciación', intermedio: 'Intermedio', avanzado: 'Avanzado', entreno: 'Entreno' };

function casillas(nombre, opciones, rotulo) {
  return el('fieldset', { class: 'vt-field' }, el('legend', { texto: rotulo }),
    el('div', { class: 'vt-casillas' }, Object.entries(opciones).map(([v, t]) =>
      el('label', { class: 'vt-casilla' }, el('input', { type: 'radio', name: nombre, value: v }), ' ' + t))));
}

function leerInvitado(caja) {
  const marcado = (n) => (caja.querySelector(`input[name="${n}"]:checked`) || {}).value || '';
  const datos = { nombre: caja.querySelector('#invitadoNombre').value.trim(), nivel: marcado('invitadoNivel'), lado: marcado('invitadoLado') };
  const falta = !datos.nombre ? 'Falta el nombre.' : !datos.nivel ? 'Falta el nivel.' : !datos.lado ? 'Falta la posición.' : '';
  return { datos, falta };
}

async function crearInvitado(caja, destino) {
  const nota = caja.querySelector('.vt-nota-aviso');
  const { datos, falta } = leerInvitado(caja);
  nota.textContent = falta;
  if (falta) return;
  const r = await pedir('/api/write?action=apocalipsis', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op: 'invitado', eventId: estado.id, ...datos })
  });
  if (!r.ok) { nota.textContent = (r.cuerpo && r.cuerpo.message) || 'No se ha podido crear. Inténtalo otra vez.'; return; }
  estado.datos.invitados = [...(estado.datos.invitados || []), r.cuerpo.nombre];
  destino.push({ nombre: r.cuerpo.nombre, lado: datos.lado });
  window.vtToast(`${r.cuerpo.nombre} añadido. Falta guardar los participantes.`, 5000);
  pintarParticipantes();
}

function formularioDeInvitado() {
  const b = borradorDeJugadores();
  const caja = el('div', { class: 'vt-campos' },
    el('div', { class: 'vt-field' }, el('label', { for: 'invitadoNombre', texto: 'Nombre' }),
      el('input', { class: 'vt-input', id: 'invitadoNombre', type: 'text', maxlength: '60', autocomplete: 'off' })),
    casillas('invitadoNivel', NIVEL, 'Nivel'),
    casillas('invitadoLado', LADO, 'Posición'),
    el('p', { class: 'vt-nota-aviso vt-nota-aviso--error vt-mb-0' }),
    el('p', { class: 'vt-small vt-mb-0', texto: 'Entra como invitado: no sale en las listas del grupo, ni en el rating ni en el ranking. El nivel le da el rating de salida de la prueba de BK, que es con el que se equilibran parejas y grupos. Para sustituir a alguien, créalo aquí y luego elígelo en su fila.' }),
    el('div', { class: 'vt-row' },
      b.jugadores.length < estado.datos.formato.jugadores ? botonPeque('Crear e inscribir', () => crearInvitado(caja, b.jugadores), 'vt-btn--ghost') : null,
      botonPeque('Crear y a reservas', () => crearInvitado(caja, b.reservas), 'vt-btn--ghost')));
  return el('div', { class: 'vt-mt-md' }, el('h4', { class: 'apo__sub', texto: 'Alguien de fuera del grupo' }), caja);
}

// --- Parejas -----------------------------------------------------------------

function borradorDeParejas() {
  if (!estado.borrador.parejas) estado.borrador.parejas = estado.datos.parejas.map((p) => ({ drive: p.drive.id, reves: p.reves.id }));
  return estado.borrador.parejas;
}

const jugadorPorId = (id) => estado.datos.jugadores.find((j) => j.id === id) || null;

// Elegir en un hueco a alguien que esta en otro hueco los intercambia.
function ponerEnPareja(i, sitio, id) {
  const lista = borradorDeParejas();
  const antes = lista[i][sitio];
  for (const p of lista) for (const s of ['drive', 'reves']) if (p[s] === id) p[s] = antes;
  lista[i][sitio] = id;
  pintarParejas();
}

function selectorDeHueco(i, sitio, id) {
  const caja = el('select', { class: 'vt-select', 'aria-label': (sitio === 'drive' ? 'Drive' : 'Revés') + ' de la pareja ' + (i + 1), onchange: () => ponerEnPareja(i, sitio, Number(caja.value)) });
  for (const j of estado.datos.jugadores) caja.append(el('option', { value: String(j.id), texto: `${j.nombre} (${rating(j)})` }));
  caja.value = String(id);
  return caja;
}

function huecoLeido(p, sitio) {
  const j = p[sitio];
  return el('span', {}, `${j.nombre} (${rating(j)}) `, j.fueraDeLado ? el('span', { class: 'vt-chip vt-chip--rojo', texto: 'fuera de su lado' }) : null);
}

function filaDePareja(p, i, editable) {
  const guardada = estado.datos.parejas[i];
  const media = editable
    ? ((jugadorPorId(p.drive)?.rating ?? NaN) + (jugadorPorId(p.reves)?.rating ?? NaN)) / 2
    : guardada.media;
  return el('tr', {},
    el('td', { class: 'vt-num', texto: String(i + 1) }),
    el('td', {}, editable ? selectorDeHueco(i, 'drive', p.drive) : huecoLeido(p, 'drive')),
    el('td', {}, editable ? selectorDeHueco(i, 'reves', p.reves) : huecoLeido(p, 'reves')),
    el('td', { class: 'vt-num', texto: Number.isFinite(media) ? String(Math.round(media)) : '—' }),
    el('td', { class: 'vt-num', texto: !editable && guardada.codigo ? guardada.codigo : '—' }),
    editable ? el('td', {}, botonPeque('⇄', () => { const x = borradorDeParejas()[i]; [x.drive, x.reves] = [x.reves, x.drive]; pintarParejas(); }, 'vt-btn--quiet', 'Cambiar de lado')) : null);
}

async function generar(op, metodo) {
  const r = await escribir(op, { metodo });
  if (r) { window.vtToast('Hecho'); await recargar(); }
}

function avisoDeLados() {
  const c = estado.datos.conflictoLados;
  if (!c) return null;
  const nombres = c.jugadores.map((id) => (jugadorPorId(id) || {}).nombre).join(', ');
  return el('p', { class: 'vt-nota-aviso vt-nota-aviso--error', texto: `Solo juegan al ${c.lado === 'drive' ? 'drive' : 'revés'} ${c.jugadores.length} jugadores y caben ${c.jugadores.length - c.sobran}, uno por pareja: sobran ${c.sobran}. Son ${nombres}. Cambia el lado de ${c.sobran === 1 ? 'uno' : c.sobran} para este torneo o haz las parejas a mano.` });
}

function pintarParejas() {
  const d = estado.datos;
  const caja = vaciar('parejas');
  caja.hidden = d.jugadores.length < d.formato.jugadores && !d.parejas.length;
  if (caja.hidden) return;
  const editable = puede('parejas') && d.parejas.length > 0;
  const lista = editable ? borradorDeParejas() : d.parejas;
  caja.append(titulo('Parejas'));
  if (d.conflictoLados) caja.append(avisoDeLados());
  if (puede('parejas')) {
    caja.append(el('div', { class: 'vt-row' },
      botonPeque('Equilibradas por rating', () => generar('generarParejas', 'equilibrado'), 'vt-btn--ghost'),
      botonPeque('Sorteo', () => generar('generarParejas', 'aleatorio'), 'vt-btn--ghost')));
  }
  if (!lista.length) { caja.append(el('p', { class: 'vt-vacio', texto: 'Todavía no hay parejas.' })); return; }
  caja.append(el('div', { class: 'vt-table-wrap vt-mt-sm' }, el('table', { class: 'vt-table apo__tabla' },
    el('thead', {}, el('tr', {}, ['#', 'Drive', 'Revés', 'Media', 'Grupo', editable ? '' : null].filter((t) => t !== null).map((t) => el('th', { texto: t })))),
    el('tbody', {}, lista.map((p, i) => filaDePareja(p, i, editable))))));
  if (d.diferencia !== null) caja.append(el('p', { class: 'vt-small vt-mt-sm', texto: `Media de la pareja: la de los ratings de sus dos jugadores. Entre la más fuerte y la más floja hay ${Math.round(d.diferencia)} puntos.` }));
  if (editable) caja.append(accionesDeParejas());
}

function accionesDeParejas() {
  const d = estado.datos;
  const cambiada = JSON.stringify(borradorDeParejas()) !== JSON.stringify(d.parejas.map((p) => ({ drive: p.drive.id, reves: p.reves.id })));
  return el('div', { class: 'vt-acciones' },
    cambiada ? el('button', { type: 'button', class: 'vt-btn', onclick: async () => { if (await escribir('guardarParejas', { parejas: borradorDeParejas() })) { window.vtToast('Parejas guardadas'); await recargar(); } } }, icono('save'), 'Guardar parejas') : null,
    !cambiada && !d.parejasConfirmadas ? el('button', { type: 'button', class: 'vt-btn', onclick: async () => { if (await escribir('confirmarParejas')) { window.vtToast('Parejas confirmadas y grupos hechos'); await recargar(); } } }, icono('verified'), 'Confirmar parejas') : null,
    !cambiada && d.parejasConfirmadas ? el('span', { class: 'vt-chip vt-chip--verde', texto: 'Parejas confirmadas' }) : null);
}

// --- Grupos --------------------------------------------------------------------

function borradorDeGrupos() {
  if (!estado.borrador.grupos) estado.borrador.grupos = { A: [...estado.datos.grupos.A], B: [...estado.datos.grupos.B] };
  return estado.borrador.grupos;
}

function intercambiar(n, otro) {
  const g = borradorDeGrupos();
  const [desde, hacia] = g.A.includes(n) ? ['A', 'B'] : ['B', 'A'];
  g[desde][g[desde].indexOf(n)] = otro;
  g[hacia][g[hacia].indexOf(otro)] = n;
  pintarGrupos();
}

function listaDeGrupo(letra, ns, editable) {
  const otros = borradorDeGrupos()[letra === 'A' ? 'B' : 'A'];
  const medias = ns.map((n) => parejaPorN(n).media).filter(Number.isFinite);
  const filas = ns.map((n, i) => {
    const p = parejaPorN(n);
    const cambio = editable ? el('select', { class: 'vt-select', 'aria-label': 'Cambiar con', onchange: (ev) => intercambiar(n, Number(ev.target.value)) },
      el('option', { value: '', texto: 'Cambiar con…' }), otros.map((o) => el('option', { value: String(o), texto: nombresDePareja(parejaPorN(o)) }))) : null;
    return el('tr', {}, el('td', { class: 'vt-num', texto: `${letra}${i + 1}` }), el('td', { texto: nombresDePareja(p) }),
      el('td', { class: 'vt-num', texto: Number.isFinite(p.media) ? String(Math.round(p.media)) : '—' }), editable ? el('td', {}, cambio) : null);
  });
  return el('div', {}, el('h4', { class: 'apo__sub', texto: `Grupo ${letra}${medias.length === ns.length && ns.length ? ' · media ' + Math.round(medias.reduce((s, x) => s + x, 0) / medias.length) : ''}` }),
    el('div', { class: 'vt-table-wrap' }, el('table', { class: 'vt-table apo__tabla' }, el('tbody', {}, filas))));
}

function pintarGrupos() {
  const d = estado.datos;
  const caja = vaciar('grupos');
  caja.hidden = !d.parejasConfirmadas || d.estado === 'clasificatoria' || d.permitidas.includes('resultado');
  if (caja.hidden) return;
  const editable = puede('grupos') && d.grupos.A.length > 0;
  const g = editable ? borradorDeGrupos() : d.grupos;
  caja.append(titulo('Grupos'));
  if (puede('grupos')) {
    caja.append(el('div', { class: 'vt-row' },
      botonPeque('Equilibrados por rating', () => generar('generarGrupos', 'equilibrado'), 'vt-btn--ghost'),
      botonPeque('Sorteo', () => generar('generarGrupos', 'aleatorio'), 'vt-btn--ghost')));
  }
  if (!g.A.length) { caja.append(el('p', { class: 'vt-vacio', texto: 'Todavía no hay grupos: hazlos con «Equilibrados por rating» o «Sorteo».' })); return; }
  caja.append(el('div', { class: 'apo__grupos vt-mt-sm' }, listaDeGrupo('A', g.A, editable), listaDeGrupo('B', g.B, editable)),
    el('p', { class: 'vt-small vt-mt-sm', texto: 'El número dentro del grupo solo decide el calendario: en la primera jornada A1 juega contra B1, A2 contra B2…' }));
  const cambiado = editable && JSON.stringify(g) !== JSON.stringify(d.grupos);
  if (cambiado) {
    caja.append(el('div', { class: 'vt-acciones' }, el('button', { type: 'button', class: 'vt-btn',
      onclick: async () => { if (await escribir('guardarGrupos', { grupos: borradorDeGrupos() })) { window.vtToast('Grupos guardados'); await recargar(); } } }, icono('save'), 'Guardar grupos')));
  }
}

// --- Empezar y cancelar --------------------------------------------------------

async function empezar() {
  const d = estado.datos;
  const si = await vtDialogo.confirmar({
    titulo: '¿Empezar el torneo?',
    texto: `Se crean las ${d.config.jornadas} jornadas de la fase de grupos y las parejas y los grupos ya no se pueden cambiar.`,
    aceptar: 'Empezar'
  });
  if (si && await escribir('iniciar')) { window.vtToast('Torneo en marcha'); await recargar(); }
}

async function cancelar() {
  const si = await vtDialogo.confirmar({
    titulo: '¿Cancelar el torneo?',
    texto: 'Se queda como cancelado y ya no se puede tocar. Los resultados apuntados se conservan. Para borrarlo del todo está «Borrar torneo» en la administración de la portada.',
    aceptar: 'Cancelar el torneo', peligro: true
  });
  if (si && await escribir('cancelar')) { window.vtToast('Torneo cancelado'); await recargar(); }
}

function pintarEmpezar() {
  const d = estado.datos;
  const caja = vaciar('empezar');
  caja.hidden = !puede('cancelar');
  if (caja.hidden) return;
  if (puede('configurar')) {
    caja.append(titulo('Empezar'));
    if (d.problemas.length) caja.append(el('p', { class: 'vt-muted', texto: 'Antes de empezar: ' + d.problemas[0].charAt(0).toLowerCase() + d.problemas[0].slice(1) }));
    caja.append(el('div', { class: 'vt-acciones' },
      el('button', { type: 'button', class: 'vt-btn', disabled: puede('iniciar') ? null : 'disabled', onclick: empezar }, icono('sports_tennis'), 'Empezar el torneo')));
  }
  caja.append(el('div', { class: 'vt-acciones' }, el('button', { type: 'button', class: 'vt-btn vt-btn--danger vt-btn--sm', onclick: cancelar }, 'Cancelar el torneo')));
}

// Empezado el torneo, la preparacion ya no se toca y lo que importa es la
// clasificacion: estas cuatro tarjetas se van y las parejas se leen en los
// grupos y el cuadro.
const PREPARANDO = ['borrador', 'inscripciones', 'parejas', 'preparado'];

function pintarPreparacion() {
  if (!PREPARANDO.includes(estado.datos.estado)) {
    for (const id of ['participantes', 'parejas', 'grupos', 'empezar']) vaciar(id).hidden = true;
    return;
  }
  pintarParticipantes();
  pintarParejas();
  pintarGrupos();
  pintarEmpezar();
}
