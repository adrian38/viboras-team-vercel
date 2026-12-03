// Los partidos que ha convocado el grupo y en los que no estoy.
//
// Es la pantalla de apuntarse: cada tarjeta ofrece entrar, o ponerse a la
// espera si ya esta lleno. Y debajo, compartirlo por WhatsApp, aunque no
// juegues ni lo organices: lo pidio Silvia el 2026-12-02 para pasar al grupo
// un partido al que le falta gente, y Adrian lo quiso debajo del «Avísame».
// El servidor ya lo deja: `uno` devuelve cualquier partido a cualquiera.
const lista = document.getElementById('lista');
let miId = null;
let partidos = [];

// Siempre el mismo boton y siempre debajo de la accion de la tarjeta.
function compartirDe(partido) {
  return `<div class="vt-partido__acciones">
    <button type="button" class="vt-btn vt-btn--whatsapp vt-btn--ancho" data-accion="compartir" data-id="${partido.id}">
      <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">share</span>${window.vtCompartirPartido.etiqueta()}
    </button></div>`;
}

function accionDe(partido) {
  if (partido.libres > 0) {
    return `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn vt-btn--ancho" data-accion="apuntarme" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">person_add</span>Apuntarme
      </button></div>`;
  }
  // En espera, el «Avísame» sigue siendo un boton —el de salir— y no una
  // fila de texto: con el de compartir debajo, la tarjeta tiene siempre sus
  // dos botones (Adrian, 2026-12-03). Lo que hay que saber va en su nota.
  if (partido.enEspera) {
    return `<p class="vt-nota-aviso">
      <span class="ms notranslate" translate="no" aria-hidden="true">hourglass_empty</span>
      <span>Estás en la lista de espera: te avisamos si queda plaza. No estás apuntado.</span>
    </p>
    <div class="vt-partido__acciones">
      <button type="button" class="vt-btn vt-btn--ghost vt-btn--ancho" data-accion="no-esperarme" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">close</span>Salir de la lista de espera
      </button></div>`;
  }
  return `<div class="vt-partido__acciones">
    <button type="button" class="vt-btn vt-btn--ghost vt-btn--ancho" data-accion="esperarme" data-id="${partido.id}">
      <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">hourglass_empty</span>Avísame si queda plaza
    </button></div>`;
}

const accionesDe = (partido) => accionDe(partido) + compartirDe(partido);

// Los mismos filtros que /partidos (`.vt-filtros`), con la misma regla: los
// dos salen siempre con su cuenta, se entra con el primero marcado y
// desmarcarlo vuelve a la lista entera. «Con sitio» primero porque es la
// pantalla de apuntarse; los completos siguen aqui para su lista de espera.
// El dato es `libres`, el mismo que pinta «Completo» en la tarjeta.
// El cuarto campo es lo que se dice cuando el filtro deja la lista vacia.
const FILTROS = [
  ['con-sitio', 'Con sitio', (p) => p.libres > 0, 'Ahora mismo no hay ninguno con sitio.'],
  ['completos', 'Completos', (p) => p.libres <= 0, 'Ahora mismo no hay ninguno completo.']
];
let filtro = 'con-sitio';

function pintarFiltros() {
  document.getElementById('filtros').innerHTML = FILTROS.map(([clave, nombre, pasa]) => `
    <button type="button" class="vt-filtro" data-filtro="${clave}" aria-pressed="${clave === filtro}">
      ${nombre} (${partidos.filter(pasa).length})</button>`).join('');
}

document.getElementById('filtros').addEventListener('click', (ev) => {
  const boton = ev.target.closest('[data-filtro]');
  if (!boton) return;
  filtro = boton.dataset.filtro === filtro ? null : boton.dataset.filtro;
  pintar();
});

function pintar() {
  pintarFiltros();
  if (!partidos.length) {
    lista.innerHTML = '<p class="vt-vacio">Ahora mismo nadie del grupo tiene un partido abierto.</p>';
    return;
  }
  const elegido = FILTROS.find(([clave]) => clave === filtro);
  const visibles = elegido ? partidos.filter(elegido[2]) : partidos;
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

// El error se ensena en la tarjeta que lo provoco y no en un toast: «ya estás
// en otro partido a esa hora» no se entiende sin ver de que partido habla.
function errorEn(id, texto) {
  const caja = lista.querySelector(`[data-error="${id}"]`);
  if (!caja) return;
  caja.lastElementChild.textContent = texto;
  caja.hidden = false;
}

async function cargar() {
  const r = await window.vtPartido.llamar('abiertos');
  if (!r.ok) {
    lista.innerHTML = `<p class="vt-estado">${window.vtPartido.escapar(r.mensaje)}</p>`;
    return;
  }
  miId = r.datos.yo;
  partidos = r.datos.partidos;
  pintar();
}

// Apuntarse lleva a /partido, que es desde donde se comparte: quien entra en
// un partido suele querer decirlo.
async function apuntarme(id) {
  const r = await window.vtPartido.llamar('apuntarme', { id: Number(id) });
  if (!r.ok) {
    await cargar();
    errorEn(id, r.mensaje);
    return;
  }
  window.location = `/partido?id=${id}&volver=%2Fpartidos-abiertos`;
}

// Como en /partidos: el partido se pide al servidor antes de componer el
// mensaje, porque el pintado puede tener un minuto y haber cambiado quien va.
// Sin cabecera de «se ha apuntado»: aqui nadie se ha movido.
async function compartir(id) {
  const r = await window.vtPartido.llamar(`uno&id=${Number(id)}`);
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  await window.vtCompartirPartido.compartir(r.datos.partido);
}

const ACCIONES = {
  apuntarme,
  compartir,
  esperarme: async (id) => {
    const r = await window.vtPartido.llamar('esperarme', { id: Number(id) });
    await cargar();
    if (!r.ok) errorEn(id, r.mensaje);
  },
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

window.vtCargando.arranque(cargar, 'Buscando partidos');
