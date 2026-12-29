// El formulario de convocar un partido, que es tambien el de editarlo:
// `/partido-nuevo?id=N` carga el partido y guarda con `editar` en vez de con
// `crear`. Son los mismos campos y las mismas reglas, asi que son una
// pantalla y no dos.
//
// Al guardar se va a /partido?id=N, que es la pantalla desde la que se
// comparte: convocar y mandarlo al grupo son el mismo gesto.
const $ = (id) => document.getElementById(id);
const parametros = new URLSearchParams(location.search);
const editando = Number(parametros.get('id')) || null;
// De donde se vino: al guardar pasa a /partido, para que su «Atrás» siga
// llevando a la lista de la que se salio, con su filtro.
const regreso = window.vtVolver.poner(document.querySelector('.vt-volver'));

// La misma regla que el servidor, con el mismo numero y el mismo mensaje. El
// que manda es el servidor: esta pagina es estatica y se puede descargar.
const MARGEN_MINUTOS = 15;
const AVISO_RESERVA_MINUTOS = 48 * 60 + 30;

// Las pistas se reservan por hora en punto, asi que la hora de inicio es una
// lista cerrada y no un reloj. Y la lista es la del horario de las pistas de
// ese dia (front/comun/vt-horario.js: de lunes a sabado de 8:00 a 22:00, el
// domingo de 9:00 a 19:00), hasta la ultima hora en la que cabe un partido de
// una hora; uno de dos que no quepa lo para problemaDeCliente. Hasta el
// 2026-12-07 era de 7:00 a 23:00 todos los dias.
//
// El servidor exige lo mismo (horaPermitida en api/partidos.js), asi que esta
// lista no es una comodidad de la pagina: es la regla, escrita dos veces
// porque la pagina es estatica.
// El horario con el que se guardo el partido que se edita
// ({ fecha, hora, duracion }): si no se toca, se conserva aunque no quepa, y
// el servidor tambien lo acepta.
let guardado = null;

// Al cambiar el dia se rehace la lista y se queda la hora elegida si existe
// ese dia; si no, la ultima del dia (el domingo cierra a las 19:00 y las
// 19:00 de por defecto no estan).
function pintarHoras(actual) {
  const fecha = $('fecha').value || window.vtHorario.hoy();
  const horas = window.vtHorario.horas(fecha, 0, 60);
  // Un partido viejo a una hora que ya no esta en la lista conserva la suya
  // en su dia: editar el nivel no puede moverle la hora por la espalda.
  if (guardado && guardado.fecha === fecha && !horas.includes(guardado.hora)) horas.push(guardado.hora);
  horas.sort();
  $('hora').innerHTML = horas.map((h) => `<option value="${h}">${h}</option>`).join('');
  const elegida = horas.includes(actual) ? actual : horas.includes('19:00') ? '19:00' : horas[horas.length - 1];
  $('hora').value = elegida || '';
  window.vtControles?.actualizar($('hora'));
}

// Las casillas de nivel. «Todos» no es un nivel mas: es la ausencia de
// filtro, y por eso esconde las otras cuatro en vez de marcarlas. Al
// servidor se le manda una lista vacia, que guarda NULL.
function pintarNiveles(lista) {
  $('niveles').innerHTML = lista.map((n) => `
    <label class="vt-casilla">
      <input type="checkbox" class="nivel__casilla" value="${n.clave}">
      <span>${n.nombre}</span>
    </label>`).join('');
}

function nivelesMarcados() {
  if ($('todosLosNiveles').checked) return [];
  return [...document.querySelectorAll('.nivel__casilla:checked')].map((c) => c.value);
}

function marcarNiveles(niveles) {
  const algunos = Array.isArray(niveles) && niveles.length > 0;
  $('todosLosNiveles').checked = !algunos;
  $('niveles').hidden = !algunos;
  for (const c of document.querySelectorAll('.nivel__casilla')) {
    c.checked = algunos && niveles.includes(c.value);
  }
}

// Ranking o amistoso, con los tipos que manda el servidor. El primero va
// marcado: es el de por defecto y el de todos los partidos de antes.
// Debajo, lo que de verdad cambia: un amistoso no cuenta para el ranking, y
// su resultado, si se apunta, se queda en los amistosos (fase 4).
const NOTA_TIPO = {
  ranking: 'Al terminar se mete el resultado.',
  amistoso: 'No cuenta para el ranking. Al terminar, si queréis, apuntáis cómo quedó.'
};

function pintarTipos(lista) {
  $('tipos').innerHTML = (lista || []).map((t, i) => `
    <input type="radio" name="tipo" id="tipo-${t.clave}" value="${t.clave}"${i === 0 ? ' checked' : ''}>
    <label class="vt-segmentos__opcion" for="tipo-${t.clave}"><span class="ms ms--sm notranslate" translate="no" aria-hidden="true">${window.vtPartido.iconoDeTipo(t.clave)}</span>${t.nombre}</label>`).join('');
  repintarNotaTipo();
}

const tipoMarcado = () => {
  const marcado = document.querySelector('input[name=tipo]:checked');
  return marcado ? marcado.value : null;
};

function repintarNotaTipo() {
  $('tipoNota').textContent = NOTA_TIPO[tipoMarcado()] || '';
}

function marcarTipo(tipo) {
  const radio = document.querySelector(`input[name=tipo][value="${tipo}"]`);
  if (radio) radio.checked = true;
  repintarNotaTipo();
}

function pintarSedes(sedes) {
  $('sede').innerHTML = sedes.lista
    .map((s) => `<option value="${s.clave}">${s.pistas ? `${s.nombre} · ${s.pistas}` : s.nombre}</option>`)
    .join('');
  $('sede').value = sedes.porDefecto;
}

const relojMadrid = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function desfaseMadrid(instante) {
  const partes = Object.fromEntries(relojMadrid.formatToParts(instante).map(({ type, value }) => [type, value]));
  const horaUtc = Date.UTC(partes.year, partes.month - 1, partes.day, partes.hour, partes.minute);
  return horaUtc - instante;
}

function empiezaEn() {
  if (!$('fecha').value || !$('hora').value) return null;
  const nominal = Date.parse(`${$('fecha').value}T${$('hora').value}Z`);
  if (!Number.isFinite(nominal)) return null;
  const aproximado = nominal - desfaseMadrid(nominal);
  return new Date(nominal - desfaseMadrid(aproximado));
}

// El aviso de «la reserva ya esta abierta» sale cuando de verdad lo va a
// estar, no siempre: si se ensenara en todos los partidos dejaria de
// significar nada.
function repintarAvisoReserva() {
  const cuando = empiezaEn();
  const faltan = cuando ? (cuando.getTime() - Date.now()) / 60000 : Infinity;
  $('avisoReserva').hidden = !(faltan < AVISO_RESERVA_MINUTOS && faltan > 0);
}

function mostrarError(texto) {
  $('errorTexto').textContent = texto;
  $('error').hidden = !texto;
}

function datosDelFormulario() {
  const marcado = document.querySelector('input[name=duracion]:checked');
  return {
    fecha: $('fecha').value,
    hora: $('hora').value,
    duracion: Number(marcado ? marcado.value : 60),
    sede: $('sede').value,
    sedeLibre: $('sedeLibre').value.trim(),
    niveles: nivelesMarcados(),
    tipo: tipoMarcado()
  };
}

function problemaDeCliente(datos) {
  if (!datos.fecha || !datos.hora) return 'Pon el día y la hora.';
  const sinTocar = guardado && datos.fecha === guardado.fecha && datos.hora === guardado.hora && datos.duracion === guardado.duracion;
  if (!sinTocar && !window.vtHorario.cabe(datos.fecha, datos.hora, datos.duracion)) {
    return `El partido tiene que caber entero en el horario de las pistas: ${window.vtHorario.dice(datos.fecha)}.`;
  }
  const cuando = empiezaEn();
  if (!cuando || Number.isNaN(cuando.getTime())) return 'Esa fecha no existe.';
  if (cuando.getTime() < Date.now() + MARGEN_MINUTOS * 60000) {
    return `Ese partido ya ha empezado o empieza en nada: pon al menos ${MARGEN_MINUTOS} minutos de margen.`;
  }
  if (datos.sede === 'otro' && datos.sedeLibre.length < 2) return 'Escribe dónde se juega.';
  // Destildar «todos» y no marcar ninguno no es «ningún nivel»: es no haber
  // terminado de elegir. Se dice, en vez de guardar un partido al que no
  // puede venir nadie.
  if (!$('todosLosNiveles').checked && !datos.niveles.length) {
    return 'Marca qué niveles pueden venir, o deja «Todos los niveles».';
  }
  return null;
}

// Los jugadores al editar: los apuntados menos yo (para irme esta
// «Borrarme»), cada uno como chip con su ✕. Quitar uno solo lo aparta de la
// lista; se le saca y se avisa al guardar la edición.
let jugadores = [];
let aQuitar = [];
let partidoEditado = null;

function pintarJugadores() {
  const quedan = jugadores.filter((j) => !aQuitar.includes(j.id));
  const escapar = window.vtPartido.escapar;
  const sinNadie = !estoyDentro
    ? 'Al guardar quitaremos a todos y, como no quedará nadie que lo organice, el partido se cancelará.'
    : 'Al guardar quitaremos a todos y se lo diremos.';
  $('jugadores').innerHTML = quedan.map((j) => `
    <button type="button" class="vt-chip vt-chip--quitar" data-quitar="${j.id}" aria-label="Quitar a ${escapar(j.nombre)}">
      ${escapar(j.nombre)}<span class="ms ms--sm notranslate" translate="no" aria-hidden="true">close</span>
    </button>`).join('');
  $('jugadoresNota').textContent = quedan.length
    ? 'Toca la ✕ de quien quieras quitar. No se quita hasta que guardes; si te equivocas, sal sin guardar.'
    : `${sinNadie} Si te has equivocado, sal sin guardar.`;
  if (partidoEditado.plazas.some((p) => p.invitadoId && !p.playerId)) {
    $('jugadoresNota').textContent += ' A un invitado se le quita desde el partido, en «Quitar a alguien».';
  }
  $('campoJugadores').hidden = !jugadores.length;
}

// Si estoy dentro, quitando a todos los demas el partido no se queda vacio.
let estoyDentro = true;

function prepararJugadores(datos) {
  if (!datos.puedoQuitar) return;
  partidoEditado = datos.partido;
  estoyDentro = Boolean(datos.partido.estoyDentro);
  jugadores = datos.partido.plazas
    .filter((p) => p.playerId && p.playerId !== datos.yo)
    .map((p) => ({ id: p.playerId, nombre: p.nombre }));
  pintarJugadores();
}

// La ✕ pregunta antes de apartar (lo pidio Silvia: faltaba aceptar o volver).
// Si con el cambia el partido, dice ademas lo que pasara: organizara otro o se
// cancelara. Es el mismo texto que en /partido.
async function apartar(id) {
  const j = jugadores.find((x) => x.id === id);
  if (!j) return;
  const cambia = window.vtPartido.alSalirTexto(partidoEditado, id, aQuitar);
  const texto = `Al guardar le quitamos del partido y se lo decimos.${cambia ? ` ${cambia}` : ''}`;
  if (!await window.vtPartido.confirmarQuitar(j.nombre, texto)) return;
  aQuitar.push(id);
  pintarJugadores();
}

// Al editar, lo normal es contarselo al grupo: «Guardar cambios y compartir»
// manda el partido como ha quedado (pedido al servidor DESPUES de guardar),
// encabezado por lo que cambio y a quien se quito.
// Al cambiar de tipo el partido se muda y su id cambia: `id` es el nuevo.
async function compartirEditado({ id, cambios, quitados }) {
  const u = await window.vtPartido.llamar(`uno&id=${id || editando}`);
  if (!u.ok) {
    await window.vtDialogo.avisar('El partido está guardado, pero no se pudo preparar el mensaje. Compártelo desde su pantalla.');
    return;
  }
  await window.vtCompartirPartido.compartir(u.datos.partido,
    { tipo: 'editado', por: u.datos.yoSoy, cambios, quitados });
}

function ocupado(si) {
  $('guardar').disabled = si;
}

async function guardar(compartir) {
  const datos = datosDelFormulario();
  const problema = problemaDeCliente(datos);
  if (problema) { mostrarError(problema); return; }
  mostrarError('');
  ocupado(true);
  const cuerpo = editando ? { ...datos, id: editando, quitar: aQuitar } : datos;
  const r = await window.vtPartido.llamar(editando ? 'editar' : 'crear', cuerpo);
  if (!r.ok) { ocupado(false); mostrarError(r.mensaje); return; }
  if (r.datos.cancelado) {
    await window.vtDialogo.avisar('Como no quedaba nadie que lo organizara, el partido se ha cancelado.');
    window.vtCargando.ir(regreso, true);
    return;
  }
  if (editando && compartir) await compartirEditado(r.datos);
  // Este formulario ya no vale: fuera del historial, para que el gesto de
  // volver lleve a la pantalla de antes y no a el.
  window.vtCargando.ir(`/partido?id=${r.datos.id || editando}&volver=${encodeURIComponent(regreso)}`, true);
}

// Al editar, los campos llegan con lo que hay guardado. La fecha y la hora
// se sacan en hora peninsular y no en la del navegador: un movil con el reloj
// en otra zona moveria el partido por el hecho de abrir el formulario.
function rellenarCon(partido) {
  const opciones = { timeZone: 'Europe/Madrid' };
  const d = new Date(partido.empieza);
  // en-CA da la fecha como YYYY-MM-DD y en-GB la hora como HH:MM en 24 h,
  // que es justo lo que piden <input type=date> y <input type=time>.
  $('fecha').value = d.toLocaleDateString('en-CA', opciones);
  window.vtControles?.actualizar($('fecha'));
  const hora = d.toLocaleTimeString('en-GB', { ...opciones, hour: '2-digit', minute: '2-digit', hour12: false });
  guardado = { fecha: $('fecha').value, hora, duracion: Number(partido.duracion) };
  pintarHoras(hora);
  document.querySelector(`input[name=duracion][value="${partido.duracion}"]`).checked = true;
  $('sede').value = partido.sede;
  window.vtControles?.actualizar($('sede'));
  $('sedeLibre').value = partido.sede === 'otro' ? partido.sedeNombre : '';
  mostrarSedeLibre();
  marcarNiveles(partido.niveles);
  marcarTipo(partido.tipo);
}

function modoEdicion() {
  document.title = 'Editar partido';
  $('titulo').textContent = 'Editar partido';
  $('subtitulo').textContent = '';
  $('guardar').classList.add('vt-btn--whatsapp');
  $('guardarIcono').textContent = 'share';
  $('guardarTexto').textContent = window.vtCompartirPartido.etiqueta('Guardar cambios');
  $('pieNota').hidden = true;
}

async function cargar() {
  if (editando) modoEdicion();
  const r = await window.vtPartido.llamar(editando ? `uno&id=${editando}` : 'mios');
  if (!r.ok) throw r;
  if (editando && !r.datos.puedoQuitar) throw { mensaje: 'Este partido ya no lo puedes editar.', status: 403 };
  pintarSedes(r.datos.sedes);
  pintarNiveles(r.datos.niveles);
  pintarTipos(r.datos.tipos);
  pintarHoras(null);
  if (editando) {
    $('subtitulo').textContent = 'Avisaremos a los apuntados y a quien espere plaza';
    rellenarCon(r.datos.partido);
    prepararJugadores(r.datos);
  }
  repintarAvisoReserva();
}

function mostrarSedeLibre() {
  $('campoSedeLibre').hidden = $('sede').value !== 'otro';
}

$('sede').addEventListener('change', mostrarSedeLibre);
$('tipos').addEventListener('change', repintarNotaTipo);
$('fecha').addEventListener('change', () => { pintarHoras($('hora').value); repintarAvisoReserva(); });
$('hora').addEventListener('change', repintarAvisoReserva);
$('todosLosNiveles').addEventListener('change', () => {
  $('niveles').hidden = $('todosLosNiveles').checked;
});
// Enviar el formulario es el boton principal: al crear, crear; al editar,
// guardar y compartir, siempre (ver el comentario del boton en el HTML).
$('form').addEventListener('submit', (ev) => { ev.preventDefault(); guardar(Boolean(editando)); });
$('jugadores').addEventListener('click', (ev) => {
  const chip = ev.target.closest('[data-quitar]');
  if (chip) apartar(Number(chip.dataset.quitar));
});

window.vtCargando.arranque(() => window.vtCargando.formulario($('form'), cargar), editando ? 'Cargando el partido' : 'Preparando');
