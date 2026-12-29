// Los partidos que ha convocado el grupo y en los que no estoy.
//
// Es la pantalla de apuntarse: cada tarjeta ofrece entrar, o ponerse a la
// espera si ya esta lleno. Y debajo, compartirlo por WhatsApp, aunque no
// juegues ni lo organices: lo pidio Silvia el 2026-12-02 para pasar al grupo
// un partido al que le falta gente, y Adrian lo quiso debajo del «Avísame».
// El servidor ya lo deja: `uno` devuelve cualquier partido a cualquiera.
const lista = document.getElementById('lista');
let miId = null;
let soyAdmin = false;
let partidos = [];

// La accion de la tarjeta y, debajo, compartir: siempre los dos botones.
// Completo, el de esperar plaza es la pieza comun de las tres pantallas de
// partidos (vtPartido.botonEspera), con su nota si ya espero.
function accionesDe(partido) {
  const compartir = window.vtCompartirPartido.boton(partido.id);
  if (partido.libres > 0) {
    return `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn vt-btn--ancho" data-accion="apuntarme" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">person_add</span>Apuntarme
      </button>${compartir}</div>`;
  }
  const nota = partido.enEspera ? window.vtPartido.notaEspera() : '';
  return `${nota}<div class="vt-partido__acciones">${window.vtPartido.botonEspera(partido)}${compartir}</div>`;
}

// «Ver partido», como en /partidos, y «Editar» y «Cancelar partido» para quien lo
// creo y los administradores.
function enlacesMenores(partido) {
  return `<div class="vt-partido__menores">${window.vtPartido.enlaceVer(partido)}${window.vtPartido.enlaceEditar(partido, soyAdmin)}${window.vtPartido.enlaceCancelar(partido, soyAdmin)}</div>`;
}

// Las mismas pestanas que /partidos (`.vt-segmentos`), con la misma regla:
// las dos salen siempre con su cuenta y siempre hay una elegida, de entrada
// la primera. «Con sitio» primero porque es la
// pantalla de apuntarse; los completos siguen aqui para su lista de espera.
// El dato es `libres`, el mismo que pinta «Completo» en la tarjeta.
// El último campo es lo que se dice cuando el filtro deja la lista vacía.
const FILTROS = [
  ['con-sitio', (p) => p.libres > 0, 'Ahora mismo no hay ninguno con sitio.'],
  ['completos', (p) => p.libres <= 0, 'Ahora mismo no hay ninguno completo.']
];
// En la URL (?filtro=completos): «Atrás» desde /partido lo devuelve marcado.
let filtro = FILTROS.some(([clave]) => clave === vtEstadoUrl.leer('filtro')) ? vtEstadoUrl.leer('filtro') : 'con-sitio';

const segmentos = vtSegmentos.montar(document.getElementById('filtros'), lista, filtro, (clave) => {
  filtro = clave;
  vtEstadoUrl.poner({ filtro: filtro === FILTROS[0][0] ? null : filtro });
  pintar();
});

function pintar() {
  segmentos.contar(new Map(FILTROS.map(([clave, pasa]) => [clave, partidos.filter(pasa).length])));
  if (!partidos.length) {
    lista.innerHTML = '<p class="vt-vacio">Ahora mismo nadie del grupo tiene un partido abierto.</p>';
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
      ${enlacesMenores(p)}
      ${window.vtPartido.cajaError(p.id)}
    </article>`).join('');
}

const errorEn = (id, texto) => window.vtPartido.errorEn(lista, id, texto);

async function cargar() {
  const r = await window.vtPartido.llamar('abiertos');
  if (!r.ok) {
    window.vtCargando.fallo(lista, r, cargar);
    return;
  }
  miId = r.datos.yo;
  soyAdmin = Boolean(r.datos.soyAdmin);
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
  window.vtCargando.ir(`/partido?id=${id}&volver=${encodeURIComponent(vtEstadoUrl.aqui())}`);
}

// Como en /partidos: el partido se pide al servidor antes de componer el
// mensaje, porque el pintado puede tener un minuto y haber cambiado quien va.
// Sin cabecera de «se ha apuntado»: aqui nadie se ha movido.
async function compartir(id) {
  const r = await window.vtPartido.llamar(`uno&id=${Number(id)}`);
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  await window.vtCompartirPartido.compartir(r.datos.partido);
}

async function cancelar(id) {
  const partido = partidos.find((p) => p.id === Number(id));
  if (!partido) return;
  const r = await window.vtPartido.confirmarCancelacion(partido);
  if (!r) return;
  await cargar();
  if (!r.ok) { errorEn(id, r.mensaje); return; }
  window.vtToast('Partido cancelado');
}

const ACCIONES = {
  apuntarme,
  compartir,
  cancelar,
  esperarme: (id) => window.vtPartido.cambiarEspera('esperarme', id, cargar, (texto) => errorEn(id, texto)),
  'no-esperarme': (id) => window.vtPartido.cambiarEspera('no-esperarme', id, cargar, (texto) => errorEn(id, texto))
};

window.vtPartido.escuchar(lista, ACCIONES, (boton) => boton.dataset.id);

window.vtCargando.arranque(cargar, 'Buscando partidos');
