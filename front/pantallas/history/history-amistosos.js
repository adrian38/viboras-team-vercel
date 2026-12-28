// Los amistosos en /history (fase 5 de ai_context/amistosos.md). Aparte de
// history.js, que ya iba por 481 de las 600 lineas, y montado sobre lo suyo:
// la misma tabla, los mismos filtros y el mismo hueco del editor.
//
// - «Ranking | Amistosos» arriba, Ranking el primero y el de entrada; el
//   elegido va en la URL (?tipo=amistosos).
// - En Amistosos: un invitado sale «Nombre (invitado)» y no entra en el
//   filtro de jugador, que es de socios; «Sin marcador» si se jugo sin el.
//   Ni «Valorar» ni descarga, y el subtitulo dice que no cuentan.
// - Sus jugadores y los administradores corrigen el resultado (el panel de
//   /partido, front/comun/vt-resultado-amistoso.js), lo eliminan y, con cuatro socios y el
//   marcador completo, lo pasan a ranking. Al reves, un partido de ranking
//   suelto pasa a amistoso, con un dialogo que dice cuantas valoraciones se
//   pierden.
;(function () {
  const el = vtDom.el
  const segmentos = document.getElementById('tipoHistorial')
  let tipo = vtEstadoUrl.leer('tipo') === 'amistosos' ? 'amistosos' : 'ranking'
  const activo = () => tipo === 'amistosos'

  // Como vtPartido.llamar: {ok, datos} o {ok:false, mensaje} con el texto
  // del servidor.
  async function llamar(accion, cuerpo) {
    const opciones = cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : {}
    try {
      const { ok, cuerpo: datos } = await vtApi.respuesta(`/api/partidos?action=${accion}`, opciones)
      if (ok && datos?.ok) return { ok: true, datos }
      return { ok: false, mensaje: datos?.message || 'No se ha podido.' }
    } catch {
      return { ok: false, mensaje: 'No hay conexión. Inténtalo otra vez.' }
    }
  }

  // Un amistoso con la forma de una fila de `matches`, que es lo que pinta
  // renderTable: las parejas como jugaron y los juegos en s11..s23.
  function aFila(p) {
    const nombre = (puesto) => {
      const plaza = p.plazas.find((x) => x.puesto === puesto)
      return plaza?.invitado ? `${plaza.nombre || 'Invitado'} (invitado)` : plaza?.nombre || ''
    }
    const [[a, b], [c, d]] = p.resultado.puestos
    const fila = {
      id: p.id, amistoso: true, aMano: p.aMano, partido: p, puedeTocar: p.puedeTocar, sinMarcador: p.resultado.sinMarcador,
      aMedias: !p.resultado.sinMarcador && !p.resultado.terminado,
      date: vtResultados.fechaEnMadrid(p.empieza).split('-').reverse().join('/'),
      p1a: nombre(a), p1b: nombre(b), p2a: nombre(c), p2b: nombre(d),
      socios: p.plazas.filter((x) => !x.invitado).map((x) => x.nombre),
      format: p.resultado.formato === 'bo3_stb' ? 'bo3_stb' : 'bo3_regular',
      cuatroSocios: p.plazas.every((x) => !x.invitado)
    }
    // En texto, como los da el API de ranking: la tabla toma un 0 numerico por
    // vacio y un 6-0 salia «6-».
    ;(p.resultado.sets || []).forEach(([x, y], i) => { fila[`s1${i + 1}`] = String(x); fila[`s2${i + 1}`] = String(y) })
    return fila
  }

  async function cargar() {
    const r = await llamar('historial-amistosos')
    if (!r.ok) throw new Error(r.mensaje)
    return r.datos.partidos.map(aFila)
  }

  function boton(texto, clase, alPulsar) {
    return el('button', { type: 'button', class: `vt-btn ${clase} vt-btn--sm`, onclick: alPulsar }, texto)
  }

  function corregir(m, origen) {
    cerrarEditor()
    const caja = el('div', { class: 'vt-panel' })
    editorResultado.replaceChildren(caja)
    tablaResultados.hidden = true
    editorResultado.hidden = false
    const volver = () => { cerrarEditor(); origen.focus() }
    vtResultadoAmistoso.abrir(caja, m.partido, {
      corregir: true, llamar, cerrar: volver,
      alGuardar: async () => { window.vtToast('Resultado corregido'); cerrarEditor(); await loadData() }
    })
    caja.querySelector('h2').focus()
  }

  async function eliminar(m) {
    const si = await vtDialogo.confirmar({
      titulo: '¿Eliminar este amistoso?',
      texto: m.aMano ? 'Se borra del historial.' : 'Se borra el resultado y el partido vuelve a «Jugados», para apuntarlo otra vez o decir que no se jugó.',
      aceptar: 'Eliminar', peligro: true
    })
    if (!si) return
    const r = await llamar('eliminar-amistoso', { id: m.id })
    if (r.ok) window.vtToast('Amistoso eliminado')
    else vtDialogo.avisar(r.mensaje)
    await loadData()
  }

  async function aRanking(m) {
    const si = await vtDialogo.confirmar({
      titulo: '¿Pasarlo a ranking?',
      texto: 'Entra en el ranking y mueve el rating de los cuatro. Si no tocaba, se puede volver a pasar a amistoso.',
      aceptar: 'Pasar a ranking'
    })
    if (!si) return
    const r = await llamar('pasar-a-ranking', { id: m.id })
    if (!r.ok) { vtDialogo.avisar(r.mensaje); return }
    window.vtToast('Pasado a ranking: ya cuenta')
    await loadData()
  }

  async function aAmistoso(m) {
    const antes = await llamar(`antes-de-pasar&matchId=${m.id}`)
    if (!antes.ok) { vtDialogo.avisar(antes.mensaje); return }
    const n = antes.datos.valoraciones
    const valoraciones = n === 0 ? 'No tiene valoraciones.'
      : n === 1 ? 'Se borra la valoración que tiene.' : `Se borran las ${n} valoraciones que tiene.`
    const si = await vtDialogo.confirmar({
      titulo: '¿Pasarlo a amistoso?',
      texto: `Sale del ranking y se recalcula el rating. ${valoraciones} ${juegaEn(m) ? 'Los otros tres reciben' : 'Los cuatro reciben'} un aviso.`,
      aceptar: 'Pasar a amistoso', peligro: n > 0
    })
    if (!si) return
    const r = await llamar('pasar-a-amistoso', { matchId: m.id })
    if (!r.ok) { vtDialogo.avisar(r.mensaje); return }
    window.vtToast('Pasado a amistoso: ya no cuenta para el ranking')
    await loadData()
  }

  // Los botones de la fila. Un amistoso: corregir, eliminar y, si puede ser, a
  // ranking.
  // Uno de ranking suelto al mejor de tres: a amistoso.
  function acciones(td, m) {
    if (m.amistoso) {
      const editar = boton('Corregir', 'vt-btn--ghost', () => corregir(m, editar))
      td.append(editar, boton('Eliminar', 'vt-btn--danger', () => eliminar(m)))
      if (m.cuatroSocios && !m.sinMarcador && !m.aMedias) td.append(boton('Pasar a ranking', 'vt-btn--ghost', () => aRanking(m)))
      return
    }
    if (m.event_id === 1 && ['bo3_regular', 'bo3_stb'].includes(m.format)) {
      td.append(boton('Pasar a amistoso', 'vt-btn--ghost', () => aAmistoso(m)))
    }
  }

  // Lo que solo es de Ranking se esconde en Amistosos.
  function mostrarLoDeRanking() {
    document.getElementById('downloadBtn').hidden = activo()
    // El subtitulo cambia y no se esconde: sin el, la pantalla entera subia al
    // tocar la pestana.
    document.getElementById('registroOficial').textContent = activo() ? 'No cuentan para el ranking' : 'Registro oficial · Víboras Pádel'
    const admin = document.getElementById('adminBtn')
    if (activo()) admin.hidden = true
    else window.vtMe?.then((me) => { admin.hidden = activo() || !(me && me.role === 'admin') })
  }

  // Se carga antes que history.js, que pregunta por `activo()` al arrancar:
  // lo de alli (loadData, cerrarEditor...) solo se usa al pulsar.
  vtSegmentos.montar(segmentos, document.getElementById('tableContainer'), tipo, (clave) => {
    tipo = clave
    vtEstadoUrl.poner({ tipo: activo() ? 'amistosos' : null })
    if (isAdmin) toggleAdmin(false)
    mostrarLoDeRanking()
    loadData()
  })
  // auth-client.js va con defer: vtMe existe al cargar, no antes.
  document.addEventListener('DOMContentLoaded', mostrarLoDeRanking)

  window.vtHistorialAmistosos = { activo, cargar, acciones }
})()
