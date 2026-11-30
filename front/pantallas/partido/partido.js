// La pantalla del enlace: un partido y nada mas.
//
// Es a donde lleva el enlace que sale por WhatsApp y a donde lleva cada aviso
// y cada push. Quien aterriza aqui puede no tener ni idea de que es esto, asi
// que la pantalla se explica sola y ofrece una sola cosa que hacer.
//
// La idea entera esta en dos botones:
//
//   - Si hay hueco y no estas dentro, tu nombre aparece YA puesto en la
//     primera plaza libre, marcado «sin guardar», y el boton es «Guardar y
//     compartir en WhatsApp». Eso no es inventarse un dato: no se ensena
//     como lo que hay, se ensena como lo que va a haber si pulsas.
//   - Si ya estas dentro, puedes «Borrarte y avisar al grupo», que publica el
//     mensaje actualizado, ya sin ti y con la plaza libre.
//
// En los dos casos manda el servidor y WhatsApp va despues: si el servidor
// dice que no, no se abre nada. Mandar al grupo un mensaje diciendo que vas
// cuando no te han apuntado es justo lo que no puede pasar.
const $ = (id) => document.getElementById(id);
const parametros = new URLSearchParams(location.search);
const idPartido = Number(parametros.get('id')) || 0;

let partido = null;
let yo = { id: null, nombre: '' };

const volver = () => {
  const pedido = parametros.get('volver') || '';
  return /^\/(?!\/)/.test(pedido) ? pedido : '/partidos';
};

function nota(texto, esError) {
  $('notaTexto').textContent = texto || '';
  $('nota').hidden = !texto;
  $('nota').classList.toggle('vt-nota-aviso--error', Boolean(esError));
}

// El puesto en el que se propone meterme. Lo calcula el servidor con mi lado
// de pista (`propuesto` en la respuesta de `uno`), que es la misma regla con
// la que luego me da la plaza: elegirlo aqui, el hueco mas bajo, ponia a
// quien juega al reves en un sitio y el servidor le metia en otro.
// Null si no hay hueco o si ya estoy dentro.
let propuesto = null;
// Si puedo quitar a otros: lo dice el servidor con la misma regla que aplica
// al hacerlo (quien lo creo o un administrador).
let puedoQuitar = false;

function puestoPropuesto() {
  if (!partido || partido.estoyDentro || partido.cancelado || partido.jugado) return null;
  return propuesto;
}

const boton = (clase, accion, icono, texto) =>
  `<button type="button" class="vt-btn ${clase} vt-btn--ancho" data-accion="${accion}">`
  + (icono ? `<span class="ms ms--sm notranslate" translate="no" aria-hidden="true">${icono}</span>` : '')
  + `${texto}</button>`;

const menor = (accion, texto) =>
  `<button type="button" class="vt-enlace-accion" data-accion="${accion}">${texto}</button>`;

// Las dos listas de este panel —a quien apuntar y a quien quitar— van con el
// buscador de /submit-result (front/comun/vt-combo.js). Un <select> a pelo
// abre en el movil la lista nativa del sistema, que se sale del diseno.
//
// vt-combo ensena como nombre el valor de cada <option>, asi que el id del
// jugador va aparte, en data-id. Dos nombres no pueden chocar: players.name
// es unico. El <select> lleva la clase de un campo de texto porque vt-combo
// se la copia al campo que pinta; con vt-select saldria la flecha del
// desplegable junto a la lupa.
//
// Un <div> y no un <label> alrededor: dentro de un <label>, el clic en un
// nombre de la lista rebota al campo de texto y la vuelve a abrir.
function panelElegir({ pregunta, idSelect, personas, confirmar, textoBoton }) {
  const escapar = window.vtPartido.escapar;
  const opciones = personas
    .map((p) => `<option value="${escapar(p.nombre)}" data-id="${p.id}">${escapar(p.nombre)}</option>`).join('');
  $('incorporar').innerHTML = `
    <div class="vt-field">
      <label for="${idSelect}Campo">${pregunta}</label>
      <select class="vt-input" id="${idSelect}"><option value="">Escribe un nombre</option>${opciones}</select>
    </div>
    <div class="vt-partido__acciones">
      <button type="button" class="vt-btn" data-accion="${confirmar}">${textoBoton}</button>
      <button type="button" class="vt-btn vt-btn--ghost" data-accion="cerrar-incorporar">Cancelar</button>
    </div>`;
  $('incorporar').hidden = false;
  const combo = window.vtCombo.montar($(idSelect));
  $('incorporar').querySelector('.vt-combo__campo').id = `${idSelect}Campo`;
  combo.abrir();
}

// Lo elegido en el buscador. Si aun no hay nadie, null, y el foco vuelve al
// campo, que abre la lista: pulsar el boton sin elegir no hace otra cosa.
function elegido(idSelect) {
  const sel = $(idSelect);
  if (!sel) return null;
  const opcion = sel.options[sel.selectedIndex];
  if (!opcion || !opcion.value) { sel.focus(); return null; }
  return { id: Number(opcion.dataset.id), nombre: opcion.value };
}

// El organizador puede meter a quien ya ha quedado con el. La lista la da el
// servidor y solo a el: activos, con cuenta y que no esten ya dentro.
//
// Una lista en la pantalla y no un `prompt`: el navegador de una PWA
// instalada puede no ensenarlo, y pedir «escribe el numero» en un movil es
// una forma rara de elegir a una persona.
async function abrirIncorporar() {
  const r = await window.vtPartido.llamar(`a-quien-apuntar&id=${idPartido}`);
  if (!r.ok) { nota(r.mensaje, true); return; }
  if (!r.datos.jugadores.length) { nota('No queda nadie a quien apuntar.', true); return; }
  panelElegir({
    pregunta: '¿A quién apuntas?', idSelect: 'aQuien', personas: r.datos.jugadores,
    confirmar: 'confirmar-incorporar', textoBoton: 'Apuntar y avisarle'
  });
}

async function confirmarIncorporar() {
  const quien = elegido('aQuien');
  if (!quien) return;
  const r = await window.vtPartido.llamar('apuntar-a', { id: idPartido, playerId: quien.id });
  $('incorporar').hidden = true;
  await recargar();
  if (!r.ok) { nota(r.mensaje, true); return; }
  window.vtToast(`${quien.nombre} apuntado. Se lo decimos.`);
}

// Quien creo el partido y los administradores pueden quitar a alguien. A
// quien: a cualquiera de los apuntados, yo incluido, que quitarse uno mismo
// siempre se puede y el servidor lo trata como una baja. La lista sale de
// las plazas que ya estan pintadas; si entre tanto se ha ido, el servidor lo
// dice y la recarga lo ensena. Va en el mismo panel que «Apuntar a
// alguien»: nunca estan abiertos los dos a la vez.
function aQuienQuitar() {
  if (!puedoQuitar || partido.cancelado || partido.jugado) return [];
  return partido.plazas.filter((p) => p.playerId);
}

function abrirQuitar() {
  const personas = aQuienQuitar().map((p) => ({
    id: p.playerId, nombre: p.playerId === yo.id ? `${p.nombre} (tú)` : p.nombre
  }));
  panelElegir({
    pregunta: '¿A quién quitas del partido?', idSelect: 'aQuitar', personas,
    confirmar: 'confirmar-quitar', textoBoton: 'Quitar y avisarle'
  });
}

async function confirmarQuitar() {
  const quien = elegido('aQuitar');
  if (!quien) return;
  const soyYo = quien.id === yo.id;
  const r = await window.vtPartido.llamar('sacar', { id: idPartido, playerId: quien.id });
  $('incorporar').hidden = true;
  await recargar();
  if (!r.ok) { nota(r.mensaje, true); return; }
  window.vtToast(soyYo ? 'Te has borrado.' : `${quien.nombre} ya no está en el partido. Se lo decimos.`);
}

const enlaceQuitar = () => (aQuienQuitar().length ? menor('quitar', 'Quitar a alguien') : '');

function pintarAcciones() {
  pintarBotones();
  $('menores').insertAdjacentHTML('beforeend', enlaceQuitar());
}

function pintarBotones() {
  const propuesto = puestoPropuesto();
  if (partido.cancelado) {
    $('acciones').innerHTML = '';
    $('menores').innerHTML = '';
    return;
  }
  if (propuesto) {
    $('acciones').innerHTML = boton('vt-btn--whatsapp', 'guardar-compartir', 'share', window.vtCompartirPartido.etiqueta('Guardar'));
    $('menores').innerHTML = menor('apuntarme', 'Apuntarme sin compartir');
    return;
  }
  if (partido.estoyDentro) {
    $('acciones').innerHTML = boton('vt-btn--whatsapp', 'compartir', 'share', window.vtCompartirPartido.etiqueta())
      + (partido.soyElCreador && partido.libres > 0
        ? boton('vt-btn--ghost', 'incorporar', 'person_add', 'Apuntar a alguien')
        : '')
      + boton('vt-btn--ghost', 'borrarme-avisar', '', 'Borrarme y avisar al grupo');
    $('menores').innerHTML = menor('borrarme', 'Borrarme sin avisar');
    return;
  }
  // Completo y fuera: lo unico que queda es esperar o pasar el mensaje.
  $('acciones').innerHTML = boton('vt-btn--whatsapp', 'compartir', 'share', window.vtCompartirPartido.etiqueta());
  $('menores').innerHTML = partido.enEspera
    ? menor('no-esperarme', 'Salir de la lista de espera')
    : menor('esperarme', 'Avísame si queda plaza');
}

function pintar() {
  $('tarjeta').innerHTML = window.vtPartido.cuerpo(partido, {
    miId: yo.id, rejilla: true, propuestaEn: puestoPropuesto(), yoSoy: yo.nombre,
    // Los huecos se pueden pulsar solo si ya estoy dentro: moverse es cambiar
    // de sitio, no entrar. Si no estoy, el boton de apuntarme es el camino.
    puedoMoverme: partido.estoyDentro && !partido.cancelado && !partido.jugado
  });
  pintarAcciones();
  if (partido.cancelado) nota('Este partido se canceló.');
  else if (partido.enEspera && !partido.estoyDentro) nota('Te avisamos si queda plaza. No estás apuntado.');
  else nota('');
}

async function recargar() {
  const r = await window.vtPartido.llamar(`uno&id=${idPartido}`);
  if (!r.ok) {
    $('tarjeta').innerHTML = `<p style="text-align:center;color:var(--vt-muted);margin:0">${window.vtPartido.escapar(r.mensaje)}</p>`;
    $('acciones').innerHTML = '';
    $('menores').innerHTML = '';
    return false;
  }
  partido = r.datos.partido;
  propuesto = r.datos.propuesto || null;
  puedoQuitar = Boolean(r.datos.puedoQuitar);
  yo = { id: r.datos.yo, nombre: r.datos.yoSoy || 'Tú' };
  pintar();
  return true;
}

// Toma la plaza. Devuelve true solo si el servidor la dio: de eso depende que
// se abra WhatsApp o no.
async function apuntar() {
  const r = await window.vtPartido.llamar('apuntarme', { id: idPartido });
  if (!r.ok) {
    await recargar();
    nota(r.mensaje, true);
    return false;
  }
  return true;
}

async function soltar() {
  const r = await window.vtPartido.llamar('borrarme', { id: idPartido });
  if (!r.ok) {
    await recargar();
    nota(r.mensaje, true);
    return false;
  }
  return true;
}

// Siempre se comparte el partido que acaba de devolver el servidor, nunca el
// que esta pintado: entre pintar y pulsar pueden haber entrado dos personas.
//
// `aviso` es la primera linea del mensaje —«Se ha apuntado X, ya sois 3»— y
// solo la ponen las dos acciones que acaban de cambiar algo. Compartir a
// secas no la lleva: ahi no se ha movido nadie y decirlo seria mentir.
async function compartirLoQueHay(aviso) {
  const r = await window.vtPartido.llamar(`uno&id=${idPartido}`);
  if (!r.ok) { nota(r.mensaje, true); return; }
  await window.vtCompartirPartido.compartir(r.datos.partido, aviso);
}

const ACCIONES = {
  compartir: compartirLoQueHay,
  incorporar: abrirIncorporar,
  'confirmar-incorporar': confirmarIncorporar,
  'cerrar-incorporar': () => { document.getElementById('incorporar').hidden = true; },
  quitar: abrirQuitar,
  'confirmar-quitar': confirmarQuitar,
  'guardar-compartir': async () => {
    if (!await apuntar()) return;
    await recargar();
    await compartirLoQueHay({ tipo: 'alta', nombre: yo.nombre });
  },
  apuntarme: async () => {
    if (await apuntar()) { await recargar(); window.vtToast('Apuntado.'); }
  },
  'borrarme-avisar': async () => {
    const quien = yo.nombre;
    if (!await soltar()) return;
    await recargar();
    await compartirLoQueHay({ tipo: 'baja', nombre: quien });
  },
  borrarme: async () => {
    if (await soltar()) { await recargar(); window.vtToast('Te has borrado.'); }
  },
  esperarme: async () => {
    const r = await window.vtPartido.llamar('esperarme', { id: idPartido });
    if (!r.ok) { nota(r.mensaje, true); return; }
    await recargar();
  },
  'no-esperarme': async () => {
    await window.vtPartido.llamar('no-esperarme', { id: idPartido });
    await recargar();
  },
  // Cambiarme de hueco. No avisa al grupo ni abre WhatsApp: no cambia quien
  // juega. Si otro ha pillado ese sitio entre pintar y pulsar, el servidor
  // dice que no y la recarga enseña la tarjeta como esta de verdad.
  moverme: async (boton) => {
    const puesto = Number(boton.dataset.puesto);
    const r = await window.vtPartido.llamar('moverme', { id: idPartido, puesto });
    await recargar();
    if (!r.ok) nota(r.mensaje, true);
  }
};

document.body.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-accion]');
  if (!b) return;
  const fn = ACCIONES[b.dataset.accion];
  if (fn) fn(b);
});

// A esta pantalla se entra desde WhatsApp o desde un push, sin historia, asi
// que `history.back()` no vale: el boton de atras lleva a `?volver=` si lo
// hay y, si no, a la lista.
$('atras').addEventListener('click', () => { window.location = volver(); });
$('atrasTexto').textContent = volver() === '/partidos' ? 'Mis partidos' : 'Volver';

window.vtCargando.arranque(recargar, 'Cargando el partido');
