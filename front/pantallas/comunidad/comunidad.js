// Lo que pinta /comunidad.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de comunidad.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

// El directorio del grupo. Todo lo que se enseña aquí sale de /api/read
// (action=getComunidad): ficha, formulario y opiniones agregadas. Rating y RD
// salen del mismo vt-glicko.js que usa /rating; no hay una copia del motor.
// La foto del circulo la pinta vt-foto.js con la version que trae la lista.
// No salen las horas privadas de /day. Detalle:
// ai_context/comunidad_de_jugadores.md
// «Los dos», como el botón de /cuenta donde cada uno lo elige.
const LADOS = { drive: 'Drive', reves: 'Revés', ambos: 'Los dos' };
let jugadores = [];
// El filtro y la búsqueda viven en la URL (?filtro=, ?q=;
// front/comun/vt-estado-url.js): al volver de /jugador siguen puestos.
let filtro = vtEstadoUrl.leer('filtro') || 'todos';
document.getElementById('buscar').value = vtEstadoUrl.leer('q') || '';

// front/comun/vt-dom.js
const el = vtDom.nodo;

function dato(clave, valor) {
  const caja = el('div', 'dato');
  caja.appendChild(el('span', 'dato__clave', clave));
  caja.appendChild(el('span', 'dato__valor', valor));
  return caja;
}

function datoValoracion(nota) {
  const caja = dato('Calificación', window.vtCalificacion.texto(nota));
  caja.classList.add('dato--calificacion');
  const icono = window.vtCalificacion.estrella();
  icono.setAttribute('class', 'estrella');
  caja.querySelector('.dato__valor').appendChild(icono);
  return caja;
}

function calificacion(j) {
  return window.vtCalificacion.deJugador(j.buenRollo, j.rd);
}

function cabezaDeJugador(j) {
  const cabeza = el('div', 'jugador__cabeza');
  const circulo = el('div', 'vt-inicial', window.vtFoto.iniciales(j.nombre));
  window.vtFoto.pintar(circulo, j.id, j.foto, j.nombre);
  cabeza.appendChild(circulo);
  const identidad = el('div', 'jugador__id');
  const linea = el('div', 'jugador__linea');
  linea.appendChild(el('h2', 'jugador__nombre', j.nombre));
  identidad.appendChild(linea);
  if (j.categoria) identidad.appendChild(el('span', 'vt-badge', j.categoria));
  cabeza.appendChild(identidad);
  const cuentas = el('div', 'jugador__cuentas');
  // El rating con dos decimales y coma, como en /rating, /cuenta y /jugador.
  // Hasta el 2026-12-07 salia «1,679» (miles a la inglesa, que en español se
  // lee 1,7) bajo la etiqueta «Fiabilidad», que en el perfil es el nivel del
  // RD («Media»), no el rating.
  cuentas.appendChild(el('span', 'jugador__numero', Number.isFinite(j.rating) ? j.rating.toFixed(2).replace('.', ',') : '—'));
  cuentas.appendChild(el('span', 'jugador__nota', 'Rating'));
  cabeza.appendChild(cuentas);
  // La flecha de las filas que llevan a otra pantalla: dice que la tarjeta
  // entera se toca, no solo el boton del pie.
  const ir = el('span', 'ms notranslate jugador__ir', 'chevron_right');
  ir.setAttribute('translate', 'no');
  ir.setAttribute('aria-hidden', 'true');
  cabeza.appendChild(ir);
  return cabeza;
}

// Solo las casillas con dato. Quien no rellenó el formulario de alta (las
// cuentas anteriores al 2026-10-17) no tiene nivel ni horarios, y entonces no
// se pinta la casilla en vez de dejarla vacía.
function pintarJugador(j) {
  const caja = el('article', 'vt-card jugador');
  caja.dataset.lado = j.lado;
  caja.dataset.nombre = j.nombre.toLowerCase();
  caja.appendChild(cabezaDeJugador(j));
  const nota = calificacion(j);
  const cantidad = 1 + Number(nota !== null) + Number(Boolean(j.horarios));
  const datos = el('div', `datos datos--${cantidad}`);
  const lado = dato('Lado', LADOS[j.lado] || j.lado);
  lado.classList.add('dato--gold');
  datos.appendChild(lado);
  if (nota !== null) datos.appendChild(datoValoracion(nota));
  if (j.horarios) datos.appendChild(dato('Horarios', j.horarios));
  caja.appendChild(datos);
  const pie = el('div', 'jugador__pie');
  const resumen = resumenDeJugador(j);
  pie.appendChild(resumen.caja);
  // Al perfil publico del jugador (/jugador). Desde el 2026-11-27 la tarjeta
  // entera lleva alli, no solo el boton: el boton queda para el teclado y
  // como pista de que se puede tocar. «Ver evolución» (/players) se fue
  // dentro de ese perfil. ai_context/perfil_publico_de_jugador.md
  const perfil = el('a', 'vt-btn vt-btn--sm jugador__accion', 'Ver perfil');
  perfil.href = `/jugador?id=${encodeURIComponent(j.id)}&volver=${encodeURIComponent(vtEstadoUrl.aqui())}`;
  const flecha = el('span', 'ms ms--sm notranslate', 'chevron_right');
  flecha.setAttribute('translate', 'no');
  flecha.setAttribute('aria-hidden', 'true');
  perfil.appendChild(flecha);
  const botones = el('div', 'jugador__botones');
  botones.appendChild(perfil);
  pie.appendChild(botones);
  caja.appendChild(pie);
  ponerSeguir(caja, botones, resumen.seguidores, j);
  // Un clic en la tarjeta y no una capa ::after sobre el enlace: el :active
  // de .vt-btn lleva transform, que encoge esa capa al boton en mitad del
  // toque y el clic se pierde.
  caja.addEventListener('click', (e) => {
    if (e.target.closest('a, button')) return;
    window.location.href = perfil.href;
  });
  return caja;
}

// Lo de la izquierda del pie: sus partidos y, si le sigue alguien, cuantos.
function resumenDeJugador(j) {
  const caja = el('div', 'jugador__resumen');
  caja.appendChild(el('span', 'jugador__partidos', j.partidos ? `${j.ganados} ${j.ganados === 1 ? 'ganado' : 'ganados'} de ${j.partidos}` : 'Aún sin partidos'));
  const seguidores = el('span', 'vt-muted', vtSeguir.cuantos(j.seguidores));
  seguidores.hidden = !j.seguidores;
  caja.appendChild(seguidores);
  return { caja, seguidores };
}

// El botón de seguir, a la izquierda de «Ver perfil», y su rechazo debajo. No sale en mi tarjeta.
function ponerSeguir(caja, botones, seguidores, j) {
  const seguir = vtSeguir.crear(j, () => {
    seguidores.textContent = vtSeguir.cuantos(j.seguidores);
    seguidores.hidden = !j.seguidores;
    // Sin quitar la tarjeta de «Siguiendo» al dejar de seguir: así se puede
    // deshacer. Si era la última, el filtro desaparece y salen todos.
    const antes = filtro;
    pintarFiltros();
    if (filtro !== antes) aplicar();
  });
  if (!seguir) return;
  botones.prepend(seguir.boton);
  caja.appendChild(seguir.nota);
}

// Un filtro por lado de pista y uno por cada categoria actual del rating.
function pintarFiltros() {
  const caja = document.getElementById('filtros');
  caja.textContent = '';
  // De más fuerte a más flojo, como en la tabla de /rating; alfabético dejaba
  // «Avanzado» delante de «Entreno».
  const orden = (window.TIER_DEFINITIONS || []).map((t) => t.title);
  const puesto = (c) => (orden.indexOf(c) === -1 ? orden.length : orden.indexOf(c));
  const categorias = [...new Set(jugadores.map((j) => j.categoria).filter(Boolean))]
    .sort((a, b) => puesto(a) - puesto(b));
  const sigo = jugadores.filter((j) => j.loSigo).length;
  const grupos = [['todos', `Todos (${jugadores.length})`]]
    .concat(sigo ? [['siguiendo', `Siguiendo (${sigo})`]] : [])
    .concat([['drive', 'Drive'], ['reves', 'Revés']].filter(([l]) => jugadores.some((j) => j.lado === l || j.lado === 'ambos')))
    .concat(categorias.map((c) => [`categoria:${c}`, c]));
  // Uno de la URL que ya no existe (una categoría que se quedó vacía): todos.
  if (!grupos.some(([clave]) => clave === filtro)) filtro = 'todos';
  for (const [clave, nombre] of grupos) {
    const boton = el('button', 'vt-filtro', nombre);
    boton.type = 'button';
    boton.setAttribute('aria-pressed', String(clave === filtro));
    boton.addEventListener('click', () => { filtro = clave; pintarFiltros(); aplicar(); });
    caja.appendChild(boton);
  }
}

function pasaElFiltro(j) {
  if (filtro === 'todos') return true;
  if (filtro === 'siguiendo') return j.loSigo === true;
  if (filtro.startsWith('categoria:')) return j.categoria === filtro.slice(10);
  return j.lado === filtro || j.lado === 'ambos';
}

// El filtro y la búsqueda se aplican juntos: elegir «Drive» y escribir un
// nombre tiene que cruzar las dos cosas, no quedarse con la última.
function aplicar() {
  const escrito = document.getElementById('buscar').value;
  vtEstadoUrl.poner({ filtro: filtro === 'todos' ? null : filtro, q: escrito.trim() || null });
  const busca = vtBusqueda.normalizar(escrito);
  const lista = document.getElementById('lista');
  lista.textContent = '';
  const visibles = jugadores.filter((j) => {
    const texto = vtBusqueda.normalizar([j.nombre, j.categoria, LADOS[j.lado]].filter(Boolean).join(' '));
    return pasaElFiltro(j) && texto.includes(busca);
  });
  if (!visibles.length) {
    lista.appendChild(el('p', 'vt-vacio', 'Ningún jugador encaja con eso.'));
    return;
  }
  visibles.forEach((j) => lista.appendChild(pintarJugador(j)));
}

async function cargar() {
  const lista = document.getElementById('lista');
  try {
    const json = await vtApi.pedir('/api/read?action=getComunidad&ts=' + Date.now(), undefined, 'No se pudo cargar la comunidad.');
    const nombres = json.jugadores.map((j) => j.nombre);
    const [, , partidos] = await Promise.all([window.vtNivel.listo, window.vtInicial.listo, window.vtGlicko.leerPartidos()])
      .catch(() => { throw new Error('No se pudo cargar el nivel de los jugadores.'); });
    // Con la fecha de hoy, no la del ultimo partido: si no, la fiabilidad y
    // la calificacion que se ven aqui no son las de /cuenta ni las de
    // /ranking (ai_context/calificacion_de_estrellas.md).
    const ratings = new Map(window.vtGlicko.calcularRatings(nombres, partidos, window.vtGlicko.hoyIso()).map((r) => [r.name, r]));
    jugadores = json.jugadores.map((j) => {
      const r = ratings.get(j.nombre) || {};
      return { ...j, rating: r.rating, rd: r.rd, categoria: window.categoriaDeRating(r.rating) };
    });
    document.getElementById('cuantos').textContent = `${jugadores.length} en activo`;
    pintarFiltros();
    aplicar();
  } catch (e) {
    vtCargando.fallo(lista, e, cargar);
  }
}

document.getElementById('buscar').addEventListener('input', aplicar);
document.addEventListener('DOMContentLoaded', () => {
  vtCargando.arranque(cargar, 'Cargando la comunidad');
});
