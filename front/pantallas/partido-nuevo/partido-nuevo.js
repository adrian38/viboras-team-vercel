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

// La misma regla que el servidor, con el mismo numero y el mismo mensaje. El
// que manda es el servidor: esta pagina es estatica y se puede descargar.
const MARGEN_MINUTOS = 15;
const AVISO_RESERVA_MINUTOS = 48 * 60 + 30;

// Las pistas se reservan por hora en punto, asi que la hora de inicio es una
// lista cerrada y no un reloj. De 7:00 a 23:00: no es una franja inventada
// por horario de nadie, es sencillamente el dia, y lo que no cabe fuera de
// ahi tampoco se juega.
//
// El servidor exige lo mismo (`:00`), asi que esta lista no es una comodidad
// de la pagina: es la regla, escrita dos veces porque la pagina es estatica.
const PRIMERA_HORA = 7;
const ULTIMA_HORA = 23;

const comoHora = (n) => `${String(n).padStart(2, '0')}:00`;

function pintarHoras(actual) {
  const horas = [];
  for (let h = PRIMERA_HORA; h <= ULTIMA_HORA; h += 1) horas.push(comoHora(h));
  // Un partido viejo a una hora que ya no esta en la lista conserva la suya:
  // editar el nivel no puede moverle la hora por la espalda.
  if (actual && !horas.includes(actual)) horas.push(actual);
  horas.sort();
  $('hora').innerHTML = horas.map((h) => `<option value="${h}">${h}</option>`).join('');
  $('hora').value = actual && horas.includes(actual) ? actual : comoHora(19);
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
// Debajo, lo que de verdad cambia: de un amistoso no se sube el resultado.
const NOTA_TIPO = {
  ranking: 'Al terminar se mete el resultado.',
  amistoso: 'De un amistoso no se sube el resultado.'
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
    .map((s) => `<option value="${s.clave}">${s.pistas ? `${s.nombre} — ${s.pistas}` : s.nombre}</option>`)
    .join('');
  $('sede').value = sedes.porDefecto;
}

const empiezaEn = () => {
  if (!$('fecha').value || !$('hora').value) return null;
  return new Date(`${$('fecha').value}T${$('hora').value}`);
};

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
// lista; se le saca al guardar, con `sacar`, que avisa al quitado y a los
// demas. Para cuando se apunta a alguien por error y se ve despues.
let jugadores = [];
let aQuitar = [];

function pintarJugadores() {
  const quedan = jugadores.filter((j) => !aQuitar.includes(j.id));
  const escapar = window.vtPartido.escapar;
  const sinNadie = !estoyDentro
    ? 'Al guardar quitaremos a todos y, como no quedará nadie, el partido se cancelará.'
    : 'Al guardar quitaremos a todos y se lo diremos.';
  $('jugadores').innerHTML = quedan.map((j) => `
    <button type="button" class="vt-chip vt-chip--quitar" data-quitar="${j.id}" aria-label="Quitar a ${escapar(j.nombre)}">
      ${escapar(j.nombre)}<span class="ms ms--sm notranslate" translate="no" aria-hidden="true">close</span>
    </button>`).join('');
  $('jugadoresNota').textContent = quedan.length
    ? 'Toca la ✕ de quien quieras quitar. No se quita hasta que guardes; si te equivocas, sal sin guardar.'
    : `${sinNadie} Si te has equivocado, sal sin guardar.`;
  $('campoJugadores').hidden = !jugadores.length;
}

// Si estoy dentro, quitando a todos los demas el partido no se queda vacio.
let estoyDentro = true;

function prepararJugadores(datos) {
  if (!datos.puedoQuitar) return;
  estoyDentro = Boolean(datos.partido.estoyDentro);
  jugadores = datos.partido.plazas
    .filter((p) => p.playerId && p.playerId !== datos.yo)
    .map((p) => ({ id: p.playerId, nombre: p.nombre, organiza: p.playerId === datos.partido.creadorId }));
  pintarJugadores();
}

// La ✕ pregunta antes de apartar (lo pidio Silvia: faltaba aceptar o volver).
// A quien organiza se le dice ademas lo que pasara: organizara otro.
async function apartar(id) {
  const j = jugadores.find((x) => x.id === id);
  if (!j) return;
  const texto = j.organiza
    ? 'Es quien organiza: al guardar, organizará otro de los apuntados, elegido al azar. Se lo diremos.'
    : 'Al guardar le quitamos del partido y se lo decimos.';
  const si = await window.vtDialogo.confirmar({
    titulo: `¿Quitas a ${j.nombre}?`, texto, aceptar: 'Quitar', cancelar: 'Volver', peligro: true
  });
  if (!si) return;
  aQuitar.push(id);
  pintarJugadores();
}

// «Oti», «Oti y Dani», «Oti, Dani y Alvaro».
const juntar = (ns) => (ns.length < 2 ? ns[0] : `${ns.slice(0, -1).join(', ')} y ${ns[ns.length - 1]}`);

// Saca a los apartados antes de guardar el resto: asi un cambio de hora no
// choca con el partido de alguien que ya no va a estar. Devuelve el primer
// rechazo, o null. Los que salen se apuntan en `quitados`, para el mensaje.
let quitados = [];

// Si al sacar al ultimo el partido se queda vacio, el servidor lo cancela
// (`cancelado`): ya no hay nada que guardar, y se vuelve a «Mis partidos».
let seCancelo = false;

async function sacarApartados() {
  for (const id of [...aQuitar]) {
    const r = await window.vtPartido.llamar('sacar', { id: editando, playerId: id });
    if (!r.ok) return r.mensaje;
    const quien = jugadores.find((j) => j.id === id);
    if (quien) quitados.push(quien.nombre);
    aQuitar = aQuitar.filter((x) => x !== id);
    jugadores = jugadores.filter((j) => j.id !== id);
    if (r.datos.cancelado) { seCancelo = true; return null; }
  }
  return null;
}

// Lo que ya se hizo antes de un rechazo: las bajas no se deshacen, y la
// pantalla no puede dar a entender que no se ha guardado nada.
const yaQuitados = () => (quitados.length
  ? `Ya hemos quitado a ${juntar(quitados)}; lo demás no se ha guardado. ` : '');

// Al editar, lo normal es contarselo al grupo: «Guardar cambios y compartir»
// manda el partido como ha quedado (pedido al servidor DESPUES de guardar),
// encabezado por lo que cambio y a quien se quito.
async function compartirEditado(cambiosDichos) {
  const u = await window.vtPartido.llamar(`uno&id=${editando}`);
  if (!u.ok) return;
  await window.vtCompartirPartido.compartir(u.datos.partido,
    { tipo: 'editado', por: u.datos.yoSoy, cambios: cambiosDichos, quitados });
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
  const fallo = editando ? await sacarApartados() : null;
  if (fallo) { ocupado(false); pintarJugadores(); mostrarError(yaQuitados() + fallo); return; }
  if (seCancelo) {
    await window.vtDialogo.avisar('No queda nadie apuntado, así que el partido se ha cancelado.');
    window.location = '/partidos';
    return;
  }
  const cuerpo = editando ? { ...datos, id: editando } : datos;
  const r = await window.vtPartido.llamar(editando ? 'editar' : 'crear', cuerpo);
  if (!r.ok) { ocupado(false); pintarJugadores(); mostrarError(yaQuitados() + r.mensaje); return; }
  if (editando && compartir) await compartirEditado(r.datos.cambios || []);
  window.location = `/partido?id=${editando || r.datos.id}`;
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
  pintarHoras(d.toLocaleTimeString('en-GB', { ...opciones, hour: '2-digit', minute: '2-digit', hour12: false }));
  document.querySelector(`input[name=duracion][value="${partido.duracion}"]`).checked = true;
  $('sede').value = partido.sede;
  window.vtControles?.actualizar($('sede'));
  $('sedeLibre').value = partido.sede === 'otro' ? partido.sedeNombre : '';
  marcarNiveles(partido.niveles);
  marcarTipo(partido.tipo);
}

function modoEdicion() {
  document.title = 'Editar partido';
  $('titulo').textContent = 'Editar partido';
  $('subtitulo').textContent = 'Avisaremos a los que ya están apuntados';
  $('guardar').classList.add('vt-btn--whatsapp');
  $('guardarIcono').textContent = 'share';
  $('guardarTexto').textContent = window.vtCompartirPartido.etiqueta('Guardar cambios');
  $('pieNota').hidden = true;
}

async function cargar() {
  const r = await window.vtPartido.llamar(editando ? `uno&id=${editando}` : 'mios');
  if (!r.ok) { mostrarError(r.mensaje); return; }
  pintarSedes(r.datos.sedes);
  pintarNiveles(r.datos.niveles);
  pintarTipos(r.datos.tipos);
  pintarHoras(null);
  if (editando && r.datos.partido) {
    modoEdicion();
    rellenarCon(r.datos.partido);
    prepararJugadores(r.datos);
  }
  repintarAvisoReserva();
}

$('sede').addEventListener('change', () => {
  $('campoSedeLibre').hidden = $('sede').value !== 'otro';
});
$('tipos').addEventListener('change', repintarNotaTipo);
$('fecha').addEventListener('change', repintarAvisoReserva);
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

window.vtCargando.arranque(cargar, editando ? 'Cargando el partido' : 'Preparando');
