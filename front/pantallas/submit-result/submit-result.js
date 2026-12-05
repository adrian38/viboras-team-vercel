// Cada tarjeta es un partido completo con sus parejas y su marcador.
;(function () {
  const $ = (id) => document.getElementById(id)
  const parametros = new URLSearchParams(location.search)
  const previsto = Number(parametros.get('previsto')) || null
  const regreso = window.vtVolver.poner(document.querySelector('.vt-volver'))
  const jugadores = ['p1a', 'p1b', 'p2a', 'p2b']
  const sets = ['s11', 's12', 's13', 's21', 's22', 's23']
  const lista = $('resultados')
  const guardar = $('guardarResultado')
  const otro = $('otroResultado')
  const campo = (tarjeta, clave) => tarjeta.querySelector('[data-campo="' + clave + '"]')
  let nombres = []
  let enviando = false
  let peticion

  function aviso(texto, tarjeta) {
    const caja = $('aviso')
    if (tarjeta) tarjeta.append(caja)
    else $('formResultados').insertBefore(caja, otro.parentElement)
    caja.textContent = texto
    caja.hidden = !texto
    if (texto) caja.scrollIntoView({ block: 'center' })
  }

  function tope(tarjeta, entrada) {
    return entrada.dataset.campo.endsWith('3') && campo(tarjeta, 'stb').checked ? 99 : 7
  }

  function vigilarMarcador(tarjeta) {
    for (const clave of sets) {
      const entrada = campo(tarjeta, clave)
      entrada.addEventListener('input', () => {
        const limpio = entrada.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
        const maximo = tope(tarjeta, entrada)
        if (Number(limpio) > maximo) {
          entrada.value = entrada.dataset.ultimo || ''
          aviso(maximo === 99 ? 'Un super tie-break no llega a 100 puntos.' :
            'Un set no pasa de 7 juegos. Si el tercero fue un super tie-break, marca su casilla.', tarjeta)
          return
        }
        entrada.value = entrada.dataset.ultimo = limpio
        if ($('aviso').parentElement === tarjeta) aviso('')
      })
    }
    campo(tarjeta, 'stb').addEventListener('change', () => {
      for (const clave of ['s13', 's23']) {
        const entrada = campo(tarjeta, clave)
        if (Number(entrada.value) <= tope(tarjeta, entrada)) continue
        entrada.value = entrada.dataset.ultimo = ''
        aviso('El set 3 se queda en blanco. Sin super tie-break no pasa de 7 juegos.', tarjeta)
      }
    })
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
      const select = campo(tarjeta, clave)
      select.replaceChildren(new Option('Buscar jugador', ''), ...nombres.map((nombre) => new Option(nombre, nombre)))
      select.value = nombres.includes(valores[i]) ? valores[i] : ''
      window.vtCombo.montar(select)
    })
    tarjeta.querySelector('[data-quitar]').addEventListener('click', () => {
      aviso('')
      const siguiente = tarjeta.nextElementSibling || tarjeta.previousElementSibling
      tarjeta.remove()
      rotularTarjetas()
      siguiente?.querySelector('[data-titulo]').focus()
    })
    vigilarMarcador(tarjeta)
    rotularTarjetas()
    return tarjeta
  }

  function nombresDe(tarjeta) {
    return jugadores.map((clave) => campo(tarjeta, clave).vtCombo.valorFirme())
  }

  function leerTarjeta(tarjeta, date) {
    const nombres = nombresDe(tarjeta)
    if (nombres.some((nombre) => !nombre)) throw new Error('Elige los cuatro jugadores.')
    if (new Set(nombres).size !== 4) throw new Error('Cada jugador solo puede estar en una pareja del partido.')
    const datos = { date }
    jugadores.forEach((clave, i) => { datos[clave] = nombres[i] })
    sets.forEach((clave) => { datos[clave] = campo(tarjeta, clave).value.trim() })
    if (campo(tarjeta, 'stb').checked) datos.format = 'bo3_stb'
    return datos
  }

  function leerResultados(tarjetas) {
    const fecha = $('date').value
    if (!fecha) { aviso('Selecciona la fecha de los partidos.'); return }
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
    const instantanea = JSON.stringify(resultados)
    if (peticion?.instantanea !== instantanea) peticion = { instantanea, lote: crypto.randomUUID() }
    bloquear(tarjetas, true)
    guardar.textContent = 'Guardando…'
    let guardado = false
    let fallo
    try {
      const { ok, cuerpo } = await vtApi.respuesta('/api/write?action=submitResults', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lote: peticion.lote, previsto, resultados })
      })
      if (!ok || !cuerpo?.ok) {
        fallo = { texto: cuerpo?.message || 'No se pudo guardar. Inténtalo otra vez.', tarjeta: tarjetas[cuerpo?.indice] }
        return
      }
      guardado = true
      window.vtToast(resultados.length === 1 ? 'Resultado guardado' : 'Resultados guardados')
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
    const ahora = new Date()
    const hoy = [ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate()].map(n => String(n).padStart(2, '0')).join('-')
    const fecha = $('date')
    const pedida = parametros.get('fecha')
    fecha.value = /^\d{2}\/\d{2}\/\d{4}$/.test(pedida || '') ? pedida.split('/').reverse().join('-') : hoy
    if (!fecha.value) fecha.value = hoy
    window.vtControles?.actualizar(fecha)
    try {
      const { ok, cuerpo } = await vtApi.respuesta('/api/read?action=getNames')
      if (!ok || !Array.isArray(cuerpo?.names)) throw new Error('Sin lista')
      nombres = cuerpo.names.slice().sort((a, b) => a.localeCompare(b, 'es'))
      const precarga = jugadores.map(clave => parametros.get(clave))
      const primera = crearTarjeta(precarga)
      if (!precarga.some(nombre => nombres.includes(nombre))) {
        await window.vtPreseleccionarJugador(campo(primera, 'p1a'))
      }
      guardar.disabled = otro.disabled = false
    } catch (err) {
      aviso('No se pudo cargar la lista de jugadores. Recarga para intentarlo otra vez.')
    }
  }

  otro.addEventListener('click', () => {
    const tarjeta = crearTarjeta(nombresDe(lista.lastElementChild))
    tarjeta.querySelector('[data-titulo]').focus()
  })
  $('formResultados').addEventListener('submit', enviar)
  document.addEventListener('DOMContentLoaded', () => window.vtCargando.arranque(arrancar, 'Cargando los jugadores'))
})()
