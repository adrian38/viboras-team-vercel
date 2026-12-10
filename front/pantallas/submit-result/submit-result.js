// Cada tarjeta es un partido completo con sus parejas y su marcador.
;(function () {
  const $ = (id) => document.getElementById(id)
  const parametros = new URLSearchParams(location.search)
  const previsto = Number(parametros.get('previsto')) || null
  const regreso = window.vtVolver.poner(document.querySelector('.vt-volver'))
  // Un amistoso convocado se apunta en el panel de su /partido (fase 4 de
  // ai_context/amistosos.md): alli estan sus plazas, invitados incluidos.
  if (previsto >= 1000000) {
    location.replace(`/partido?id=${previsto}&resultado=1&volver=${encodeURIComponent(regreso)}`)
    return
  }
  const jugadores = ['p1a', 'p1b', 'p2a', 'p2b']
  const lista = $('resultados')
  const guardar = $('guardarResultado')
  const otro = $('otroResultado')
  const campo = (tarjeta, clave) => tarjeta.querySelector('[data-campo="' + clave + '"]')
  let nombres = []
  let enviando = false
  const guardarLote = vtResultados.prepararLote()
  const guardarAmistosos = vtResultados.prepararLote('/api/partidos?action=amistosos-a-mano')

  function aviso(texto, tarjeta) {
    const caja = $('aviso')
    if (tarjeta) tarjeta.append(caja)
    else $('formResultados').insertBefore(caja, otro.parentElement)
    caja.textContent = texto
    caja.hidden = !texto
    if (texto) caja.scrollIntoView({ block: 'center' })
  }

  // El marcador es vtMarcador (front/comun/vt-marcador.js): frena al
  // escribir un set de mas de 7 juegos y dice el motivo en esta tarjeta.
  function montarMarcador(tarjeta) {
    const marcador = window.vtMarcador.crear({
      alAvisar: (texto) => {
        if (texto) aviso(texto, tarjeta)
        else if ($('aviso').parentElement === tarjeta) aviso('')
      }
    })
    tarjeta.querySelector('[data-marcador]').replaceWith(marcador)
  }

  function rotularTarjetas() {
    const tarjetas = [...lista.children]
    tarjetas.forEach((tarjeta, i) => {
      tarjeta.querySelector('[data-titulo]').textContent = 'Partido ' + (i + 1)
      tarjeta.querySelector('[data-quitar]').hidden = tarjetas.length === 1
      tarjeta.querySelector('[data-quitar]').setAttribute('aria-label', 'Quitar partido ' + (i + 1))
    })
    guardar.textContent = tarjetas.length === 1 ? 'Guardar resultado' : 'Guardar ' + tarjetas.length + ' resultados'
  }

  function crearTarjeta(valores) {
    const tarjeta = $('plantillaResultado').content.firstElementChild.cloneNode(true)
    lista.append(tarjeta)
    jugadores.forEach((clave, i) => {
      vtResultados.montarJugador(campo(tarjeta, clave), nombres, valores[i])
    })
    vtSubirAmistoso.prepararTarjeta(tarjeta, !previsto)
    tarjeta.querySelector('[data-quitar]').addEventListener('click', () => {
      aviso('')
      const siguiente = tarjeta.nextElementSibling || tarjeta.previousElementSibling
      tarjeta.remove()
      rotularTarjetas()
      siguiente?.querySelector('[data-titulo]').focus()
    })
    montarMarcador(tarjeta)
    rotularTarjetas()
    return tarjeta
  }

  function nombresDe(tarjeta) {
    return jugadores.map((clave) => campo(tarjeta, clave).vtCombo.valorFirme())
  }

  // En Amistoso un puesto puede ser un invitado (submit-amistoso.js).
  function leerAmistoso(tarjeta, date) {
    const puestos = jugadores.map((clave) => vtSubirAmistoso.leerPuesto(campo(tarjeta, clave)))
    if (puestos.some((p) => !p)) throw new Error('Elige los cuatro jugadores.')
    const socios = puestos.filter((p) => typeof p === 'string')
    if (new Set(socios).size !== socios.length) throw new Error('Cada jugador solo puede estar en una pareja del partido.')
    const datos = { date }
    jugadores.forEach((clave, i) => { datos[clave] = puestos[i] })
    return Object.assign(datos, window.vtMarcador.leer(tarjeta.querySelector('.vt-marcador')))
  }

  function leerTarjeta(tarjeta, date) {
    if (vtSubirAmistoso.activo()) return leerAmistoso(tarjeta, date)
    const nombres = nombresDe(tarjeta)
    if (nombres.some((nombre) => !nombre)) throw new Error('Elige los cuatro jugadores.')
    if (new Set(nombres).size !== 4) throw new Error('Cada jugador solo puede estar en una pareja del partido.')
    const datos = { date }
    jugadores.forEach((clave, i) => { datos[clave] = nombres[i] })
    return Object.assign(datos, window.vtMarcador.leer(tarjeta.querySelector('.vt-marcador')))
  }

  function leerResultados(tarjetas) {
    const fecha = $('date').value
    if (!fecha) { aviso('Selecciona la fecha de los partidos.'); return }
    if (fecha > vtResultados.hoy()) { aviso('La fecha del resultado no puede ser futura.'); return }
    const date = fecha.split('-').reverse().join('/')
    const resultados = []
    for (const tarjeta of tarjetas) {
      try { resultados.push(leerTarjeta(tarjeta, date)) }
      catch (err) { aviso(err.message, tarjeta); return }
    }
    return resultados
  }

  function bloquear(tarjetas, bloqueado) {
    enviando = guardar.disabled = otro.disabled = $('date').disabled = bloqueado
    for (const tarjeta of tarjetas) tarjeta.inert = bloqueado
  }

  async function enviar(evento) {
    evento.preventDefault()
    if (enviando) return
    aviso('')
    const tarjetas = [...lista.children]
    const resultados = leerResultados(tarjetas)
    if (!resultados) return
    bloquear(tarjetas, true)
    guardar.textContent = 'Guardando…'
    let guardado = false
    let fallo
    try {
      const amistoso = vtSubirAmistoso.activo()
      const { ok, cuerpo } = await (amistoso ? guardarAmistosos : guardarLote)(resultados, previsto)
      if (!ok || !cuerpo?.ok) {
        fallo = { texto: cuerpo?.message || 'No se pudo guardar. Inténtalo otra vez.', tarjeta: tarjetas[cuerpo?.indice] }
        return
      }
      guardado = true
      window.vtToast(amistoso
        ? (resultados.length === 1 ? 'Amistoso guardado' : 'Amistosos guardados')
        : (resultados.length === 1 ? 'Resultado guardado' : 'Resultados guardados'))
      setTimeout(() => { location.href = regreso }, 1200)
    } catch (err) {
      fallo = { texto: 'No se pudo confirmar el envío. Pulsa Guardar otra vez para comprobarlo.' }
    } finally {
      if (!guardado) {
        bloquear(tarjetas, false)
        rotularTarjetas()
        if (fallo) aviso(fallo.texto, fallo.tarjeta)
      }
    }
  }

  async function arrancar() {
    const hoy = vtResultados.hoy()
    const fecha = $('date')
    fecha.max = hoy
    const pedida = parametros.get('fecha')
    fecha.value = /^\d{2}\/\d{2}\/\d{4}$/.test(pedida || '') ? pedida.split('/').reverse().join('-') : hoy
    if (!fecha.value) fecha.value = hoy
    try {
      const { disponibles, precarga, dia } = await jugadoresDelFormulario()
      if (dia) fecha.value = dia
      window.vtControles?.actualizar(fecha)
      nombres = disponibles.slice().sort((a, b) => a.localeCompare(b, 'es'))
      const primera = crearTarjeta(precarga)
      if (!precarga.some(nombre => nombres.includes(nombre))) {
        await window.vtPreseleccionarJugador(campo(primera, 'p1a'))
      }
      guardar.disabled = otro.disabled = false
    } catch (err) {
      aviso((err.message || 'No se pudo cargar la lista de jugadores.') + ' Recarga para intentarlo otra vez.')
    }
  }

  async function jugadoresDelFormulario() {
    if (!previsto) {
      return { disponibles: await vtResultados.leerNombres(), precarga: jugadores.map(clave => parametros.get(clave)) }
    }
    const { partido } = await vtApi.pedir(`/api/partidos?action=uno&id=${previsto}`, undefined, 'No se pudo cargar la convocatoria.')
    const precarga = partido.plazas.map(plaza => plaza.nombre).filter(Boolean)
    return { disponibles: precarga, precarga, dia: vtResultados.fechaEnMadrid(partido.empieza) }
  }

  otro.addEventListener('click', () => {
    const tarjeta = crearTarjeta(nombresDe(lista.lastElementChild))
    tarjeta.querySelector('[data-titulo]').focus()
  })
  vtSubirAmistoso.montarTipo($('tipoSubida'), $('tipoNota'), () => {
    aviso('')
    for (const tarjeta of lista.children) vtSubirAmistoso.mostrarEn(tarjeta)
  })
  $('formResultados').addEventListener('submit', enviar)
  document.addEventListener('DOMContentLoaded', () => window.vtCargando.arranque(arrancar, 'Cargando los jugadores'))
})()
