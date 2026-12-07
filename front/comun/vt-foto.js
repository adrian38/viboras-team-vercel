// La foto de un jugador dentro de su circulo de iniciales: /cuenta, /jugador
// y /comunidad. El circulo sigue siendo el de cada pantalla (.inicial,
// .jugador__iniciales); esto solo le pone la clase .vt-foto de theme.css y un
// <img> encima de las iniciales, que siguen debajo por si la foto no llega.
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
  img.onerror = () => img.remove()
  if(nombreParaAmpliar) img.addEventListener('load', () => ponerAmpliacion(nodo, img, nombreParaAmpliar), { once: true })
  img.src = '/api/perfil?action=foto&id=' + encodeURIComponent(id) + '&v=' + encodeURIComponent(version)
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

window.vtFoto = {pintar, preparar, guardar, iniciales}

})()
