// El marcador de un partido al mejor de tres: los sets de cada pareja y la
// casilla del super tie-break. Lo usan /submit-result (cada tarjeta) y el
// editor de /history, que hasta el 2026-12-07 tenian cada uno el suyo: solo
// el de /submit-result frenaba al escribir un set de mas de 7 juegos.
// El aspecto es .vt-marcador de theme.css; detalle en
// ai_context/catalogo_de_componentes.md.
//
// vtMarcador.crear({ valores, stb, alAvisar }) devuelve el nodo:
//   valores  { s11, s12, s13, s21, s22, s23 } con lo que ya hay.
//   stb      true o false pinta la casilla, marcada o no. null la quita
//            para los formatos históricos.
//   unSet    representa un partido histórico al mejor de un set.
//   alAvisar recibe el motivo cuando se rechaza lo tecleado, y '' cuando
//            vuelve a valer.
// vtMarcador.leer(nodo) devuelve { s11 … s23, format }, con format null si
// no habia casilla.
;(function(){

const SETS = [1, 2, 3]
const EQUIPOS = [1, 2]
const TOPE_SET = 7
const TOPE_STB = 99

function nodo(tag, clase, texto){
  const n = document.createElement(tag)
  if(clase) n.className = clase
  if(texto) n.textContent = texto
  return n
}

function cabecera(sets){
  const fila = nodo('div', 'vt-marcador__fila')
  fila.setAttribute('aria-hidden', 'true')
  fila.append(nodo('span'), ...sets.map((set) => nodo('span', 'vt-marcador__set', 'Set ' + set)))
  return fila
}

function filaDeEquipo(equipo, valores, sets){
  const fila = nodo('div', 'vt-marcador__fila')
  fila.append(nodo('span', 'vt-marcador__equipo', 'Equipo ' + equipo))
  for(const set of sets){
    const clave = 's' + equipo + set
    const entrada = nodo('input', 'vt-input vt-marcador__juegos')
    Object.assign(entrada, { type: 'text', inputMode: 'numeric', name: clave, autocomplete: 'off' })
    entrada.dataset.campo = clave
    entrada.setAttribute('aria-label', 'Equipo ' + equipo + ', set ' + set)
    entrada.value = entrada.dataset.ultimo = valores[clave] ?? ''
    fila.append(entrada)
  }
  return fila
}

function casillaStb(marcada){
  const caja = nodo('div', 'vt-raya')
  const etiqueta = nodo('label', 'vt-casilla')
  const casilla = nodo('input')
  Object.assign(casilla, { type: 'checkbox', name: 'stb', checked: Boolean(marcada) })
  casilla.dataset.campo = 'stb'
  etiqueta.append(casilla, 'Set 3 es super tie-break')
  caja.append(etiqueta)
  return caja
}

const campo = (raiz, clave) => raiz.querySelector('[data-campo="' + clave + '"]')

function tope(raiz, entrada){
  const stb = campo(raiz, 'stb')
  if(!stb) return raiz.classList.contains('vt-marcador--un-set') ? TOPE_SET : Infinity
  return entrada.dataset.campo.endsWith('3') && stb.checked ? TOPE_STB : TOPE_SET
}

// Solo cifras, sin ceros delante, y nunca por encima del tope: lo que se
// pasa se deshace y se dice por que.
function vigilar(raiz, alAvisar){
  for(const entrada of raiz.querySelectorAll('.vt-marcador__juegos')){
    entrada.addEventListener('input', () => {
      const limpio = entrada.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
      const maximo = tope(raiz, entrada)
      if(Number(limpio) > maximo){
        entrada.value = entrada.dataset.ultimo || ''
        const motivo = maximo === TOPE_STB ? 'Un super tie-break no llega a 100 puntos.' : 'Un set no pasa de 7 juegos.'
        const ayuda = entrada.dataset.campo.endsWith('3') && campo(raiz, 'stb') && maximo === TOPE_SET
          ? ' Si el tercero fue un super tie-break, marca su casilla.' : ''
        alAvisar(motivo + ayuda)
        return
      }
      entrada.value = entrada.dataset.ultimo = limpio
      alAvisar('')
    })
  }
  campo(raiz, 'stb')?.addEventListener('change', () => {
    for(const clave of ['s13', 's23']){
      const entrada = campo(raiz, clave)
      if(Number(entrada.value) <= tope(raiz, entrada)) continue
      entrada.value = entrada.dataset.ultimo = ''
      alAvisar('El set 3 se queda en blanco. Sin super tie-break no pasa de 7 juegos.')
    }
  })
}

function crear({ valores = {}, stb = false, unSet = false, alAvisar = () => {} } = {}){
  const raiz = nodo('div', 'vt-marcador')
  const sets = unSet ? [1] : SETS
  raiz.classList.toggle('vt-marcador--un-set', unSet)
  raiz.append(cabecera(sets), ...EQUIPOS.map((equipo) => filaDeEquipo(equipo, valores, sets)))
  if(!unSet && stb !== null) raiz.append(casillaStb(stb))
  vigilar(raiz, alAvisar)
  return raiz
}

function leer(raiz){
  const datos = {}
  for(const entrada of raiz.querySelectorAll('.vt-marcador__juegos')) datos[entrada.dataset.campo] = entrada.value.trim()
  const stb = campo(raiz, 'stb')
  datos.format = stb ? (stb.checked ? 'bo3_stb' : 'bo3_regular') : null
  return datos
}

window.vtMarcador = Object.freeze({ crear, leer })

})()
