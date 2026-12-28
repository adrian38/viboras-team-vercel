// La foto de un jugador dentro de su circulo de iniciales, en toda la
// aplicacion. El circulo es .vt-inicial de theme.css; esto le pone la clase
// .vt-foto y un <img> encima de las iniciales, que siguen debajo por si la foto
// no llega. Con un nodo ya puesto, `pintar`; en una plantilla de texto, `html`.
//
// Las imagenes las sirve /api/perfil?action=foto (api/_foto.js). Detalle:
// ai_context/fotos_de_jugador.md
;(function(){

// Lado del cuadrado que se sube. El circulo mas grande mide 56 px; 384 cubre
// pantallas de densidad 3 con margen y pesa unos 30-60 KB en JPEG.
const LADO = 384
const CALIDADES = [0.85, 0.75, 0.6]
// Tope del servidor: FOTO_MAXIMA en api/_foto.js. Si cambia alli, cambia aqui.
const SUBIDA_MAXIMA = 300000

const direccion = (id, version) =>
  '/api/perfil?action=foto&id=' + encodeURIComponent(id) + '&v=' + encodeURIComponent(version)

// Una foto que no llega se quita y quedan las iniciales. Se escucha en el
// documento porque `html` no tiene nodo al que ponerle el aviso; un error de
// carga no sube, pero si se captura.
document.addEventListener('error', (ev) => {
  if(ev.target instanceof HTMLImageElement && ev.target.matches('.vt-foto > img')) ev.target.remove()
}, true)

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')

// El circulo entero en HTML, con la foto si la hay. `clases` son las de su
// tamano (.vt-inicial--sm, .vt-plaza__ficha). El lector de pantalla se lo
// salta: el nombre va siempre escrito al lado.
function html(nombre, id, version, clases = ''){
  const foto = id && version
    ? `<img src="${escapar(direccion(id, version))}" alt="" decoding="async" loading="lazy">` : ''
  return `<span class="vt-inicial vt-foto ${clases}" aria-hidden="true">${escapar(iniciales(nombre))}${foto}</span>`
}

// Pone la foto del jugador `id` en `nodo` si `version` dice que la tiene, y
// quita la que hubiera si no. Llamarla DESPUES de escribir las iniciales:
// innerText borra el <img>.
function pintar(nodo, id, version, nombreParaAmpliar){
  if(!nodo) return
  nodo.classList.add('vt-foto')
  const vieja = nodo.querySelector(':scope > img')
  if(vieja) vieja.remove()
  nodo.querySelector(':scope > .vt-foto__ampliar')?.remove()
  if(!id || !version) return
  const img = document.createElement('img')
  img.alt = ''
  img.decoding = 'async'
  img.loading = 'lazy'
  if(nombreParaAmpliar) img.addEventListener('load', () => ponerAmpliacion(nodo, img, nombreParaAmpliar), { once: true })
  img.src = direccion(id, version)
  nodo.appendChild(img)
}

function ponerAmpliacion(nodo, img, nombre){
  if(img.parentNode !== nodo) return
  const boton = document.createElement('button')
  boton.type = 'button'
  boton.className = 'vt-foto__ampliar'
  boton.setAttribute('aria-label', 'Ampliar foto de ' + nombre)
  boton.setAttribute('aria-haspopup', 'dialog')
  boton.onclick = () => window.vtVisor.abrir(img, 'Foto de ' + nombre, { controles: true })
  nodo.appendChild(boton)
}

function cargarImagen(fichero){
  return new Promise((listo, fallo) => {
    const url = URL.createObjectURL(fichero)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); listo(img) }
    img.onerror = () => { URL.revokeObjectURL(url); fallo(new Error('Ese fichero no es una imagen.')) }
    img.src = url
  })
}

// El centro de la foto, cuadrado y reducido a LADO, en JPEG. El circulo
// recorta igual (object-fit:cover), asi que lo que se ve es lo que se sube.
async function preparar(fichero){
  const img = await cargarImagen(fichero)
  const corte = Math.min(img.naturalWidth, img.naturalHeight)
  const lado = Math.min(LADO, corte)
  const lienzo = document.createElement('canvas')
  lienzo.width = lado
  lienzo.height = lado
  lienzo.getContext('2d').drawImage(img,
    (img.naturalWidth - corte) / 2, (img.naturalHeight - corte) / 2, corte, corte,
    0, 0, lado, lado)
  for(const calidad of CALIDADES){
    const url = lienzo.toDataURL('image/jpeg', calidad)
    if(url.length <= SUBIDA_MAXIMA) return url
  }
  throw new Error('La foto pesa demasiado incluso reducida. Prueba con otra.')
}

// Sube la foto propia ('' la quita). Devuelve la version nueva, o null.
async function guardar(foto){
  const json = await window.vtApi.pedir('/api/perfil?action=foto', {
    method: 'POST',
    headers: {'content-type': 'application/json', accept: 'application/json'},
    body: JSON.stringify({foto})
  }, 'No se pudo guardar la foto.')
  return json.foto
}

// Las iniciales del circulo: la primera letra de las dos primeras palabras,
// o «?» sin nombre. Hasta el 2026-12-07 /cuenta, /jugador y /comunidad tenian
// cada una su copia, y solo la de /cuenta sabia que hacer con un nombre vacio.
function iniciales(nombre){
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean)
  if(!partes.length) return '?'
  return partes.slice(0, 2).map((p) => p[0]).join('').toUpperCase()
}

window.vtFoto = {pintar, html, preparar, guardar, iniciales}

})()
