// Lo que pinta /history.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de history.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

const monthsNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

let parsedMatches = []
let lastFiltered = []
let isAdmin = false
let cargaFallida = false
const editorResultado = document.getElementById('editorResultado')
const tablaResultados = document.getElementById('tableContainer')
const altaResultado = document.getElementById('adminAddBtn')
// Desde el 2026-10-17 los cuatro jugadores de un partido pueden editarlo sin
// entrar en Administración, y desde el 2026-11-01 también eliminarlo, para
// quitar un partido subido dos veces (ai_context/borrado_de_partidos.md). El
// API lo comprueba igual (write.js, updateExistingMatch y deleteResult).
let miNombre = ''
const juegaEn = (m) => m.amistoso ? m.puedeTocar : !!miNombre && [m.p1a, m.p1b, m.p2a, m.p2b].includes(miNombre)
// Partidos propios de los ultimos 14 dias que aun se pueden valorar, por su
// id (getResults lo manda desde el 2026-10-17; antes era por fecha y
// jugadores, y una revancha del mismo dia se confundia). Llevan un boton
// «Valorar» que entra a /valorar con lo ya elegido marcado.
const valorables = new Set()
function anadirValorar(td, m){
  const id = m.id
  if(!valorables.has(id)) return
  const b = document.createElement('button')
  b.className = 'vt-btn vt-btn--ghost vt-btn--sm'
  b.innerText = 'Valorar'
  // Con ?volver=: el «Atrás» de /valorar vuelve aqui, no a la portada.
  // Con la URL entera: vuelve con el mes y el jugador que estaban elegidos.
  b.addEventListener('click', ()=>{ location.href = '/valorar?partido=' + id + '&volver=' + encodeURIComponent(vtEstadoUrl.aqui()) })
  td.appendChild(b)
}
async function cargarValorables(){
  try{
    const json = await vtApi.pedir('/api/avisos?action=pendientes')
    ;(json.partidos || []).forEach(p => valorables.add(p.id))
  }catch(e){ console.warn('Sin partidos para valorar', e) }
}
document.addEventListener('DOMContentLoaded', ()=>{
  window.vtMe.then(async me=>{
    miNombre = (me && me.playerName) || ''
    if(miNombre) await cargarValorables()
    if(miNombre && lastFiltered.length) renderTable(lastFiltered)
  })
})

function parseMatches(raw){
  return (raw || []).map(m=>{
    const parts = (m.date||'').split('/')
    const d = new Date(parseInt(parts[2]||0,10), (parseInt(parts[1]||0,10)-1), parseInt(parts[0]||0,10))
    return Object.assign({}, m, {__date:d})
  }).filter(x=>x.__date && !isNaN(x.__date.getTime()))
}

// Gana la ultima carga pedida: al cambiar de Ranking a Amistosos con la otra
// todavia en camino, la que llega tarde se tira. Hasta el 2026-12-28 se
// ignoraba la segunda y quedaba la lista de una bajo la pestana de la otra.
let turnoDeCarga = 0
async function loadData(){
  const turno = ++turnoDeCarga
  const reintentar = document.getElementById('reintentarHistorial')
  reintentar.disabled = true
  try{
    // Amistosos: history-amistosos.js, con la misma forma.
    const url = `/api/read?action=getResults&eventType=ranked,legacy&ts=${Date.now()}`
    const { ok, cuerpo } = vtHistorialAmistosos.activo()
      ? { ok: true, cuerpo: { matches: await vtHistorialAmistosos.cargar() } }
      : await vtApi.respuesta(url)
    if(!ok || !Array.isArray(cuerpo.matches)) throw new Error('Respuesta de resultados incompleta.')
    if(turno !== turnoDeCarga) return
    await vtResultados.cargarNombres(document.getElementById('player'))
    if(turno !== turnoDeCarga) return
    elegirDeLaUrl(document.getElementById('player'), 'jugador')
    parsedMatches = parseMatches(cuerpo.matches)
    setupSelectors(parsedMatches)
    cargaFallida = false
    applyFilter()
  }catch(e){
    if(turno !== turnoDeCarga) return
    console.error('Could not load results',e)
    cargaFallida = true
    lastFiltered = []
    document.getElementById('summary').replaceChildren()
    tablaResultados.replaceChildren()
  }finally{
    if(turno === turnoDeCarga){
      document.getElementById('errorHistorial').hidden = !cargaFallida
      reintentar.disabled = false
    }
  }
}

// Año, mes y jugador viven en la URL (?anio=&mes=&jugador=;
// front/comun/vt-estado-url.js): «Atrás» desde /valorar los devuelve puestos.
// Solo al entrar, con el desplegable aun vacio; despues manda lo elegido.
function elegirDeLaUrl(select, clave){
  const valor = vtEstadoUrl.leer(clave)
  if(!valor || select.value || ![...select.options].some(o=>o.value===valor)) return
  select.value = valor
  window.vtControles?.actualizar(select)
}

function setupSelectors(matches){
  const now = new Date()
  const years = [...new Set(matches.map(m=>m.__date.getFullYear()))].sort((a,b)=>b-a)
  if(!years.length) years.push(now.getFullYear())
  const yearSel = document.getElementById('year')
  const year = Number(yearSel.value || vtEstadoUrl.leer('anio'))
  const monthSel = document.getElementById('month')
  const mesUrl = Number(vtEstadoUrl.leer('mes'))
  const month = monthSel.value || (mesUrl >= 1 && mesUrl <= 12 ? mesUrl : '')
  yearSel.replaceChildren(...years.map(y=>new Option(y,y)))
  yearSel.value = years.includes(year) ? year : years.includes(now.getFullYear()) ? now.getFullYear() : years[0]
  monthSel.replaceChildren(...monthsNames.map((name,i)=>new Option(name,i+1)))
  monthSel.value = month || now.getMonth()+1
  window.vtControles?.actualizar(yearSel)
  window.vtControles?.actualizar(monthSel)
}

function applyFilter(){
  if(cargaFallida) return
  cerrarEditor()
  const y = parseInt(document.getElementById('year').value,10)
  const m = parseInt(document.getElementById('month').value,10)
  const player = (document.getElementById('player').value || '').trim().toLowerCase()
  vtEstadoUrl.poner({ anio: y, mes: m, jugador: document.getElementById('player').value || null })

  let filtered = parsedMatches.filter(x=> x.__date.getFullYear()===y && (x.__date.getMonth()+1)===m )

  if(player){
    filtered = filtered.filter(x=>{
      return (x.socios || [x.p1a,x.p1b,x.p2a,x.p2b]).some(n=> (n||'').trim().toLowerCase() === player)
    })
  }

  filtered = filtered.sort((a,b)=> (b.__date-a.__date) || ((b.id||0)-(a.id||0)))

  const summary = document.getElementById('summary')
  summary.innerText = `Resultados: ${filtered.length}`

  lastFiltered = filtered

  renderTable(filtered)
}

function renderTable(matches){
  const container = document.getElementById('tableContainer')
  if(matches.length===0){ container.innerHTML = '<p class="vt-vacio">No hay resultados para los filtros introducidos</p>'; return }

  const table = Object.assign(document.createElement('table'), { className: 'vt-table' })
  const thead = document.createElement('thead')
  thead.innerHTML = '<tr><th><span class="th-full">Fecha</span><span class="th-day">Día</span></th><th>Jugadores</th><th><span class="th-full-res">Marcador</span></th>' + (isAdmin || matches.some(juegaEn) ? '<th>Acciones</th>' : '') + '</tr>'
  table.appendChild(thead)

  const tbody = document.createElement('tbody')

  matches.forEach(m=>{
    const tr = document.createElement('tr')
    const tdDate = document.createElement('td')
    const spanFull = document.createElement('span')
    spanFull.className = 'date-full'
    spanFull.innerText = m.date
    const spanDay = document.createElement('span')
    spanDay.className = 'date-day'
    spanDay.innerText = (m.__date && !isNaN(m.__date.getTime())) ? String(m.__date.getDate()) : m.date
    tdDate.appendChild(spanFull)
    tdDate.appendChild(spanDay)

    const tdPlayers = document.createElement('td')

    // compute set wins
    let team1Sets = 0
    let team2Sets = 0
    for(let i=1;i<=3;i++){
      const aRaw = m['s1'+i]
      const bRaw = m['s2'+i]
      const a = (aRaw!==undefined && aRaw!=='') ? parseInt(aRaw,10) : NaN
      const b = (bRaw!==undefined && bRaw!=='') ? parseInt(bRaw,10) : NaN
      if(!isNaN(a) && !isNaN(b)){
        if(a>b) team1Sets++
        else if(b>a) team2Sets++
      }
    }

    let resultType = 'tie' // y asi se queda un amistoso a medias: no tiene ganador
    if(!m.aMedias && team1Sets>=2 && team1Sets>team2Sets) resultType = 'team1'
    else if(!m.aMedias && team2Sets>=2 && team2Sets>team1Sets) resultType = 'team2'

    // Desktop: individual tags and VS
    const p1aTag = vtResultados.crearChip(m.p1a || '', 1, resultType, 'desktop-only')
    const p1bTag = vtResultados.crearChip(m.p1b || '', 1, resultType, 'desktop-only')
    const vs = document.createElement('strong'); vs.className = 'desktop-only vs'; vs.innerText = 'VS'
    const p2aTag = vtResultados.crearChip(m.p2a || '', 2, resultType, 'desktop-only')
    const p2bTag = vtResultados.crearChip(m.p2b || '', 2, resultType, 'desktop-only')
    tdPlayers.appendChild(p1aTag)
    tdPlayers.appendChild(p1bTag)
    tdPlayers.appendChild(vs)
    tdPlayers.appendChild(p2aTag)
    tdPlayers.appendChild(p2bTag)

    // Mobile: single tag per pair with slash, stacked
    const mobileTeam1 = vtResultados.crearChip(`${(m.p1a||'').trim()} / ${(m.p1b||'').trim()}`, 1, resultType, 'mobile-only')
    const mobileTeam2 = vtResultados.crearChip(`${(m.p2a||'').trim()} / ${(m.p2b||'').trim()}`, 2, resultType, 'mobile-only')
    tdPlayers.appendChild(mobileTeam1)
    tdPlayers.appendChild(mobileTeam2)

    const sets = m.sinMarcador ? ['Sin marcador'] : []
    for(let i=1;i<=3;i++){
      const a = m['s1'+i] || ''
      const b = m['s2'+i] || ''
      if(a === '' && b === '') continue
      const score = String(a) + '-' + String(b)
      const display = (String(m.format) === 'bo3_stb' && i === 3) ? `[${score}]` : score
      sets.push(display)
    }
    const tdScore = document.createElement('td')
    const list = document.createElement('div')
    list.className = 'set-list'
    sets.forEach(s=>{
      const it = document.createElement('span')
      it.className = 'set-item'
      it.innerText = String(s).replace(/-/g, '\u2011')
      list.appendChild(it)
    })
    tdScore.appendChild(list)

    tr.appendChild(tdDate)
    tr.appendChild(tdPlayers)
    tr.appendChild(tdScore)

    if(isAdmin || juegaEn(m)) tr.appendChild(celdaAcciones(m))

    tbody.appendChild(tr)
  })

  table.appendChild(tbody)
  container.innerHTML = ''
  container.appendChild(table)
}

// Un amistoso solo lleva lo suyo (history-amistosos.js); uno de ranking,
// ademas, «Pasar a amistoso» si puede.
function celdaAcciones(m){
  const tdAct = document.createElement('td')
  if(m.amistoso){ vtHistorialAmistosos.acciones(tdAct, m); return tdAct }
  const editBtn = document.createElement('button')
  editBtn.className = 'vt-btn vt-btn--ghost vt-btn--sm'
  editBtn.innerText = 'Editar'
  editBtn.addEventListener('click',()=> abrirEditor(m, editBtn))

  const delBtn = document.createElement('button')
  delBtn.className = 'vt-btn vt-btn--danger vt-btn--sm'
  delBtn.innerText = 'Eliminar'
  delBtn.addEventListener('click',()=> deleteMatch(m))

  tdAct.appendChild(editBtn); anadirValorar(tdAct, m)
  tdAct.appendChild(delBtn)
  vtHistorialAmistosos.acciones(tdAct, m)
  return tdAct
}

// also apply filter when selectors change or player selection changes
document.getElementById('year').addEventListener('change', applyFilter)
document.getElementById('month').addEventListener('change', applyFilter)
document.getElementById('player').addEventListener('change', applyFilter)
document.getElementById('reintentarHistorial').addEventListener('click', loadData)

vtCargando.arranque(loadData, 'Cargando el historial')

function toggleAdmin(on){
  cerrarEditor()
  isAdmin = !!on
  const panel = document.getElementById('adminPanel')
  if(panel) panel.hidden = !isAdmin
  // Solo el texto: con innerText sobre el boton se perdia el icono.
  document.getElementById('adminTexto').textContent = isAdmin ? 'Salir admin' : 'Administración'
  if(!cargaFallida) renderTable(lastFiltered)
}

function normalizeDateInput(value){
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

// Admin handling
// Al cargar y no antes: auth-client.js va con defer y window.vtMe no existe
// todavia cuando se ejecuta este fichero.
document.addEventListener('DOMContentLoaded', ()=>window.vtMe.then(me=>{
  document.getElementById('adminBtn').hidden = !(me && me.role === 'admin') || vtHistorialAmistosos.activo()
}))
document.getElementById('adminBtn').addEventListener('click', ()=>{
  if(isAdmin){
    toggleAdmin(false)
    return
  }
  window.vtMe.then(me=>{
    if(me && me.role === 'admin') toggleAdmin(true)
    else vtDialogo.avisar('Solo para administradores')
  })
})

altaResultado.addEventListener('click', ()=>abrirEditor(null,altaResultado))

async function deleteMatch(m){
  if(!await vtDialogo.confirmar({ titulo: '¿Eliminar este partido?', aceptar: 'Eliminar', peligro: true })) return
  // vtApi.pedir: el rechazo del servidor y un fallo de red llegan igual, con
  // su texto. Se recarga en los dos casos: el partido puede haber cambiado.
  try{
    await vtApi.pedir('/api/write?action=deleteResult',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:m.id,date:m.date,p1a:m.p1a,p1b:m.p1b,p2a:m.p2a,p2b:m.p2b})}, 'No se pudo eliminar. Mira la conexión y vuelve a intentarlo.')
    window.vtToast('Partido eliminado.')
  }catch(e){ vtDialogo.avisar(e.message) }
  loadData()
}

// Descargar Excel de resultados (botón central); el .xlsx lo hace excel-export.js
document.getElementById('downloadBtn').addEventListener('click', ()=>{
  downloadCSV()
})

// vtApi.leer: antes un fallo de red rechazaba la promesa y el boton no decia
// nada. Null si fallo, ya avisado.
function resultadosParaDescargar(){
  return vtApi.leer("/api/read?action=getResults", undefined,
    'No se pudieron descargar los resultados. Mira la conexión y vuelve a intentarlo.')
    .catch((e) => { vtDialogo.avisar(e.message); return null })
}

async function downloadCSV(){
  const db = await resultadosParaDescargar()
  if(!db) return

  if(!db.matches || db.matches.length===0){
    vtDialogo.avisar("No hay resultados")
    return
  }

  function parseDateStr(s){
    if(!s) return new Date(0)
    if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s)
    const parts = String(s).split('/')
    if(parts.length===3){
      const d = parseInt(parts[0],10)||1
      const m = (parseInt(parts[1],10)||1)-1
      const y = parseInt(parts[2],10)||0
      return new Date(y,m,d)
    }
    return new Date(s)
  }

  const matches = (db.matches || []).slice().sort((a,b)=> parseDateStr(a.date) - parseDateStr(b.date))

  const header = [
    "fecha",
    "equipo1_jugA","equipo1_jugB",
    "equipo2_jugA","equipo2_jugB",
    "equipo1_set1","equipo2_set1",
    "equipo1_set2","equipo2_set2",
    "equipo1_set3","equipo2_set3",
    "formato"
  ]

  const rows = matches.map(m=>[
    m.date,
    m.p1a,m.p1b,
    m.p2a,m.p2b,
    m.s11,m.s21,
    m.s12||"",m.s22||"",
    m.s13||"",m.s23||""
  ].map(r => r)
  )

  // append formato column value per match
  const rowsWithFormat = matches.map(m=>[
    m.date,
    m.p1a,m.p1b,
    m.p2a,m.p2b,
    m.s11,m.s21,
    m.s12||"",m.s22||"",
    m.s13||"",m.s23||"",
    m.format || ''
  ])

  // Los juegos llegan como texto; en Excel van como numero para poder sumarlos.
  function comoNumero(v){ return /^\d+$/.test(String(v)) ? Number(v) : v }
  vtExcel.descargar('resultados.xlsx', 'Resultados', [header, ...rowsWithFormat.map(r => r.map(comoNumero))])
}


function cerrarEditor(){
  editorResultado.replaceChildren()
  editorResultado.hidden = true
  tablaResultados.hidden = false
  altaResultado.hidden = false
}

function camposEquipo(equipo){
  const { el } = vtDom
  const nombres = ['a','b'].map((letra, indice)=>el('select', {
    name: `p${equipo}${letra}`, class: 'vt-select', 'data-vt-busqueda': '',
    'aria-label': `Equipo ${equipo}, jugador ${indice + 1}`
  }))
  return el('fieldset', { class: 'vt-field' }, el('legend', { texto: `Equipo ${equipo}` }),
    el('div', { class: 'vt-rejilla' }, nombres.map(select=>el('div', {}, select))))
}

// Los sets son vtMarcador (front/comun/vt-marcador.js), el mismo de
// /submit-result: hasta el 2026-12-07 aqui iban tres campos con etiqueta
// dentro de cada equipo y no se frenaba un set de mas de 7 juegos. Un partido
// viejo de otro formato se edita sin casilla y sin tocarle el formato.
function campoMarcador(partido, aviso){
  const { el } = vtDom
  const admiteStb = !partido || ['bo3_regular','bo3_stb'].includes(partido.format)
  const marcador = vtMarcador.crear({
    valores: partido || {},
    stb: admiteStb ? partido?.format === 'bo3_stb' : null,
    unSet: partido?.format === 'bo1_regular',
    alAvisar: (texto)=>{ aviso.textContent = texto; aviso.hidden = !texto }
  })
  return el('fieldset', { class: 'vt-field' }, el('legend', { texto: 'Marcador' }), marcador)
}

async function cargarEditor(form, partido){
  const disponibles = await vtResultados.leerNombres({ incluirInactivos: true })
  if(!form.isConnected) return
  const nombres = disponibles.slice().sort((a,b)=>a.localeCompare(b,'es'))
  for (const select of form.querySelectorAll('select')) vtResultados.montarJugador(select,nombres,partido?.[select.name])
}

async function guardarEditor(form, partido, guardar, cancelar, aviso, guardarLote){
  aviso.hidden = true
  const fecha = form.elements.namedItem('date').value
  const { format, ...sets } = vtMarcador.leer(form.querySelector('.vt-marcador'))
  const datos = { date: normalizeDateInput(fecha), format: format || partido.format, ...sets }
  for (const select of form.querySelectorAll('select')) datos[select.name] = select.vtCombo.valorFirme()
  const incorrecto = !fecha || fecha > vtResultados.hoy() || ['p1a','p1b','p2a','p2b'].some(clave=>!datos[clave])
  if(incorrecto){
    aviso.textContent = 'Elige una fecha hasta hoy y los cuatro jugadores.'
    aviso.hidden = false
    return
  }
  if(partido){
    const { id, version, date, p1a, p1b, p2a, p2b } = partido
    datos._original = { id, version, date, p1a, p1b, p2a, p2b }
  }
  guardar.disabled = cancelar.disabled = true
  try{
    const { ok, cuerpo } = partido
      ? await vtApi.respuesta('/api/write?action=submitResult',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(datos)
      })
      : await guardarLote([datos])
    if(!ok || !cuerpo?.ok) throw new Error(cuerpo?.message || 'No se pudo guardar el resultado.')
    window.vtToast('Resultado guardado')
    cerrarEditor()
    await loadData()
  }catch(err){
    aviso.textContent = err.message || 'No se pudo guardar el resultado.'
    aviso.hidden = false
  }finally{
    guardar.disabled = cancelar.disabled = false
  }
}

async function abrirEditor(partido, origen){
  const { el } = vtDom
  const titulo = el('h2', { class: 'vt-sec-title', tabindex: '-1', texto: partido ? 'Editar resultado' : 'Agregar partido' })
  const fecha = el('input', { id: 'editar-fecha', name: 'date', type: 'date', class: 'vt-input vt-fecha-campo',
    max: vtResultados.hoy() })
  fecha.value = partido ? partido.date.split('/').reverse().join('-') : ''
  const aviso = el('p', { class: 'vt-nota-aviso vt-nota-aviso--error', role: 'alert', hidden: '' })
  const guardar = el('button', { type: 'submit', class: 'vt-btn', disabled: '', texto: 'Guardar' })
  const cancelar = el('button', { type: 'button', class: 'vt-btn vt-btn--ghost', texto: 'Cancelar',
    onclick: ()=>{ cerrarEditor(); origen.focus() } })
  const form = el('form', { class: 'vt-panel vt-campos', novalidate: '' }, titulo,
    el('div', { class: 'vt-field' }, el('label', { for: fecha.id, texto: 'Fecha' }), fecha),
    camposEquipo(1), camposEquipo(2), campoMarcador(partido, aviso), aviso,
    el('div', { class: 'vt-row' }, guardar,cancelar))
  editorResultado.replaceChildren(form)
  tablaResultados.hidden = true
  altaResultado.hidden = true
  editorResultado.hidden = false
  titulo.focus()
  const guardarLote = vtResultados.prepararLote()
  form.addEventListener('submit', ev=>{
    ev.preventDefault()
    if(!guardar.disabled) guardarEditor(form,partido,guardar,cancelar,aviso,guardarLote)
  })
  try{
    await cargarEditor(form,partido)
    guardar.disabled = false
  }catch(err){
    aviso.textContent = err.message || 'No se pudo cargar la lista de jugadores.'
    aviso.hidden = false
  }
}
