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

function accionesDe(partido) {
  // Esperando plaza: lo mismo que en /partido y /partidos-abiertos, la nota,
  // el boton de salir y el de compartir debajo (piezas de vtPartido y
  // vtCompartirPartido, para que no vuelvan a separarse).
  if (partido.admiteCambios && partido.enEspera && !partido.estoyDentro) {
    return `${window.vtPartido.notaEspera()}<div class="vt-partido__acciones">
      ${window.vtPartido.botonEspera(partido)}${window.vtCompartirPartido.boton(partido.id)}</div>`;
  }
  // Ya se jugo y nadie ha metido el resultado: lo unico que queda por hacer.
  if (partido.jugado) {
    const faltan = partido.libres > 0;
    if (faltan) {
      // Quitarlo es cancelarlo para todos: quien lo creo, un admin o
      // cualquiera de los apuntados, la misma regla que aplica `cancelar`.
      const quitar = partido.soyElCreador || soyAdmin || partido.estoyDentro
        ? `<button type="button" class="vt-enlace-accion" data-accion="cancelar" data-id="${partido.id}">Quitarlo de aquí</button>`
        : '';
      return `<div class="vt-partido__menores">
        <span class="vt-small">Se quedó sin los cuatro.</span>
        ${quitar}
      </div>`;
    }
    if (!(partido.soyElCreador || soyAdmin || partido.estoyDentro)) return '';
    return `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn" data-accion="resultado" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">scoreboard</span>Meter resultado
      </button></div>${quitarSinResultado(partido)}`;
  }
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
  // Quien organiza puede no estar dentro: en partidos de antes del
  // 2026-11-30 el creador podia borrarse y seguir organizandolo (hoy, al
  // borrarse, organiza otro o el partido se cancela). Ofrecerle «Borrarme»
  // seria ofrecer algo que ya hizo.
  let mia = '<button type="button" class="vt-btn vt-btn--ghost" data-accion="borrarme" data-id="' + partido.id + '">Borrarme</button>';
  if (!partido.estoyDentro) {
    mia = partido.libres > 0
      ? `<button type="button" class="vt-btn vt-btn--ghost" data-accion="apuntarme" data-id="${partido.id}">Apuntarme</button>`
      : '';
  }
  return `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn vt-btn--whatsapp" data-accion="compartir" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">share</span>${window.vtCompartirPartido.etiqueta()}
      </button>
      ${mia}
    </div>
    <div class="vt-partido__menores">${enlaceApuntar(partido)}${propias}</div>
    <div class="vt-card vt-partido__incorporar" data-incorporar="${partido.id}" hidden></div>`;
}

// Llego a cuatro, ya paso y nadie mete el resultado porque al final no se
// jugo: sin esto se quedaba en «Mis partidos» para siempre (lo conto Dave,
// 2026-12-06). Es `cancelar`, con la regla de «Quitarlo de aqui»: quien lo
// creo, un admin o cualquiera de los apuntados.
function quitarSinResultado(partido) {
  if (!(partido.soyElCreador || soyAdmin || partido.estoyDentro)) return '';
  return `<div class="vt-partido__menores">
      <button type="button" class="vt-enlace-accion" data-accion="cancelar" data-id="${partido.id}">No se jugó</button>
    </div>`;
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
// El cuarto campo es lo que se dice cuando el filtro deja la lista vacia.
// Un jugado sale de esta lista al meter su resultado (`meterResultado` lo
// manda con `previsto` y al guardar se cierra).
const FILTROS = [
  ['por-jugar', 'Por jugar', (p) => !p.jugado,
    'No tienes ninguno por jugar. Crea uno o mira los que hay abiertos.'],
  ['jugados', 'Jugados', (p) => p.jugado,
    'No tienes ninguno jugado. Al meter el resultado, el partido sale de aquí.']
];
// Se entra con «Por jugar» marcado (decision de Adrian, 2026-11-30). Son dos
// opciones fijas, asi que van en .vt-segmentos, como las pestanas de
// /ranking o /cuenta, y siempre hay una elegida (Adrian, 2026-12-03: las
// pastillas sueltas de .vt-filtros no se parecian a las demas).
// El elegido vive en la URL (?filtro=jugados, front/comun/vt-estado-url.js):
// al volver de /submit-result o /partido-nuevo sigue marcado.
let filtro = FILTROS.some(([clave]) => clave === vtEstadoUrl.leer('filtro')) ? vtEstadoUrl.leer('filtro') : 'por-jugar';

// Las dos opciones salen siempre, aunque una tenga 0 o las coja todas
// (Adrian, 2026-11-30): la barra no aparece y desaparece segun los datos.
function pintarFiltros() {
  const caja = document.getElementById('filtros');
  caja.innerHTML = FILTROS.map(([clave, nombre, pasa]) => `
    <button type="button" class="vt-segmentos__opcion" role="tab" data-filtro="${clave}" aria-selected="${clave === filtro}">
      ${nombre} (${partidos.filter(pasa).length})</button>`).join('');
}

document.getElementById('filtros').addEventListener('click', (ev) => {
  const boton = ev.target.closest('[data-filtro]');
  if (!boton) return;
  filtro = boton.dataset.filtro;
  vtEstadoUrl.poner({ filtro: filtro === FILTROS[0][0] ? null : filtro });
  pintar();
});

function pintar() {
  pintarFiltros();
  if (!partidos.length) {
    lista.innerHTML = '<p class="vt-vacio">No tienes ningún partido pendiente. Crea uno o mira los que hay abiertos.</p>';
    return;
  }
  const elegido = FILTROS.find(([clave]) => clave === filtro);
  const visibles = partidos.filter(elegido[2]);
  if (!visibles.length) {
    lista.innerHTML = `<p class="vt-vacio">${elegido[3]}</p>`;
    return;
  }
  lista.innerHTML = visibles.map((p) => `
    <article class="vt-card vt-partido" data-partido="${p.id}">
      ${window.vtPartido.cuerpo(p, { miId })}
      ${accionesDe(p)}
      <p class="vt-nota-aviso vt-nota-aviso--error" data-error="${p.id}" hidden>
        <span class="ms notranslate" translate="no" aria-hidden="true">error</span><span></span>
      </p>
    </article>`).join('');
}

// El rechazo va en la tarjeta que lo provoco, como en /partido y
// /partidos-abiertos, y no en un toast que se va solo: «ya estás en otro
// partido a esa hora» no se entiende sin ver de que partido habla. Hasta el
// 2026-12-07 esta pantalla era la unica de las tres que lo mandaba al toast.
function errorEn(id, texto) {
  const caja = lista.querySelector(`[data-error="${id}"]`);
  if (!caja) { window.vtDialogo.avisar(texto); return; }
  caja.lastElementChild.textContent = texto;
  caja.hidden = false;
}

const buscar = (id) => partidos.find((p) => p.id === Number(id));

// Siempre se recarga del servidor despues de cambiar algo: lo que se pinta es
// lo que hay en la base, no lo que este codigo cree que deberia haber.
async function cargar() {
  const r = await window.vtPartido.llamar('mios');
  if (!r.ok) {
    lista.innerHTML = `<p class="vt-estado">${window.vtPartido.escapar(r.mensaje)}</p>`;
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
  // Si organizo y queda alguien mas, la organizacion pasa a uno de ellos al
  // azar (`pasarOrganizacion` en el servidor): se dice antes de borrarse.
  const otros = 4 - partido.libres - 1;
  let texto = 'Se lo diremos a los demás.';
  if (partido.soyElCreador) {
    texto = otros > 0
      ? 'Organizas tú: organizará otro de los apuntados, elegido al azar. Se lo diremos.'
      : 'No queda nadie más apuntado, así que el partido se cancelará.';
  }
  if (!await vtDialogo.confirmar({ titulo: '¿Te borras de este partido?', texto, aceptar: 'Borrarme', cancelar: 'Volver', peligro: true })) return;
  const r = await window.vtPartido.llamar('borrarme', { id: partido.id });
  await cargar();
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  let hecho = 'Te has borrado.';
  if (r.datos.cancelado) hecho = 'Te has borrado. Como no quedaba nadie, el partido se ha cancelado.';
  else if (r.datos.nuevoOrganizador) hecho = `Te has borrado. Ahora organiza ${r.datos.nuevoOrganizador}.`;
  window.vtToast(hecho);
}

async function cancelar(id) {
  const partido = buscar(id);
  if (!partido) return;
  let aviso = partido.libres < 3
    ? '¿Cancelas el partido? Se lo diremos a los que estaban apuntados.'
    : '¿Cancelas el partido?';
  if (partido.jugado) aviso = partido.libres > 0
    ? '¿Lo quitas? Desaparece también para los demás apuntados.'
    : '¿No se jugó? Lo quitamos sin resultado, también para los demás apuntados.';
  if (!await vtDialogo.confirmar({ titulo: aviso, aceptar: partido.jugado ? 'Quitarlo' : 'Cancelar partido', cancelar: 'Volver', peligro: true })) return;
  const r = await window.vtPartido.llamar('cancelar', { id: partido.id });
  await cargar();
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  window.vtToast(partido.jugado ? 'Quitado.' : 'Partido cancelado.');
}

// Lleva a /submit-result con la fecha y los cuatro ya puestos, y con el id
// del partido previsto para que al guardar se cierre.
function meterResultado(id) {
  const partido = buscar(id);
  if (!partido) return;
  const f = new Date(partido.empieza).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
  const nombres = partido.plazas.map((p) => p.nombre || '');
  const q = new URLSearchParams({
    fecha: f, p1a: nombres[0], p1b: nombres[1], p2a: nombres[2], p2b: nombres[3], previsto: String(partido.id),
    volver: vtEstadoUrl.aqui()
  });
  window.location = `/submit-result?${q.toString()}`;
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
  incorporar: abrirApuntar,
  'confirmar-incorporar': (id) => confirmarApuntar(id, true),
  'incorporar-sin-compartir': (id) => confirmarApuntar(id, false),
  'cerrar-incorporar': cerrarApuntar,
  editar: (id) => { window.location = `/partido-nuevo?id=${id}`; },
  'no-esperarme': async (id) => {
    await window.vtPartido.llamar('no-esperarme', { id: Number(id) });
    await cargar();
  }
};

lista.addEventListener('click', (ev) => {
  const boton = ev.target.closest('[data-accion]');
  if (!boton) return;
  const fn = ACCIONES[boton.dataset.accion];
  if (fn) fn(boton.dataset.id);
});

window.vtCargando.arranque(cargar, 'Cargando tus partidos');
