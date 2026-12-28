// La pagina del enlace para invitados de un amistoso: entra quien no tiene
// cuenta, dice su nombre y su nivel y se apunta. El nivel no filtra: es lo
// que el dice, y se ensena en su plaza.
//
// Lo que un invitado no puede hacer, a proposito (Adrian): borrarse, cambiar
// o borrar su contacto, ni recibir avisos. Para no ir, avisa a quien
// organiza; para su contacto, a un administrador. La cookie `vt_invitado` le
// reconoce mientras un administrador no le borre (api/_invitados.js).
//
// Un socio con sesion que abre el enlace va al partido de verdad.
const $ = (id) => document.getElementById(id);
const token = new URLSearchParams(location.search).get('t') || '';
let datos = null;

function nota(texto) {
  $('notaTexto').textContent = texto || '';
  $('nota').hidden = !texto;
}

function error(id, texto) {
  const caja = $(id);
  caja.lastElementChild.textContent = texto || '';
  caja.hidden = !texto;
}

const contactoDe = (form) => ({
  correo: form.elements.correo.value.trim(),
  telefono: form.elements.telefono.value.trim(),
  consiento: form.elements.consiento.checked
});

// Los niveles, sin ninguno marcado: elegir uno por el seria inventarse lo
// que contesta (igual que el invitado del Apocalipsis).
function pintarNiveles(niveles) {
  const caja = $('niveles');
  if (caja.childElementCount) return;
  niveles.forEach((nivel, i) => {
    const entrada = window.vtDom.el('input', { type: 'radio', name: 'nivel', value: nivel, required: i === 0 });
    caja.append(window.vtDom.el('label', { class: 'vt-casilla' }, entrada, ' ', window.vtDom.nodo('span', '', nivel)));
  });
}

function pintarFormulario(partido, yo, dentro) {
  const puede = partido.admiteCambios && !dentro && partido.libres > 0;
  $('apuntarse').hidden = !puede;
  $('comoYo').hidden = !yo;
  $('datosNuevos').hidden = Boolean(yo);
  for (const campo of $('datosNuevos').querySelectorAll('input')) campo.disabled = Boolean(yo);
  if (yo) $('comoYo').textContent = `Te apuntas como ${yo.nombre}, nivel ${yo.nivel}.`;
  $('contacto').hidden = !(yo && dentro && !yo.tieneContacto);
}

function pintarMenores(yo) {
  const menores = $('menores');
  menores.replaceChildren();
  if (yo) {
    menores.append(window.vtDom.el('button', { type: 'button', class: 'vt-enlace-accion', onclick: noSoy }, `No soy ${yo.nombre}`));
  }
  // Sin barra de pestañas, la unica salida: entrar (y volver aqui, que a un
  // socio le lleva al partido) o pedir cuenta.
  const volver = encodeURIComponent(location.pathname + location.search);
  menores.append(window.vtDom.el('a', { class: 'vt-enlace-accion', href: `/cuenta?volver=${volver}` }, '¿Eres del grupo o juegas a menudo? Entra o crea tu cuenta'));
}

function notaDe(partido, dentro) {
  if (partido.cancelado) return window.vtPartido.canceladoTexto(partido);
  if (partido.resultado) return window.vtPartido.resultadoTexto(partido);
  if (!partido.admiteCambios) return 'Este partido ya no admite gente.';
  if (dentro) return `Estás apuntado. Si no puedes venir, avisa a ${partido.creadorNombre}, que organiza.`;
  if (partido.libres <= 0) return 'Está completo.';
  return '';
}

function pintar() {
  const { partido, yo } = datos;
  const dentro = partido.plazas.some((p) => p.soyYo);
  $('tarjeta').innerHTML = window.vtPartido.cuerpo(partido, { rejilla: true });
  pintarNiveles(datos.niveles);
  pintarFormulario(partido, yo, dentro);
  pintarMenores(yo);
  nota(notaDe(partido, dentro));
}

function sinPartido(error) {
  window.vtCargando.fallo($('tarjeta'), error, typeof error === 'string' ? null : cargar);
  $('apuntarse').hidden = true;
  $('contacto').hidden = true;
  // Tambien aqui la salida: si no, un enlace viejo dejaba la pagina muerta,
  // y a un socio con la sesion caducada, sin forma de llegar a su partido.
  pintarMenores(null);
  nota('');
}

async function cargar() {
  const r = await window.vtPartido.llamar(`invitado-ver&t=${encodeURIComponent(token)}`);
  if (!r.ok) { sinPartido(r); return false; }
  if (r.datos.socio) {
    location.replace(`/partido?id=${r.datos.id}`);
    return new Promise(() => {});
  }
  if (r.datos.aRanking) {
    sinPartido('Este partido ha pasado a ser de ranking, y esos solo los juegan los socios del grupo.');
    return true;
  }
  datos = r.datos;
  pintar();
  return true;
}

// Un envio cada vez. Al apuntarse uno nuevo todavia no hay cookie que le
// reconozca: dos pulsaciones seguidas eran dos invitados y dos plazas.
function alEnviar(tarea) {
  return async (ev) => {
    ev.preventDefault();
    const boton = ev.currentTarget.querySelector('button[type=submit]');
    if (boton.disabled) return;
    boton.disabled = true;
    try { await tarea(); } finally { boton.disabled = false; }
  };
}

async function apuntarme() {
  const form = $('apuntarse');
  const cuerpo = datos.yo ? { t: token } : {
    t: token, nombre: form.elements.nombre.value, nivel: form.elements.nivel.value, ...contactoDe(form)
  };
  const r = await window.vtPartido.llamar('invitado-apuntarme', cuerpo);
  if (!r.ok) { error('errorApuntarse', r.mensaje); if (r.error !== 'bad_name' && r.error !== 'no_consent') await cargar(); return; }
  error('errorApuntarse', '');
  await cargar();
  window.vtToast('Apuntado');
}

async function guardarContacto() {
  const r = await window.vtPartido.llamar('invitado-contacto', contactoDe($('contacto')));
  if (!r.ok) { error('errorContacto', r.mensaje); return; }
  error('errorContacto', '');
  await cargar();
  window.vtToast('Contacto guardado');
}

// Este movil deja de ser ese invitado; el sigue apuntado donde estaba.
async function noSoy() {
  const r = await window.vtPartido.llamar('invitado-no-soy', {});
  error('errorNoSoy', r.ok ? '' : r.mensaje);
  if (r.ok) await cargar();
}

$('apuntarse').addEventListener('submit', alEnviar(apuntarme));
$('contacto').addEventListener('submit', alEnviar(guardarContacto));
window.vtCargando.arranque(cargar, 'Cargando el partido');
