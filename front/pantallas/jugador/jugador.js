// /jugador?id=N: el perfil de otro jugador, el que se abre tocando su tarjeta
// en /comunidad. Solo lectura. Los datos salen de /api/perfil?action=jugador,
// que deja fuera todo lo personal; las tarjetas las pintan las funciones de
// /cuenta (cuenta-perfil.js y cuenta-rating.js), no una copia.
// Detalle: ai_context/perfil_publico_de_jugador.md
;(function(){

const $ = (id) => document.getElementById(id)
// «Los dos», como el botón de /cuenta donde cada uno lo elige.
const LADOS = {drive: 'Drive', reves: 'Revés', ambos: 'Los dos'}
const params = new URLSearchParams(window.location.search)

function pintarIdentidad(j){
  document.title = j.nombre + ' · Viboras Team'
  $('pInicial').innerText = window.vtFoto.iniciales(j.nombre)
  window.vtFoto.pintar($('pInicial'), j.id, j.foto, j.nombre)
  $('pNombre').innerText = j.nombre
  $('pLado').innerText = LADOS[j.lado] || j.lado
  // Sin horarios en el formulario de alta no hay chip: nada de relleno.
  if(j.horarios){
    $('pHorarios').innerText = j.horarios
    $('pHorarios').hidden = false
  }
  const aqui = '/jugador?id=' + j.id + (params.get('volver') ? '&volver=' + encodeURIComponent(params.get('volver')) : '')
  $('pEvolucion').href = '/players?player=' + encodeURIComponent(j.nombre) + '&volver=' + encodeURIComponent(aqui)
}

// Cuantos le siguen y el boton de seguirle, que no sale en mi propio perfil.
function pintarSeguir(j){
  const pintar = () => {
    $('pSeguidores').innerText = window.vtSeguir.cuantos(j.seguidores)
    $('pSeguidores').hidden = !j.seguidores
  }
  pintar()
  const seguir = window.vtSeguir.crear(j, pintar)
  $('pSeguir').replaceChildren(...(seguir ? [seguir.boton, seguir.nota] : []))
}

async function cargar(){
  const id = params.get('id') || ''
  // vtApi.pedir: con el fetch suelto, un fallo de red dejaba la pantalla en
  // «Cargando» para siempre; ahora dice que no se pudo.
  let json
  try{
    json = await vtApi.pedir('/api/perfil?action=jugador&id=' + encodeURIComponent(id), {headers:{accept:'application/json'}}, 'No se pudo cargar este jugador.')
  }catch(err){
    vtCargando.fallo($('estado'), err, cargar)
    return
  }
  pintarIdentidad(json.jugador)
  pintarSeguir(json.jugador)
  window.vtPerfil.pintarPartidos(json.partidos)
  window.vtPerfil.pintarValoracion(json.valoraciones)
  $('estado').hidden = true
  $('perfil').hidden = false
  // Se espera, como en /cuenta: la tarjeta de rating y las estrellas tienen
  // que estar antes de quitar el velo. Si falla, lo dice ella misma.
  await window.pintarRating(json.jugador.nombre, json.jugador.salida)
}

document.addEventListener('DOMContentLoaded', () => {
  vtCargando.arranque(cargar, 'Cargando el perfil')
})

})()
