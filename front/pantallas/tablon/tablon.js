// Lo que pinta /tablon.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de tablon.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

// Lee cualquiera con sesion; publicar, editar y borrar es de administradores,
// y lo comprueba el servidor (403 a los demas), no esta pagina.
// Al publicar, el aviso sale en la campanita y como push de todo el grupo:
// api/_tablon.js pasa por crearAviso. Detalle: ai_context/tablon_de_avisos.md
let CATEGORIAS = {};
let avisos = [];
// La categoría vive en la URL para conservarla al volver de un aviso
// personal que abre otra pantalla.
let filtro = vtEstadoUrl.leer('filtro') || 'todos';
let editando = null;
// null = no se toca la foto que ya tenga; '' = quitarla; data URL = la nueva.
let fotoNueva = null;
// La foto que se esta preparando, o null. Mientras hay una no se publica: el
// aviso salia sin ella.
let preparando = null;
// La imagen viaja dentro de la fila (no hay almacenamiento de ficheros), asi
// que sin reescalar una foto de movil no cabria. Se prueban estos pares de
// [lado mas largo, calidad del JPEG] en orden y se sube el primero que cabe:
// una foto normal sale con el primero, y una enorme baja sola en vez de que el
// servidor la rechace despues de pulsar Publicar.
const INTENTOS = [[1600, 0.8], [1600, 0.7], [1280, 0.7], [1024, 0.65], [800, 0.6]];
// Tope del servidor: IMAGEN_MAXIMA en api/_tablon.js. Si cambia alli, cambia
// aqui.
const SUBIDA_MAXIMA = 1400000;

// front/comun/vt-dom.js
const el = vtDom.nodo;

function icono(nombre) {
  const n = el('span', 'ms ms--sm notranslate', nombre);
  n.setAttribute('translate', 'no');
  n.setAttribute('aria-hidden', 'true');
  return n;
}

// front/comun/vt-cuando.js
const fecha = vtCuando.diaYHora;

// ---- Pintar la lista ----

// Solo las categorias que tienen algun aviso: un filtro vacio enseñaria una
// lista vacia y no diria por que.
function pintarFiltros() {
  const caja = document.getElementById('filtros');
  caja.textContent = '';
  const usadas = Object.keys(CATEGORIAS).filter((c) => avisos.some((a) => a.categoria === c));
  // Una categoría de la URL que ya no tiene avisos no tiene botón: «Todos».
  if (filtro !== 'todos' && !usadas.includes(filtro)) elegirFiltro('todos');
  const grupos = [['todos', 'Todos', avisos.length]]
    .concat(usadas.map((c) => [c, CATEGORIAS[c], avisos.filter((a) => a.categoria === c).length]));
  for (const [clave, nombre, cuantos] of grupos) {
    const boton = el('button', 'vt-filtro', `${nombre} (${cuantos})`);
    boton.type = 'button';
    boton.setAttribute('aria-pressed', String(clave === filtro));
    boton.addEventListener('click', () => { elegirFiltro(clave); pintar(); });
    caja.appendChild(boton);
  }
}

function elegirFiltro(clave) {
  filtro = clave;
  vtEstadoUrl.poner({ filtro: clave === 'todos' ? null : clave });
}

function herramientasDeAviso(a) {
  const caja = el('div', 'vt-botones aviso__herramientas');
  const editar = el('button', 'vt-btn vt-btn--ghost vt-btn--sm', 'Editar');
  editar.type = 'button';
  editar.addEventListener('click', () => abrirEdicion(a));
  const quitar = el('button', 'vt-btn vt-btn--danger vt-btn--sm', 'Borrar');
  quitar.type = 'button';
  quitar.addEventListener('click', () => vtDom.unaVez(quitar, () => borrar(a)));
  caja.appendChild(editar);
  caja.appendChild(quitar);
  return caja;
}

function cabezaDeAviso(a, esAdmin) {
  const cabeza = el('div', 'aviso__cabeza');
  cabeza.appendChild(el('span', 'vt-badge', CATEGORIAS[a.categoria] || a.categoria));
  const cuando = el('span', 'vt-small');
  cuando.appendChild(icono('schedule'));
  cuando.appendChild(document.createTextNode(` ${fecha(a.cuando)}`));
  cabeza.appendChild(cuando);
  if (a.editado) cabeza.appendChild(el('span', 'vt-small', `· editado el ${fecha(a.editado)}`));
  if (esAdmin) cabeza.appendChild(herramientasDeAviso(a));
  return cabeza;
}

// La foto no viene en la lista (seria megas de base64): se pide por su id
// cuando la tarjeta se acerca a la pantalla. Quien la pone a mirar es
// `pintar()`, con la tarjeta ya metida en el documento: un
// IntersectionObserver sobre un elemento suelto no avisa nunca.
function fotoDeAviso(a) {
  const img = el('img', 'aviso__foto');
  img.alt = `Foto del aviso: ${a.titulo}`;
  img.dataset.aviso = String(a.id);
  // Tocarla la abre entera: en la tarjeta va limitada a 70vh y un cartel con
  // letra pequena no se lee ahi. El visor es comun (front/comun/vt-visor.js).
  vtVisor.enlazar(img, 'Ver la foto a pantalla completa');
  return img;
}

const observador = new IntersectionObserver((entradas) => {
  for (const e of entradas) {
    if (!e.isIntersecting) continue;
    observador.unobserve(e.target);
    cargarFoto(e.target);
  }
}, { rootMargin: '200px' });

const cargarFoto = (img) => vtCargando.imagen(img,
  async () => (await vtApi.pedir(`/api/tablon?action=imagen&id=${img.dataset.aviso}`, { velo: false })).imagen, 'No se pudo cargar la foto.');

function pintarAviso(a, esAdmin) {
  const caja = el('article', a.categoria === 'importante' ? 'vt-panel aviso aviso--importante' : 'vt-panel aviso');
  caja.appendChild(cabezaDeAviso(a, esAdmin));
  caja.appendChild(el('h2', 'aviso__titulo', a.titulo));
  if (a.tieneImagen) caja.appendChild(fotoDeAviso(a));
  caja.appendChild(el('p', 'aviso__texto', a.texto));
  if (a.autor) {
    const pie = el('p', 'aviso__autor');
    pie.appendChild(icono('verified'));
    pie.appendChild(document.createTextNode(`Publicado por ${a.autor}`));
    caja.appendChild(pie);
  }
  return caja;
}

let soyAdmin = false;

function pintar() {
  pintarFiltros();
  const lista = document.getElementById('lista');
  lista.textContent = '';
  const visibles = filtro === 'todos' ? avisos : avisos.filter((a) => a.categoria === filtro);
  if (!visibles.length) {
    lista.appendChild(el('p', 'vt-vacio', avisos.length
      ? 'Nada en esta categoría.'
      : 'Todavía no hay avisos en el tablón.'));
    return;
  }
  visibles.forEach((a) => lista.appendChild(pintarAviso(a, soyAdmin)));
  lista.querySelectorAll('.aviso__foto').forEach((img) => observador.observe(img));
}

async function cargar() {
  const lista = document.getElementById('lista');
  try {
    const datos = await vtApi.pedir('/api/tablon?action=lista', undefined, 'No se pudo cargar el tablón.');
    CATEGORIAS = datos.categorias;
    avisos = datos.avisos;
    // Aqui y no antes: sin las categorias, «Nuevo aviso» abriria un
    // formulario con el desplegable vacio.
    document.getElementById('panel').hidden = !soyAdmin;
    pintar();
  } catch (e) {
    vtCargando.fallo(lista, e, cargar);
  }
}

// ---- Formulario de administrador ----

function opcionesDeCategoria() {
  const select = document.getElementById('categoria');
  select.textContent = '';
  for (const [valor, nombre] of Object.entries(CATEGORIAS)) {
    const op = el('option', null, nombre);
    op.value = valor;
    select.appendChild(op);
  }
}

function verFormulario(abierto) {
  document.getElementById('formulario').hidden = !abierto;
  document.getElementById('btnNuevo').hidden = abierto;
}

function limpiarFoto() {
  document.getElementById('foto').value = '';
  document.getElementById('previa').hidden = true;
  document.getElementById('previa').removeAttribute('src');
  document.getElementById('btnQuitarFoto').hidden = true;
  document.getElementById('estadoFoto').textContent = '';
  document.getElementById('errorFoto').textContent = '';
  fotoNueva = null;
  if (preparando) document.getElementById('btnPublicar').disabled = false;
  preparando = null;
}

// Sin foto elegida, en una edicion queda la que ya tuviera el aviso.
function ofrecerCambiarFoto() {
  if (!editando || !editando.tieneImagen) return;
  document.getElementById('estadoFoto').textContent = 'Este aviso ya tiene foto. Elige otra para cambiarla.';
  document.getElementById('btnQuitarFoto').hidden = false;
}

function abrirAlta() {
  editando = null;
  opcionesDeCategoria();
  document.getElementById('titulo').value = '';
  document.getElementById('texto').value = '';
  document.getElementById('categoria').value = 'general';
  window.vtControles?.actualizar(document.getElementById('categoria'));
  document.getElementById('estadoForm').textContent = '';
  document.getElementById('errorForm').textContent = '';
  document.getElementById('btnPublicar').textContent = 'Publicar aviso';
  limpiarFoto();
  verFormulario(true);
  document.getElementById('titulo').focus();
}

// Editar no reenvia el aviso a nadie (api/_tablon.js, editar): corregir una
// falta no es una novedad.
function abrirEdicion(a) {
  editando = a;
  opcionesDeCategoria();
  document.getElementById('titulo').value = a.titulo;
  document.getElementById('texto').value = a.texto;
  document.getElementById('categoria').value = a.categoria;
  window.vtControles?.actualizar(document.getElementById('categoria'));
  document.getElementById('estadoForm').textContent = '';
  document.getElementById('errorForm').textContent = '';
  document.getElementById('btnPublicar').textContent = 'Guardar cambios';
  limpiarFoto();
  ofrecerCambiarFoto();
  verFormulario(true);
  document.getElementById('titulo').focus();
}

// El fichero elegido, ya decodificado y listo para dibujar en un lienzo.
function cargarImagen(fichero) {
  return new Promise((listo, fallo) => {
    const lector = new FileReader();
    lector.onerror = () => fallo(new Error('No se pudo leer la foto.'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => fallo(new Error('Ese fichero no es una imagen.'));
      img.onload = () => listo(img);
      img.src = lector.result;
    };
    lector.readAsDataURL(fichero);
  });
}

// Un intento: reduce al lado pedido y pasa a JPEG con esa calidad.
function aDataUrl(img, lado, calidad) {
  const escala = Math.min(1, lado / Math.max(img.width, img.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
  return lienzo.toDataURL('image/jpeg', calidad);
}

// Devuelve el data URL del primer intento de INTENTOS que cabe en el tope del
// servidor. Si ni el ultimo cabe, la foto no sirve y se dice aqui.
async function reescalar(fichero) {
  const img = await cargarImagen(fichero);
  for (const [lado, calidad] of INTENTOS) {
    const url = aDataUrl(img, lado, calidad);
    if (url.length <= SUBIDA_MAXIMA) return url;
  }
  throw new Error('La foto pesa demasiado incluso reducida. Prueba con otra.');
}

async function elegirFoto() {
  const fichero = document.getElementById('foto').files[0];
  const estado = document.getElementById('estadoFoto');
  if (!fichero) return;
  document.getElementById('errorFoto').textContent = '';
  estado.textContent = 'Preparando la foto…';
  preparando = fichero;
  document.getElementById('btnPublicar').disabled = true;
  try {
    const lista = await reescalar(fichero);
    if (preparando !== fichero) return;
    fotoNueva = lista;
    const previa = document.getElementById('previa');
    previa.src = fotoNueva;
    previa.hidden = false;
    document.getElementById('btnQuitarFoto').hidden = false;
    estado.textContent = `Lista: ${Math.round(fotoNueva.length / 1024)} KB.`;
  } catch (e) {
    if (preparando !== fichero) return;
    // La de antes tampoco se queda a la vista: no es la que se publicaria.
    limpiarFoto();
    ofrecerCambiarFoto();
    document.getElementById('errorFoto').textContent = e.message;
  }
  preparando = null;
  document.getElementById('btnPublicar').disabled = false;
}

// Quitar la foto en una edicion tiene que llegar al servidor como '' (quitala)
// y no como null (dejala): son dos cosas distintas.
function quitarFoto() {
  const teniaFoto = editando && editando.tieneImagen;
  limpiarFoto();
  if (teniaFoto) {
    fotoNueva = '';
    document.getElementById('estadoFoto').textContent = 'Se quitará la foto al guardar.';
  }
}

function cuerpoDelAviso() {
  const cuerpo = {
    titulo: document.getElementById('titulo').value.trim(),
    texto: document.getElementById('texto').value.trim(),
    categoria: document.getElementById('categoria').value
  };
  // Sin `imagen` en el cuerpo, el servidor deja la que hubiera.
  if (fotoNueva !== null) cuerpo.imagen = fotoNueva;
  else if (!editando) cuerpo.imagen = '';
  return cuerpo;
}

async function guardar() {
  const estado = document.getElementById('estadoForm');
  const error = document.getElementById('errorForm');
  error.textContent = '';
  const boton = document.getElementById('btnPublicar');
  const cuerpo = cuerpoDelAviso();
  if (cuerpo.titulo.length < 3) { error.textContent = 'Pon un título.'; return; }
  if (cuerpo.texto.length < 5) { error.textContent = 'Escribe el mensaje.'; return; }
  if (editando) cuerpo.id = editando.id;
  boton.disabled = true;
  estado.textContent = editando ? 'Guardando…' : 'Publicando y avisando al grupo…';
  try {
    await vtApi.pedir(`/api/tablon?action=${editando ? 'editar' : 'crear'}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo)
    });
    verFormulario(false);
    await cargar();
    window.vtToast(editando ? 'Aviso guardado' : 'Aviso publicado');
  } catch (e) {
    error.textContent = e.message;
  } finally {
    estado.textContent = '';
    boton.disabled = false;
  }
}

async function borrar(a) {
  if (!await vtDialogo.confirmar({ titulo: `¿Borrar «${a.titulo}»?`, texto: 'No se puede deshacer.', aceptar: 'Borrar', peligro: true })) return;
  try {
    await vtApi.pedir('/api/tablon?action=borrar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: a.id })
    });
    window.vtToast('Aviso borrado');
  } catch (e) {
    vtDialogo.avisar(e.message);
  }
  await cargar();
}

document.getElementById('btnNuevo').addEventListener('click', abrirAlta);
document.getElementById('btnCancelar').addEventListener('click', () => verFormulario(false));
document.getElementById('btnPublicar').addEventListener('click', guardar);
document.getElementById('foto').addEventListener('change', elegirFoto);
document.getElementById('btnQuitarFoto').addEventListener('click', quitarFoto);

// auth-client.js va con defer: window.vtMe existe en DOMContentLoaded.
document.addEventListener('DOMContentLoaded', () => {
  vtCargando.arranque(async () => {
    const me = await window.vtMe;
    soyAdmin = Boolean(me && me.role === 'admin');
    await cargar();
  }, 'Cargando el tablón');
});
