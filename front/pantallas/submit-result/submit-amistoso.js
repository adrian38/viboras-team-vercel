// /submit-result con «Ranking | Amistoso» (fase 5 de ai_context/amistosos.md).
// Ranking es el primero y el de entrada; Amistoso no cuenta para nada y lo
// guarda `amistosos-a-mano` (api/_amistosos-a-mano.js).
//
// En Amistoso, cada puesto puede ser un invitado: «Es un invitado» cambia el
// buscador de socios por su nombre y su nivel, sin ninguno marcado (elegirlo
// por el seria inventarselo). Sin contacto: ese solo lo da el invitado. Con
// una convocatoria (`?previsto=`) no hay invitados: los cuatro son los suyos.
;(function () {
  const el = vtDom.el
  const PUESTOS = ['p1a', 'p1b', 'p2a', 'p2b']
  // La escala de siempre (front/comun/vt-categorias.js), de abajo arriba: son
  // los niveles que el servidor acepta de un invitado (NIVELES en
  // api/_partidos.js).
  const NIVELES = window.TIER_DEFINITIONS.map((t) => t.title).reverse()
  const NOTAS = {
    ranking: '',
    amistoso: 'No cuenta para el ranking. Cada puesto puede ser un invitado, y el marcador puede quedarse a medias.'
  }
  let tipo = 'ranking'
  let cuenta = 0
  const activo = () => tipo === 'amistoso'

  function montarTipo(caja, nota, alCambiar) {
    for (const [valor, texto, icono] of [['ranking', 'Ranking', 'emoji_events'], ['amistoso', 'Amistoso', 'group']]) {
      caja.append(
        el('input', { type: 'radio', name: 'tipoSubida', id: `tipo-${valor}`, value: valor, checked: valor === 'ranking' }),
        el('label', { class: 'vt-segmentos__opcion', for: `tipo-${valor}` },
          el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true' }, icono), texto))
    }
    caja.addEventListener('change', () => {
      tipo = caja.querySelector('input:checked').value
      nota.textContent = NOTAS[tipo]
      nota.hidden = !NOTAS[tipo]
      alCambiar()
    })
  }

  function huecoDeInvitado(select) {
    cuenta += 1
    const id = `invitado-${cuenta}`
    const quien = select.getAttribute('aria-label')
    const nombre = el('input', { type: 'text', class: 'vt-input', id: `${id}-nombre`, maxlength: '40', autocomplete: 'off' })
    const niveles = el('div', { class: 'vt-casillas' }, NIVELES.map((n) => el('label', { class: 'vt-casilla' },
      el('input', { type: 'radio', name: `${id}-nivel`, value: n }), ' ', el('span', {}, n))))
    const datos = el('div', { class: 'vt-campos', hidden: '' },
      el('div', { class: 'vt-field' }, el('label', { for: nombre.id }, 'Nombre del invitado'), nombre),
      el('fieldset', { class: 'vt-field' }, el('legend', {}, 'Su nivel'), niveles))
    const casilla = el('input', { type: 'checkbox', 'aria-label': `${quien}: es un invitado` })
    const marca = el('label', { class: 'vt-casilla', hidden: '' }, casilla, ' ', el('span', {}, 'Es un invitado'))
    const combo = select.closest('.vt-combo') || select
    casilla.addEventListener('change', () => {
      combo.hidden = casilla.checked
      datos.hidden = !casilla.checked
      if (casilla.checked) nombre.focus()
    })
    combo.after(marca, datos)
    select.vtInvitado = { casilla, marca, datos, nombre, combo }
  }

  // Lo de invitado se ve solo en Amistoso. Al volver a Ranking, el puesto
  // vuelve a ser el buscador de socios.
  function mostrarEn(tarjeta) {
    for (const select of tarjeta.querySelectorAll('select[data-campo]')) {
      const h = select.vtInvitado
      if (!h) continue
      h.marca.hidden = !activo()
      if (!activo() && h.casilla.checked) {
        h.casilla.checked = false
        h.combo.hidden = false
        h.datos.hidden = true
      }
    }
  }

  function prepararTarjeta(tarjeta, conInvitados) {
    if (!conInvitados) return
    for (const clave of PUESTOS) huecoDeInvitado(tarjeta.querySelector(`[data-campo="${clave}"]`))
    mostrarEn(tarjeta)
  }

  // El puesto como lo pide el servidor: el nombre del socio ('' si falta) o
  // el invitado. Lanza un Error con el texto si al invitado le falta algo.
  function leerPuesto(select) {
    const h = select.vtInvitado
    if (!h?.casilla.checked) return select.vtCombo.valorFirme()
    const nombre = h.nombre.value.trim().replace(/\s+/g, ' ')
    const nivel = h.datos.querySelector('input[type=radio]:checked')?.value
    if (nombre.length < 2) throw new Error('Escribe el nombre del invitado.')
    if (!nivel) throw new Error(`Elige el nivel de ${nombre}.`)
    return { invitado: { nombre, nivel } }
  }

  window.vtSubirAmistoso = { activo, montarTipo, prepararTarjeta, mostrarEn, leerPuesto }
})()
