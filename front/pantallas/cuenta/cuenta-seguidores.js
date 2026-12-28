// «Tus seguidores» de /cuenta: quienes te siguen, cada uno con el enlace a su
// perfil. Los nombres solo salen aqui, para uno mismo; el resto del grupo ve
// cuantos son. Lo llama pintarPerfil() (cuenta-perfil.js).
// Detalle: ai_context/seguir_jugadores.md
;(function(){

const { el, nodo } = window.vtDom

function fila(j){
  const circulo = nodo('span', 'vt-inicial vt-inicial--sm', window.vtFoto.iniciales(j.nombre))
  circulo.setAttribute('aria-hidden', 'true')
  window.vtFoto.pintar(circulo, j.id, j.foto)
  return el('a', {class: 'vt-fila-enlace', href: '/jugador?id=' + j.id + '&volver=%2Fcuenta'},
    el('span', {class: 'vt-fila-enlace__cuerpo'},
      el('span', {class: 'seguidor'}, circulo, el('span', {class: 'vt-fila-enlace__titulo', texto: j.nombre}))),
    el('span', {class: 'ms ms--sm notranslate vt-fila-enlace__flecha', translate: 'no', 'aria-hidden': 'true', texto: 'chevron_right'}))
}

window.pintarSeguidores = function(seguidores){
  document.getElementById('pSinSeguidores').hidden = seguidores.length > 0
  document.getElementById('pConSeguidores').hidden = !seguidores.length
  document.getElementById('pCuantosSeguidores').textContent = window.vtSeguir.cuantos(seguidores.length)
  document.getElementById('pSeguidores').replaceChildren(...seguidores.map(fila))
}

})()
