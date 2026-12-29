// La pantalla del enlace: un partido y nada mas.
//
// Es a donde lleva el enlace que sale por WhatsApp y a donde lleva cada aviso
// y cada push. Quien aterriza aqui puede no tener ni idea de que es esto, asi
// que la pantalla se explica sola y ofrece una sola cosa que hacer.
//
// La idea entera esta en dos botones:
//
//   - Si hay hueco y no estas dentro, tu nombre aparece YA puesto en el
//     hueco que te daria el servidor (`propuesto`, por tu lado de pista),
//     marcado «sin guardar», y el boton es «Guardar y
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
let yo = { id: null, nombre: '', foto: null };
let soyAdmin = false;

function nota(texto, esError) {
  $('nota').setAttribute('role', esError ? 'alert' : 'status');
  $('nota').firstElementChild.textContent = esError ? 'error' : 'info';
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
  if (!partido?.admiteCambios || partido.estoyDentro) return null;
  return propuesto;
}

const boton = (clase, accion, icono, texto) =>
  `<button type="button" class="vt-btn ${clase} vt-btn--ancho" data-accion="${accion}">`
  + (icono ? `<span class="ms ms--sm notranslate" translate="no" aria-hidden="true">${icono}</span>` : '')
  + `${texto}</button>`;

const menor = (accion, texto) =>
  `<button type="button" class="vt-enlace-accion" data-accion="${accion}">${texto}</button>`;

// Quien lo creo y cualquiera que ya juegue pueden meter a quien ya ha quedado
// con ellos (`puedoApuntar`, que da el servidor con la regla de `apuntar-a`).
// El panel y la llamada estan en front/comun/vt-apuntar-a.js, que comparte
// con /partidos.
//
// Una lista en la pantalla y no un `prompt`: el navegador de una PWA
// instalada puede no ensenarlo, y pedir «escribe el numero» en un movil es
// una forma rara de elegir a una persona.
let puedoApuntar = false;
// A quienes se esta eligiendo en «Apuntar a alguien» ([{ puesto, nombre }]),
// pintados «sin guardar» en el hueco que les daria el servidor. Null fuera
// del panel o sin nadie elegido.
let vistaPrevia = null;

function previsualizar(elegidos) {
  vistaPrevia = elegidos && elegidos.length ? elegidos : null;
  pintarTarjeta();
}

async function abrirIncorporar() {
  const fallo = await window.vtApuntarA.abrir($('incorporar'), idPartido, previsualizar);
  if (fallo) nota(fallo, true);
}

function cerrarPanel() {
  $('incorporar').hidden = true;
  previsualizar(null);
}

// Si no entra nadie, el panel sigue abierto con el motivo en su nota.
async function confirmarIncorporar(compartir) {
  const r = await window.vtApuntarA.confirmar(idPartido, compartir);
  if (!r) return;
  cerrarPanel();
  await recargar();
  if (!compartir) window.vtToast(r.hecho);
}

// Quien creo el partido y los administradores pueden quitar a alguien. A
// quien: a cualquiera de los apuntados, yo incluido, que quitarse uno mismo
// siempre se puede y el servidor lo trata como una baja. La lista sale de
// las plazas que ya estan pintadas; si entre tanto se ha ido, el servidor lo
// dice y la recarga lo ensena. Va en el mismo panel que «Apuntar a
// alguien»: nunca estan abiertos los dos a la vez.
//
// Un invitado de amistoso va con su id en negativo, para que el selector,
// que solo lleva un numero, no lo confunda con un socio, y con «(invitado)»
// detras del nombre, que es lo que el selector compara.
function aQuienQuitar() {
  if (!puedoQuitar || !partido.admiteCambios) return [];
  return partido.plazas.filter((p) => p.playerId || p.invitadoId);
}

const comoPersona = (p) => (p.invitadoId && !p.playerId
  ? { id: -p.invitadoId, nombre: `${p.nombre} (invitado)` }
  : { id: p.playerId, nombre: p.playerId === yo.id ? `${p.nombre} (tú)` : p.nombre });

function abrirQuitar() {
  window.vtReservaPista.cerrar();
  previsualizar(null);
  const personas = aQuienQuitar().map(comoPersona);
  window.vtApuntarA.panel($('incorporar'), {
    pregunta: '¿A quién quitas del partido?', idSelect: 'aQuitar', personas,
    // A un invitado no le llega ningun aviso: el boton no lo promete.
    alElegir: (p) => {
      const b = $('incorporar').querySelector('[data-accion="confirmar-quitar"]');
      if (b) b.textContent = p && p.id < 0 ? 'Quitar' : 'Quitar y avisarle';
    },
    botones: `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn vt-btn--danger" data-accion="confirmar-quitar">Quitar y avisarle</button>
      <button type="button" class="vt-btn vt-btn--ghost" data-accion="cerrar-incorporar">Cancelar</button>
    </div>`
  });
}

// Se pregunta solo si el partido cambia para los demas, como al irse uno.
async function siguesQuitando(quien) {
  if (quien.id === yo.id) return antesDeIrme();
  const texto = quien.id < 0 ? null : window.vtPartido.alSalirTexto(partido, quien.id);
  return texto === null || window.vtPartido.confirmarQuitar(quien.nombre, texto);
}

async function confirmarQuitar() {
  const quien = window.vtApuntarA.elegido('aQuitar');
  if (!quien || !await siguesQuitando(quien)) return;
  const soyYo = quien.id === yo.id;
  const r = quien.id < 0
    ? await window.vtPartido.llamar('quitar-invitado', { id: idPartido, invitadoId: -quien.id })
    : await window.vtPartido.llamar('sacar', { id: idPartido, playerId: quien.id });
  cerrarPanel();
  await recargar();
  if (!r.ok) { nota(r.mensaje, true); return; }
  if (soyYo) { window.vtToast(window.vtPartido.hechoDeBaja(r.datos)); return; }
  if (quien.id < 0) { window.vtToast(`${quien.nombre} ya no está en el partido`); return; }
  const fin = r.datos.cancelado ? ' Como no quedaba nadie que lo organizara, el partido se ha cancelado.' : ' Se lo decimos.';
  window.vtToast(`${quien.nombre} ya no está en el partido.${fin}`);
}

const enlaceQuitar = () => (aQuienQuitar().length ? menor('quitar', 'Quitar a alguien') : '');

// El enlace de /amistoso: entra quien no tiene cuenta, como invitado. Lo da
// el servidor solo para un amistoso que admite cambios; aqui, ademas, solo
// mientras quede sitio.
let enlaceInvitados = null;
const enlaceParaInvitados = () => (enlaceInvitados && partido.libres > 0
  ? menor('enlace-invitados', 'Copiar enlace para invitados') : '');

async function copiarEnlaceInvitados() {
  const url = `${location.origin}${enlaceInvitados}`;
  if (await window.vtCompartirPartido.copiar(url)) {
    window.vtToast('Enlace copiado. Quien entre con él se apunta como invitado, sin cuenta.', 5000);
  } else {
    await window.vtDialogo.avisar(`Copia este enlace: ${url}`);
  }
}

function pintarAcciones() {
  pintarBotones();
  $('menores').insertAdjacentHTML('beforeend', enlaceParaInvitados() + enlaceQuitar()
    + window.vtPartido.enlaceEditar(partido, soyAdmin) + window.vtPartido.enlaceCancelar(partido, soyAdmin));
}

function pintarBotones() {
  const propuesto = puestoPropuesto();
  if (!partido.admiteCambios) {
    $('acciones').innerHTML = window.vtPartido.accionesTerminadas(partido, soyAdmin);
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
      + (window.vtReservaPista.puedoPedir() ? boton('vt-btn--ghost', 'reservar-pista', 'sports_tennis', 'Reservar pista') : '')
      + window.vtCalendario.boton(partido)
      + (puedoApuntar && partido.libres > 0
        ? boton('vt-btn--ghost', 'incorporar', 'person_add', 'Apuntar a alguien')
        : '')
      + boton('vt-btn--ghost', 'borrarme-avisar', '', 'Borrarme y avisar al grupo');
    $('menores').innerHTML = menor('borrarme', 'Borrarme sin avisar');
    return;
  }
  // Completo y fuera: lo unico que queda es esperar o pasar el mensaje. El
  // boton de esperar y, debajo, el de compartir: lo mismo que en las tarjetas
  // de /partidos y /partidos-abiertos (Adrian, 2026-12-03).
  $('acciones').innerHTML = window.vtPartido.botonEspera(partido) + window.vtCompartirPartido.boton(partido.id);
  $('menores').innerHTML = '';
}

function pintarTarjeta() {
  $('tarjeta').innerHTML = window.vtPartido.cuerpo(partido, {
    miId: yo.id, rejilla: true, yoSoy: yo.nombre, miFoto: yo.foto,
    propuestaEn: puestoPropuesto(), propuestas: vistaPrevia,
    // Los huecos se pueden pulsar solo si ya estoy dentro: moverse es cambiar
    // de sitio, no entrar. Si no estoy, el boton de apuntarme es el camino.
    puedoMoverme: partido.estoyDentro && partido.admiteCambios
  });
}

function pintar() {
  if (!partido.admiteCambios) {
    $('incorporar').hidden = true;
    vistaPrevia = null;
  }
  pintarTarjeta();
  pintarAcciones();
  if (partido.cancelado) nota(window.vtPartido.canceladoTexto(partido));
  else if (partido.resultado) nota(window.vtPartido.resultadoTexto(partido));
  else if (partido.cerrado) nota('La convocatoria está cerrada.');
  else if (partido.admiteCambios && partido.enEspera && !partido.estoyDentro && partido.libres <= 0) nota(window.vtPartido.ESPERA_NOTA);
  else nota('');
}

async function recargar() {
  const r = await window.vtPartido.llamar(`uno&id=${idPartido}`);
  if (!r.ok) {
    window.vtCargando.fallo($('tarjeta'), r, recargar);
    $('acciones').innerHTML = '';
    $('menores').innerHTML = '';
    $('pista').hidden = true;
    window.vtReservaPista.cerrar();
    return false;
  }
  partido = r.datos.partido;
  propuesto = r.datos.propuesto || null;
  puedoQuitar = Boolean(r.datos.puedoQuitar);
  puedoApuntar = Boolean(r.datos.puedoApuntar);
  soyAdmin = Boolean(r.datos.soyAdmin);
  enlaceInvitados = r.datos.enlaceInvitados || null;
  yo = { id: r.datos.yo, nombre: r.datos.yoSoy || 'Tú', foto: r.datos.yoFoto };
  await window.vtReservaPista.cargar(partido, { recargar, nota });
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

// Si irme cambia el partido para los demas, se dice antes: organizara otro de
// los apuntados, o se cancelara si no queda ningun socio. Si no cambia, no se
// pregunta. Devuelve si sigue adelante.
async function antesDeIrme() {
  const texto = window.vtPartido.alIrmeTexto(partido, yo.id);
  return texto === null || window.vtPartido.confirmarBaja(texto);
}

// Devuelve lo que contesto el servidor, o null si dijo que no (o si me
// arrepenti al ver lo que pasaria).
async function soltar() {
  if (!await antesDeIrme()) return null;
  const r = await window.vtPartido.llamar('borrarme', { id: idPartido });
  if (!r.ok) {
    await recargar();
    nota(r.mensaje, true);
    return null;
  }
  return r.datos;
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

// El de un amistoso se apunta aqui mismo (front/comun/vt-resultado-amistoso.js); el de
// ranking, en /submit-result. Solo si la tarjeta lo ofrece: la misma regla
// que `accionesTerminadas` y que el servidor.
const puedoApuntarResultado = () => partido.jugado && !partido.cancelado && !partido.cerrado && partido.libres === 0
  && (partido.soyElCreador || soyAdmin || partido.estoyDentro);

function abrirResultado() {
  previsualizar(null);
  window.vtResultadoAmistoso.abrir($('incorporar'), partido, {
    cerrar: cerrarPanel,
    alGuardar: async (datos) => {
      cerrarPanel();
      await recargar();
      window.vtToast(datos.tipo === 'ranking' ? 'Resultado apuntado: cuenta para el ranking'
        : (datos.terminado ? 'Resultado apuntado' : 'Resultado apuntado, a medias'));
    }
  });
}

// Se llega con ?resultado=1 desde «Meter resultado» de /partidos y con
// ?reservar=1 desde «Reservar pista»: lo que piden se abre una vez y el
// parametro se quita, para que recargar no lo reabra.
function pedidoEnLaUrl(clave) {
  if (parametros.get(clave) !== '1') return false;
  const url = new URL(location.href);
  url.searchParams.delete(clave);
  history.replaceState(history.state, '', url);
  return true;
}

async function abrirLoDeLaUrl() {
  if (pedidoEnLaUrl('resultado') && partido?.tipo === 'amistoso' && puedoApuntarResultado()) abrirResultado();
  if (pedidoEnLaUrl('reservar')) await window.vtReservaPista.abrir();
}

const ACCIONES = {
  resultado: () => {
    if (partido.tipo === 'amistoso') { abrirResultado(); return; }
    window.location = window.vtPartido.urlResultado(partido, location.pathname + location.search);
  },
  'sin-marcador': async () => {
    const r = await window.vtPartido.confirmarSinMarcador(partido);
    if (!r) return;
    await recargar();
    if (!r.ok) { nota(r.mensaje, true); return; }
    window.vtToast('Apuntado: se jugó sin marcador');
  },
  empate: async () => {
    const r = await window.vtPartido.confirmarEmpate(partido);
    if (!r) return;
    await recargar();
    if (!r.ok) { nota(r.mensaje, true); return; }
    window.vtToast('Quitado: terminó en empate');
  },
  cancelar: async () => {
    const yaJugado = partido.jugado;
    const r = await window.vtPartido.confirmarCancelacion(partido);
    if (!r) return;
    await recargar();
    if (!r.ok) { nota(r.mensaje, true); return; }
    window.vtToast(yaJugado ? 'Quitado' : 'Partido cancelado');
  },
  compartir: () => compartirLoQueHay(),
  incorporar: abrirIncorporar,
  'confirmar-incorporar': () => confirmarIncorporar(true),
  'incorporar-sin-compartir': () => confirmarIncorporar(false),
  'cerrar-incorporar': cerrarPanel,
  quitar: abrirQuitar,
  'confirmar-quitar': confirmarQuitar,
  'enlace-invitados': copiarEnlaceInvitados,
  // El formulario de la pista (reserva-pista.js), en vez del panel.
  'reservar-pista': () => { cerrarPanel(); return window.vtReservaPista.abrir(); },
  'guardar-compartir': async () => {
    if (!await apuntar()) return;
    await recargar();
    await compartirLoQueHay({ tipo: 'alta', nombre: yo.nombre });
  },
  apuntarme: async () => {
    if (await apuntar()) { await recargar(); window.vtToast('Apuntado'); }
  },
  // Si el partido se cancelo por quedarse vacio no hay nada que mandar.
  'borrarme-avisar': async () => {
    const quien = yo.nombre;
    const r = await soltar();
    if (!r) return;
    await recargar();
    if (r.cancelado) { window.vtToast(window.vtPartido.hechoDeBaja(r)); return; }
    await compartirLoQueHay({ tipo: 'baja', nombre: quien, organiza: r.nuevoOrganizador });
  },
  borrarme: async () => {
    const r = await soltar();
    if (r) { await recargar(); window.vtToast(window.vtPartido.hechoDeBaja(r)); }
  },
  esperarme: () => window.vtPartido.cambiarEspera('esperarme', idPartido, recargar, (texto) => nota(texto, true)),
  'no-esperarme': () => window.vtPartido.cambiarEspera('no-esperarme', idPartido, recargar, (texto) => nota(texto, true)),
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

window.vtPartido.escuchar(document.body, ACCIONES, (boton) => boton);

window.vtCargando.arranque(async () => {
  const bien = await recargar();
  if (bien) await abrirLoDeLaUrl();
  return bien;
}, 'Cargando el partido');
