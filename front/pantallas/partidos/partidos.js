// Lo que pinta /partidos: solo mis partidos pendientes, los que he convocado
// o en los que tengo plaza, mas aquellos cuya plaza estoy esperando.
//
// Los partidos abiertos del grupo son otra pantalla (/partidos-abiertos) y el
// formulario de convocar, otra (/partido-nuevo). Aqui no hay ninguna lista
// del grupo: esta pantalla responde «que tengo yo».
const lista = document.getElementById('lista');
let miId = null;
let soyAdmin = false;
let partidos = [];

// A la pantalla del partido, que es donde se ve por parejas y se quita a
// alguien. Sin esto solo se llegaba desde un aviso o el enlace de WhatsApp
// (Adrian, 2026-12-28).
const enlaceVer = (partido) => `<a class="vt-enlace-accion"
  href="/partido?id=${partido.id}&amp;volver=${encodeURIComponent(vtEstadoUrl.aqui())}">Ver partido</a>`;

function accionesDe(partido) {
  if (partido.jugado) return window.vtPartido.accionesTerminadas(partido, soyAdmin);
  if (!partido.admiteCambios) return '';
  // Editar (y con el, quitar jugadores) y cancelar: quien lo creo y los
  // administradores, la misma regla que aplican `editar`, `sacar` y
  // `cancelar` en el servidor. El administrador esta por encima (Adrian,
  // 2026-11-30): hasta entonces aqui solo salia al creador y un admin no
  // podia quitar a nadie desde un partido de otro.
  const propias = partido.soyElCreador || soyAdmin
    ? `<button type="button" class="vt-enlace-accion" data-accion="editar" data-id="${partido.id}">Editar</button>
       <button type="button" class="vt-enlace-accion" data-accion="cancelar" data-id="${partido.id}">Cancelar partido</button>`
    : '';
  // Completo y sin plaza mia: lo mismo que en /partido y /partidos-abiertos,
  // la nota si ya espero, el boton de esperar o salir y el de compartir
  // debajo (piezas de vtPartido y vtCompartirPartido, para que no vuelvan a
  // separarse). Si se libera una plaza, abajo sale «Apuntarme»: hasta el
  // 2026-12-28 quien esperaba solo veia «Salir de la lista de espera».
  if (!partido.estoyDentro && partido.libres <= 0) {
    return `${partido.enEspera ? window.vtPartido.notaEspera() : ''}<div class="vt-partido__acciones">
      ${window.vtPartido.botonEspera(partido)}${window.vtCompartirPartido.boton(partido.id)}</div>
      <div class="vt-partido__menores">${enlaceVer(partido)}${propias}</div>`;
  }
  // Quien organiza puede no estar dentro: en partidos de antes del
  // 2026-11-30 el creador podia borrarse y seguir organizandolo (hoy, al
  // borrarse, organiza otro o el partido se cancela). Ofrecerle «Borrarme»
  // seria ofrecer algo que ya hizo.
  const [accion, texto] = partido.estoyDentro ? ['borrarme', 'Borrarme'] : ['apuntarme', 'Apuntarme'];
  return `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn vt-btn--whatsapp" data-accion="compartir" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">share</span>${window.vtCompartirPartido.etiqueta()}
      </button>
      ${window.vtCalendario.boton(partido)}
      <button type="button" class="vt-btn vt-btn--ghost" data-accion="${accion}" data-id="${partido.id}">${texto}</button>
    </div>
    <div class="vt-partido__menores">${enlaceVer(partido)}${enlaceApuntar(partido)}${propias}</div>
    <div class="vt-card vt-partido__incorporar" data-incorporar="${partido.id}" hidden></div>`;
}

// Apuntar a otro: quien lo creo y cualquiera que ya juegue, con hueco libre.
// Es la misma regla que aplica `apuntar-a` en el servidor (decision de
// Adrian, 2026-11-30). El panel lo pinta vt-apuntar-a.js en la caja
// `data-incorporar` de esta tarjeta.
function enlaceApuntar(partido) {
  if (!(partido.soyElCreador || partido.estoyDentro) || partido.libres <= 0) return '';
  return `<button type="button" class="vt-enlace-accion" data-accion="incorporar" data-id="${partido.id}">Apuntar a alguien</button>`;
}

const cajaApuntar = (id) => lista.querySelector(`[data-incorporar="${Number(id)}"]`);

// Al elegir a alguien en el panel, la tarjeta pinta a los elegidos «sin
// guardar» en el hueco que les daria el servidor. Solo se cambian las plazas
// de esa tarjeta: el panel, que esta debajo, sigue abierto con lo elegido.
function previsualizar(id, elegidos) {
  const tarjeta = lista.querySelector(`[data-partido="${Number(id)}"]`);
  const partido = buscar(id);
  if (!tarjeta || !partido) return;
  const molde = document.createElement('div');
  molde.innerHTML = window.vtPartido.cuerpo(partido, {
    miId, propuestas: elegidos && elegidos.length ? elegidos : null
  });
  tarjeta.querySelector('.vt-partido__plazas').replaceWith(molde.querySelector('.vt-partido__plazas'));
}

function cerrarApuntar(id) {
  cajaApuntar(id).hidden = true;
  previsualizar(id, null);
}

// Un panel abierto cada vez: abrir el de una tarjeta cierra el de otra.
async function abrirApuntar(id) {
  lista.querySelectorAll('[data-incorporar]').forEach((c) => {
    if (!c.hidden) previsualizar(c.dataset.incorporar, null);
    c.hidden = true; c.innerHTML = '';
  });
  const fallo = await window.vtApuntarA.abrir(cajaApuntar(id), Number(id), (e) => previsualizar(id, e));
  if (fallo) window.vtDialogo.avisar(fallo);
}

// Con `compartir`, el mensaje sale ya con los nuevos dentro (vt-apuntar-a.js).
// Despues se recarga la lista: lo pintado es lo que hay en la base. Si no
// entra nadie, el panel sigue abierto con el motivo en su nota.
async function confirmarApuntar(id, compartir) {
  const r = await window.vtApuntarA.confirmar(Number(id), compartir);
  if (!r) return;
  if (!compartir) window.vtToast(r.hecho);
  await cargar();
}

// Los filtros siguen a la pastilla de la tarjeta (`chipHtml` en
// vt-partido-tarjeta.js): «Jugados» es el que enseña «Ya se jugó» y «Por
// jugar» todos los demas. Asi un filtro nunca dice de un partido otra cosa
// que su propia tarjeta.
// El último campo es lo que se dice cuando el filtro deja la lista vacía.
// Un jugado sale de esta lista al meter su resultado (`meterResultado` lo
// manda con `previsto` y al guardar se cierra).
const FILTROS = [
  ['por-jugar', (p) => !p.jugado,
    'No tienes ninguno por jugar. Crea uno o mira los que hay abiertos.'],
  ['jugados', (p) => p.jugado,
    'No tienes ninguno jugado. Al meter el resultado, el partido sale de aquí.']
];
// Se entra con «Por jugar» marcado (decision de Adrian, 2026-11-30). Son dos
// opciones fijas, asi que van en .vt-segmentos, como las pestanas de
// /ranking o /cuenta, y siempre hay una elegida (Adrian, 2026-12-03: las
// pastillas sueltas de .vt-filtros no se parecian a las demas).
// El elegido vive en la URL (?filtro=jugados, front/comun/vt-estado-url.js):
// al volver de /submit-result o /partido-nuevo sigue marcado.
let filtro = FILTROS.some(([clave]) => clave === vtEstadoUrl.leer('filtro')) ? vtEstadoUrl.leer('filtro') : 'por-jugar';

// «Mis amistosos»: el Historial en Amistosos con tu nombre en el filtro de
// jugador. Al pulsar, y no antes: vtMe llega con auth-client.js, en defer.
document.getElementById('misAmistosos').addEventListener('click', async () => {
  const me = await window.vtMe;
  const url = new URLSearchParams({ tipo: 'amistosos', volver: '/partidos' });
  if (me?.playerName) url.set('jugador', me.playerName);
  window.location = `/history?${url}`;
});

const segmentos = vtSegmentos.montar(document.getElementById('filtros'), lista, filtro, (clave) => {
  filtro = clave;
  vtEstadoUrl.poner({ filtro: filtro === FILTROS[0][0] ? null : filtro });
  pintar();
});

function pintar() {
  segmentos.contar(new Map(FILTROS.map(([clave, pasa]) => [clave, partidos.filter(pasa).length])));
  if (!partidos.length) {
    lista.innerHTML = '<p class="vt-vacio">No tienes ningún partido pendiente. Crea uno o mira los que hay abiertos.</p>';
    return;
  }
  const [, pasa, vacio] = FILTROS.find(([clave]) => clave === filtro);
  const visibles = partidos.filter(pasa);
  if (!visibles.length) {
    lista.innerHTML = `<p class="vt-vacio">${vacio}</p>`;
    return;
  }
  lista.innerHTML = visibles.map((p) => `
    <article class="vt-card vt-partido" data-partido="${p.id}">
      ${window.vtPartido.cuerpo(p, { miId })}
      ${accionesDe(p)}
      ${window.vtPartido.cajaError(p.id)}
    </article>`).join('');
}

const errorEn = (id, texto) => window.vtPartido.errorEn(lista, id, texto);

const buscar = (id) => partidos.find((p) => p.id === Number(id));

// Siempre se recarga del servidor despues de cambiar algo: lo que se pinta es
// lo que hay en la base, no lo que este codigo cree que deberia haber.
async function cargar() {
  const r = await window.vtPartido.llamar('mios');
  if (!r.ok) {
    window.vtCargando.fallo(lista, r, cargar);
    return;
  }
  miId = r.datos.yo || miId;
  soyAdmin = Boolean(r.datos.soyAdmin);
  partidos = r.datos.partidos;
  pintar();
}

// Compartir pide el partido al servidor antes de componer el mensaje: el que
// esta pintado puede tener un minuto y haber cambiado quien va.
async function compartir(id) {
  const r = await window.vtPartido.llamar(`uno&id=${id}`);
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  await window.vtCompartirPartido.compartir(r.datos.partido);
}

async function borrarme(id) {
  const partido = buscar(id);
  if (!partido) return;
  // Aqui se pregunta siempre: «Borrarme» es un boton de la tarjeta. Lo que
  // pasa si organizo lo dice vtPartido, igual que en /partido.
  if (!await window.vtPartido.confirmarBaja(window.vtPartido.alIrmeTexto(partido, miId) || 'Se lo diremos a los demás.')) return;
  const r = await window.vtPartido.llamar('borrarme', { id: partido.id });
  await cargar();
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  window.vtToast(window.vtPartido.hechoDeBaja(r.datos));
}

async function cancelar(id) {
  const partido = buscar(id);
  if (!partido) return;
  const r = await window.vtPartido.confirmarCancelacion(partido);
  if (!r) return;
  await cargar();
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  window.vtToast(partido.jugado ? 'Quitado.' : 'Partido cancelado.');
}

function meterResultado(id) {
  const partido = buscar(id);
  if (partido) window.location = window.vtPartido.urlResultado(partido, vtEstadoUrl.aqui());
}

async function apuntarme(id) {
  const r = await window.vtPartido.llamar('apuntarme', { id: Number(id) });
  await cargar();
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  window.vtToast('Apuntado.');
}

const ACCIONES = {
  compartir,
  apuntarme,
  borrarme,
  cancelar,
  resultado: meterResultado,
  'sin-marcador': async (id) => {
    const partido = buscar(id);
    if (!partido) return;
    const r = await window.vtPartido.confirmarSinMarcador(partido);
    if (!r) return;
    await cargar();
    if (!r.ok) { errorEn(id, r.mensaje); return; }
    window.vtToast('Apuntado: se jugó sin marcador.');
  },
  empate: async (id) => {
    const partido = buscar(id);
    if (!partido) return;
    const r = await window.vtPartido.confirmarEmpate(partido);
    if (!r) return;
    await cargar();
    if (!r.ok) { errorEn(id, r.mensaje); return; }
    window.vtToast('Quitado: terminó en empate.');
  },
  incorporar: abrirApuntar,
  'confirmar-incorporar': (id) => confirmarApuntar(id, true),
  'incorporar-sin-compartir': (id) => confirmarApuntar(id, false),
  'cerrar-incorporar': cerrarApuntar,
  editar: (id) => { window.location = `/partido-nuevo?id=${id}&volver=${encodeURIComponent(vtEstadoUrl.aqui())}`; },
  esperarme: (id) => window.vtPartido.cambiarEspera('esperarme', id, cargar, (texto) => errorEn(id, texto)),
  'no-esperarme': (id) => window.vtPartido.cambiarEspera('no-esperarme', id, cargar, (texto) => errorEn(id, texto))
};

window.vtPartido.escuchar(lista, ACCIONES, (boton) => boton.dataset.id);

window.vtCargando.arranque(cargar, 'Cargando tus partidos');
