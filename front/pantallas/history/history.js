// Lo que pinta /history.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de history.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

const monthsNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

let parsedMatches = []
let lastFiltered = []
let isAdmin = false
const editorResultado = document.getElementById('editorResultado')
const tablaResultados = document.getElementById('tableContainer')
// Desde el 2026-10-17 los cuatro jugadores de un partido pueden editarlo sin
// entrar en Administración, y desde el 2026-11-01 también eliminarlo, para
// quitar un partido subido dos veces (ai_context/borrado_de_partidos.md). El
// API lo comprueba igual (write.js, updateExistingMatch y deleteResult).
let miNombre = ''
const juegaEn = (m) => !!miNombre && [m.p1a, m.p1b, m.p2a, m.p2b].includes(miNombre)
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
  b.addEventListener('click', ()=>{ location.href = '/valorar?partido=' + id + '&volver=%2Fhistory' })
  td.appendChild(b)
}
async function cargarValorables(){
  try{
    const res = await fetch('/api/avisos?action=pendientes')
    const json = await res.json()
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

async function loadData(){
  const isLocal = location.hostname==='localhost' || location.hostname==='127.0.0.1'
  let db = {matches:[]}
  try{
    const url = `/api/read?action=getResults&eventType=ranked,legacy&ts=${Date.now()}`
    const res = await fetch(url)
    db = await res.json()
  }catch(e){ console.error('Could not load results',e) }

  parsedMatches = parseMatches(db.matches || [])
  setupSelectors(parsedMatches)
  await loadPlayerNames()
  applyFilter()
}

function setupSelectors(matches){
  const years = [...new Set(matches.map(m=>m.__date.getFullYear()))].sort((a,b)=>b-a)
  const yearSel = document.getElementById('year')
  yearSel.innerHTML = ''
  if(years.length===0){ const y=new Date().getFullYear(); years.push(y) }
  years.forEach(y=>{ const opt=document.createElement('option'); opt.value=y; opt.innerText=y; yearSel.appendChild(opt) })

  const monthSel = document.getElementById('month')
  monthSel.innerHTML=''
  monthsNames.forEach((name,i)=>{ const opt=document.createElement('option'); opt.value=(i+1); opt.innerText=name; monthSel.appendChild(opt) })

  // default to current month/year
  const now = new Date()
  if(years.includes(now.getFullYear())) yearSel.value = now.getFullYear()
  monthSel.value = now.getMonth()+1
}

async function loadPlayerNames(){
  try{
    await vtResultados.cargarNombres(document.getElementById('player'))
  }catch(e){ console.error('Could not load player names', e) }
}

function applyFilter(){
  cerrarEditor()
  const y = parseInt(document.getElementById('year').value,10)
  const m = parseInt(document.getElementById('month').value,10)
  const player = (document.getElementById('player').value || '').trim().toLowerCase()

  let filtered = parsedMatches.filter(x=> x.__date.getFullYear()===y && (x.__date.getMonth()+1)===m )

  if(player){
    filtered = filtered.filter(x=>{
      return [x.p1a,x.p1b,x.p2a,x.p2b].some(n=> (n||'').toLowerCase().includes(player))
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

    let resultType = 'tie'
    if(team1Sets>=2 && team1Sets>team2Sets) resultType = 'team1'
    else if(team2Sets>=2 && team2Sets>team1Sets) resultType = 'team2'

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

    const sets = []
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

    if(isAdmin || juegaEn(m)){
      const tdAct = document.createElement('td')
      const editBtn = document.createElement('button')
      editBtn.className = 'vt-btn vt-btn--ghost vt-btn--sm'
      editBtn.innerText = 'Editar'
      editBtn.addEventListener('click',()=> abrirEditor(m, editBtn))

      const delBtn = document.createElement('button')
      delBtn.className = 'vt-btn vt-btn--ghost vt-btn--sm'
      delBtn.innerText = 'Eliminar'
      delBtn.addEventListener('click',()=> deleteMatch(m))

      tdAct.appendChild(editBtn); anadirValorar(tdAct, m)
      tdAct.appendChild(delBtn)
      tr.appendChild(tdAct)
    }

    tbody.appendChild(tr)
  })

  table.appendChild(tbody)
  container.innerHTML = ''
  container.appendChild(table)
}

// also apply filter when selectors change or player selection changes
document.getElementById('year').addEventListener('change', applyFilter)
document.getElementById('month').addEventListener('change', applyFilter)
document.getElementById('player').addEventListener('change', applyFilter)

vtCargando.arranque(loadData, 'Cargando el historial')

function toggleAdmin(on){
  cerrarEditor()
  isAdmin = !!on
  const panel = document.getElementById('adminPanel')
  if(panel) panel.hidden = !isAdmin
  const btn = document.getElementById('adminBtn')
  if(btn) btn.innerText = isAdmin ? 'Salir admin' : 'Administración'
  renderTable(lastFiltered)
}

function normalizeDateInput(value){
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

document.getElementById('a_date').max = vtResultados.hoy()

// Admin handling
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

document.getElementById('adminAddBtn').addEventListener('click', async ()=>{
  const payload = {
    date: normalizeDateInput(document.getElementById('a_date').value.trim()),
    p1a: document.getElementById('a_p1a').value.trim(),
    p1b: document.getElementById('a_p1b').value.trim(),
    p2a: document.getElementById('a_p2a').value.trim(),
    p2b: document.getElementById('a_p2b').value.trim(),
    s11: document.getElementById('a_s11').value.trim(),
    s21: document.getElementById('a_s21').value.trim(),
    s12: document.getElementById('a_s12').value.trim(),
    s22: document.getElementById('a_s22').value.trim(),
    s13: document.getElementById('a_s13').value.trim(),
    s23: document.getElementById('a_s23').value.trim()
  }

  if (document.getElementById('a_stb')?.checked) {
    payload.format = 'bo3_stb'
  }

  try {
    const res = await fetch('/api/write?action=submitResult', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    if(!(await saved(res))) return
    loadData()
  } catch (e) {
    console.error(e)
    vtDialogo.avisar('Error al agregar')
  }
})

// El API rechaza los partidos a medias con el motivo escrito; sin esto la
// pagina recargaba la tabla como si se hubiera guardado.
async function saved(res){
  const json = await res.json().catch(()=>({}))
  if(json && json.error === 'invalid_score'){ vtDialogo.avisar(json.message || 'El partido no está terminado'); return false }
  if(json && (json.error === 'forbidden' || json.error === 'bad_match')){ vtDialogo.avisar(json.message); return false }
  if(json && json.error === 'conflict'){ vtDialogo.avisar(json.message); loadData(); return false }
  if(!res.ok || !json.ok){ vtDialogo.avisar('Error al guardar'); return false }
  window.vtToast('Resultado guardado')
  return true
}

async function deleteMatch(m){
  if(!await vtDialogo.confirmar({ titulo: '¿Eliminar este partido?', aceptar: 'Eliminar', peligro: true })) return
  try{
    const res = await fetch('/api/write?action=deleteResult',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:m.id,date:m.date,p1a:m.p1a,p1b:m.p1b,p2a:m.p2a,p2b:m.p2b})})
    if(!res.ok){ const j = await res.json().catch(()=>({})); vtDialogo.avisar(j.message || 'No se pudo eliminar') }
    loadData()
  }catch(e){ console.error(e); vtDialogo.avisar('Error al eliminar') }
}

// Descargar Excel de resultados (botón central); el .xlsx lo hace excel-export.js
document.getElementById('downloadBtn').addEventListener('click', ()=>{
  downloadCSV()
})

async function downloadCSV(){
  const res = await fetch("/api/read?action=getResults")
  const db = await res.json()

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
}

function camposEquipo(equipo, formato){
  const { el } = vtDom
  const nombres = ['a','b'].map((letra, indice)=>el('select', {
    name: `p${equipo}${letra}`, class: 'vt-select', 'data-vt-busqueda': '',
    'aria-label': `Equipo ${equipo}, jugador ${indice + 1}`
  }))
  const juegos = [1,2,3].map(set=>{
    const id = `editar-s${equipo}${set}`
    const titulo = set === 3 && formato === 'bo3_stb' ? 'Super tie-break' : `Set ${set}`
    return el('div', { class: 'vt-field' },
      el('label', { for: id, texto: titulo }),
      el('input', { id, name: `s${equipo}${set}`, class: 'vt-input', inputmode: 'numeric',
        'aria-label': `Equipo ${equipo}, ${titulo}` }))
  })
  return el('fieldset', { class: 'vt-field' }, el('legend', { texto: `Equipo ${equipo}` }),
    el('div', { class: 'vt-rejilla' }, nombres.map(select=>el('div', {}, select))),
    el('div', { class: 'historial-juegos vt-mt-sm' }, juegos))
}

async function cargarEditor(form, partido){
  const { ok, cuerpo } = await vtApi.respuesta('/api/read?action=getNames&includeInactive=1')
  if(!ok || !Array.isArray(cuerpo.names)) throw new Error('No se pudo cargar la lista de jugadores.')
  if(!form.isConnected) return
  const nombres = cuerpo.names.slice().sort((a,b)=>a.localeCompare(b,'es'))
  for (const select of form.querySelectorAll('select')) vtResultados.montarJugador(select,nombres,partido[select.name])
  for (const entrada of form.querySelectorAll('input[inputmode=numeric]')) entrada.value = partido[entrada.name] ?? ''
}

async function guardarEditor(form, partido, guardar, cancelar, aviso){
  aviso.hidden = true
  const fecha = form.elements.namedItem('date').value
  const datos = { date: normalizeDateInput(fecha), format: partido.format }
  for (const select of form.querySelectorAll('select')) datos[select.name] = select.vtCombo.valorFirme()
  for (const entrada of form.querySelectorAll('input[inputmode=numeric]')) datos[entrada.name] = entrada.value.trim()
  const incorrecto = !fecha || fecha > vtResultados.hoy() || ['p1a','p1b','p2a','p2b'].some(clave=>!datos[clave])
  if(incorrecto){
    aviso.textContent = 'Elige una fecha hasta hoy y los cuatro jugadores.'
    aviso.hidden = false
    return
  }
  const { id, date, p1a, p1b, p2a, p2b } = partido
  datos._original = { id, date, p1a, p1b, p2a, p2b }
  guardar.disabled = cancelar.disabled = true
  try{
    const { ok, cuerpo } = await vtApi.respuesta('/api/write?action=submitResult',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(datos)
    })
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
  const titulo = el('h2', { class: 'vt-sec-title', tabindex: '-1', texto: 'Editar resultado' })
  const fecha = el('input', { id: 'editar-fecha', name: 'date', type: 'date', class: 'vt-input vt-fecha-campo',
    max: vtResultados.hoy() })
  fecha.value = partido.date.split('/').reverse().join('-')
  const aviso = el('p', { class: 'vt-nota-aviso vt-nota-aviso--error', role: 'alert', hidden: '' })
  const guardar = el('button', { type: 'submit', class: 'vt-btn', disabled: '', texto: 'Guardar' })
  const cancelar = el('button', { type: 'button', class: 'vt-btn vt-btn--ghost', texto: 'Cancelar',
    onclick: ()=>{ cerrarEditor(); origen.focus() } })
  const form = el('form', { class: 'vt-panel vt-campos', novalidate: '' }, titulo,
    el('div', { class: 'vt-field' }, el('label', { for: fecha.id, texto: 'Fecha' }), fecha),
    camposEquipo(1,partido.format), camposEquipo(2,partido.format), aviso,
    el('div', { class: 'vt-row' }, guardar,cancelar))
  editorResultado.replaceChildren(form)
  tablaResultados.hidden = true
  editorResultado.hidden = false
  titulo.focus()
  form.addEventListener('submit', ev=>{
    ev.preventDefault()
    if(!guardar.disabled) guardarEditor(form,partido,guardar,cancelar,aviso)
  })
  try{
    await cargarEditor(form,partido)
    guardar.disabled = false
  }catch(err){
    aviso.textContent = err.message || 'No se pudo cargar la lista de jugadores.'
    aviso.hidden = false
  }
}
