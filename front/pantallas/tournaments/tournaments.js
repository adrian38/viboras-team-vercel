// Lo que pinta /tournaments.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de tournaments.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

vtCombo.montar(document.getElementById('player'))

let parsedMatches = []
let lastFiltered = []
// La pestana vive en la URL (?vista=results), como el torneo y el jugador.
let currentTournamentView = vtEstadoUrl.leer('vista') === 'results' ? 'results' : 'rating'
let tournamentDateMap = new Map()
// Los pozos creados desde /pozo (los que tienen pozo_config). Esta pagina no
// calcula su clasificacion: la buena es la del pozo, que ordena por partidos
// ganados y pista de salida, y la de aqui ordenaria por victorias y juegos.
// Dos clasificaciones distintas del mismo torneo es justo lo que no puede
// ensenar la app, asi que para esos se enlaza a su pantalla.
let pozosPropios = null
let cargaFallida = false
// Lo mismo para los Apocalipsis: su clasificacion son grupos y un cuadro, y
// la buena esta en /apocalipsis.
let apocalipsisPropios = new Set()

function formatEventDates(startDate, endDate){
  const normalize = (value) => {
    const text = String(value || '').trim()
    if (!text) return ''
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) return text
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const [y, m, d] = text.split('-')
      return `${d}/${m}/${y}`
    }
    return text
  }

  const start = normalize(startDate)
  const end = normalize(endDate)
  if (!start && !end) return ''
  if (!start) return end
  if (!end) return start
  if (start === end) return start
  return `${start} - ${end}`
}

// Un pozo con pantalla propia no ensena aqui ni clasificacion ni resultados:
// la vista de arriba manda a /pozo, donde estan las rondas con sus marcadores
// y la clasificacion con sus desempates. Ensenar ademas la pestana de
// resultados era pintar los mismos partidos peor y en otro orden. Lo dijo
// Dani el 2026-11-12. Los demas torneos la siguen teniendo: ahi la
// clasificacion son victorias y juegos, y los partidos no se ven en ningun
// otro sitio.
function esPozoConPantallaPropia(eventId){
  const id = String(eventId || '').trim()
  return pozosPropios?.has(id) || apocalipsisPropios.has(id)
}

function esPozoSinConfirmar(id){
  return pozosPropios === null && torneoTipo(id) === 'pozo'
}

function torneoTipo(id){
  return tournamentDateMap.get(id)?.type || parsedMatches.find(m=>m.event_id===id)?.event_type
}

function pintarElSelectorDeVista(){
  const toggle = document.getElementById('tournamentViewToggle')
  if (!toggle) return
  const seleccionado = (document.getElementById('eventSelect').value || '').trim()
  toggle.hidden = cargaFallida || !seleccionado || esPozoConPantallaPropia(seleccionado) || esPozoSinConfirmar(seleccionado)
}

function setTournamentView(view){
  const nextView = (view === 'results') ? 'results' : 'rating'
  currentTournamentView = nextView

  const buttons = document.querySelectorAll('.view-btn[data-view]')
  buttons.forEach((btn) => {
    const isActive = btn.getAttribute('data-view') === nextView
    btn.setAttribute('aria-selected', String(isActive))
  })

  const ratingContainer = document.getElementById('ratingContainer')
  const tableContainer = document.getElementById('tableContainer')
  if (ratingContainer) ratingContainer.hidden = nextView !== 'rating'
  if (tableContainer) tableContainer.hidden = nextView !== 'results'

  pintarElSelectorDeVista()
}

function parseMatches(raw){
  return (raw || []).map(m => {
    const parts = (m.date || '').split('/')
    const d = new Date(parseInt(parts[2] || 0, 10), (parseInt(parts[1] || 0, 10) - 1), parseInt(parts[0] || 0, 10))
    return Object.assign({}, m, { __date: d, event_id: m.event_id != null ? String(m.event_id) : '' })
  }).filter(x => x.__date && !isNaN(x.__date.getTime()))
}

function buildEventOption(value, label){
  const opt = document.createElement('option')
  opt.value = value
  opt.textContent = label
  return opt
}

function setupEventSelector(events, matches){
  const select = document.getElementById('eventSelect')
  // Al entrar, el de la URL (?torneo=, front/comun/vt-estado-url.js): «Atrás»
  // desde /pozo o /apocalipsis vuelve al torneo que se estaba mirando.
  const seleccionado = select.value || vtEstadoUrl.leer('torneo') || ''
  const uniqueEvents = []
  const seen = new Set()

  const eventMap = new Map((events || []).map((event) => [String(event.id || event.event_id), event]))

  ;(matches || []).forEach((m) => {
    if (m.event_id && !seen.has(String(m.event_id))) {
      seen.add(String(m.event_id))
      uniqueEvents.push({
        id: String(m.event_id),
        name: m.event_name || `Evento ${m.event_id}`,
        type: m.event_type || 'pozo'
      })
    }
  })

  uniqueEvents.forEach((event) => {
    if (!eventMap.has(event.id)) {
      eventMap.set(event.id, event)
    }
  })

  const sortedEvents = [...eventMap.values()].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }))

  select.innerHTML = ''
  select.appendChild(buildEventOption('', 'Selecciona un torneo'))

  sortedEvents.forEach((event) => {
    select.appendChild(buildEventOption(String(event.id), event.name))
  })
  if(sortedEvents.some(event=>String(event.id)===seleccionado)) select.value = seleccionado
}

async function loadData(){
  try {
    const url = `/api/read?action=getResults&eventType=pozo,compas,doble_ko,apocalipsis&ts=${Date.now()}`
    const [{ ok, cuerpo: db }] = await Promise.all([vtApi.respuesta(url), loadPozosPropios()])
    if(!ok || !Array.isArray(db.matches) || !Array.isArray(db.events)) throw new Error('Respuesta de torneos incompleta.')

    tournamentDateMap = new Map(db.events.map((event) => [String(event.id), {
      start: event.start_date || event.startDate || '',
      end: event.end_date || event.endDate || '',
      type: event.type
    }]))

    apocalipsisPropios = new Set(db.events.filter(e => e.type === 'apocalipsis').map(e => String(e.id)))
    parsedMatches = parseMatches(db.matches)
    setupEventSelector(db.events, parsedMatches)
    await loadPlayerNames()
    cargaFallida = false
    applyFilter()
  } catch (e) {
    console.error('Could not load tournament results', e)
    cargaFallida = true
    applyFilter()
  }
}

async function loadPozosPropios(){
  try{
    const { pozos } = await vtApi.pedir('/api/read?action=getPozos&ts=' + Date.now())
    pozosPropios = new Set(pozos.map(p => String(p.id)))
  }catch(e){
    pozosPropios = null
  }
}

async function loadPlayerNames(){
  try{
    const jugador = document.getElementById('player')
    await vtResultados.cargarNombres(jugador)
    const deLaUrl = vtEstadoUrl.leer('jugador')
    if(!jugador.value && deLaUrl && [...jugador.options].some(o => o.value === deLaUrl)){
      jugador.value = deLaUrl
      jugador.vtCombo.refrescar()
    }
  }catch(e){ console.error('Could not load player names', e) }
}

function applyFilter(){
  const selectedEvent = (document.getElementById('eventSelect').value || '').trim()
  const player = (document.getElementById('player').value || '').trim().toLowerCase()
  if(!cargaFallida) vtEstadoUrl.poner({ torneo: selectedEvent || null, jugador: document.getElementById('player').value || null })
  const error = document.getElementById('errorTorneos')
  const texto = cargaFallida ? 'No se pudieron cargar los torneos.'
    : esPozoSinConfirmar(selectedEvent) ? 'No se pudo cargar la clasificación del Pozo.' : ''
  error.hidden = !texto
  if(texto) vtCargando.fallo(error, texto, loadData)
  document.getElementById('downloadBtn').disabled = Boolean(texto)
  if(texto){
    document.getElementById('summary').replaceChildren()
    document.getElementById('tableContainer').replaceChildren()
    document.getElementById('ratingContainer').replaceChildren()
    lastFiltered = []
    setTournamentView('rating')
    return
  }

  if (!selectedEvent) {
    document.getElementById('summary').innerText = ''
    document.getElementById('tableContainer').innerHTML = '<p class="vt-vacio">Selecciona un torneo para ver los resultados.</p>'
    document.getElementById('ratingContainer').innerHTML = '<p class="vt-vacio">Selecciona un torneo para ver la clasificación.</p>'
    lastFiltered = []
    setTournamentView('rating')
    return
  }

  const eventFiltered = parsedMatches.filter(x => String(x.event_id) === String(selectedEvent))

  // now apply player filter only to results (rating remains based on full event)
  let filtered = eventFiltered.slice()
  if (player) {
    filtered = filtered.filter(x => {
      return [x.p1a, x.p1b, x.p2a, x.p2b].some(n => (n || '').trim().toLowerCase() === player)
    })
  }

  filtered = filtered.sort((a, b) => a.__date - b.__date)

  const summary = document.getElementById('summary')
  const selectedEventDates = tournamentDateMap.get(String(selectedEvent)) || null
  const eventDateText = selectedEventDates ? formatEventDates(selectedEventDates.start, selectedEventDates.end) : ''
  const dateLine = eventDateText ? `Fecha: ${eventDateText}` : 'Fecha: -'
  summary.innerHTML = `<div>${dateLine}</div><div>Total de partidos: ${filtered.length}</div>`

  lastFiltered = filtered
  const eventType = (eventFiltered && eventFiltered.length) ? (eventFiltered[0].event_type || '') : ''
  renderTable(filtered, eventType)
  renderRating(eventFiltered, eventType, selectedEvent)
  setTournamentView(esPozoConPantallaPropia(selectedEvent) ? 'rating' : currentTournamentView)
}

function pairKeyFromPlayers(players){
  return (players || []).map(p => String(p || '').trim()).filter(Boolean).join(' / ')
}

function computeRating(matches, eventType = ''){
  const stats = new Map()
  const isCompas = String(eventType).toLowerCase() === 'compas'

  function ensure(name){ if(!stats.has(name)) stats.set(name,{name:name,wins:0,gamesWon:0,gamesLost:0}) }

  matches.forEach(m => {
    const p1 = [(m.p1a||'').trim(), (m.p1b||'').trim()].filter(Boolean)
    const p2 = [(m.p2a||'').trim(), (m.p2b||'').trim()].filter(Boolean)
    const pair1 = pairKeyFromPlayers(p1)
    const pair2 = pairKeyFromPlayers(p2)

    let team1Sets = 0, team2Sets = 0
    for(let i=1;i<=3;i++){
      const aRaw = m['s1'+i]
      const bRaw = m['s2'+i]

      // For timed_games (or when set2 contains the winner flag '1'), the second set is a tiebreak flag
      // and must not be counted as games or as a set for games totals.
      const isSet2Flag = (i === 2) && (String(m.format) === 'timed_games' || String(m.format) === 'timed_games_long' || String(aRaw) === '1' || String(bRaw) === '1')
      if (isSet2Flag) continue

      const ai = (aRaw !== undefined && aRaw !== '') ? parseInt(aRaw,10) : NaN
      const bi = (bRaw !== undefined && bRaw !== '') ? parseInt(bRaw,10) : NaN
      if(!isNaN(ai) && !isNaN(bi)){
        if(ai > bi) team1Sets++
        else if(bi > ai) team2Sets++

        if (isCompas) {
          ensure(pair1)
          ensure(pair2)
          const ent1 = stats.get(pair1)
          const ent2 = stats.get(pair2)
          ent1.gamesWon += ai
          ent1.gamesLost += bi
          ent2.gamesWon += bi
          ent2.gamesLost += ai
        } else {
          p1.forEach(n => { if(n){ ensure(n); const ent = stats.get(n); ent.gamesWon += ai; ent.gamesLost += bi } })
          p2.forEach(n => { if(n){ ensure(n); const ent = stats.get(n); ent.gamesWon += bi; ent.gamesLost += ai } })
        }
      }
    }

    if (isCompas) {
      if(team1Sets > team2Sets){ ensure(pair1); stats.get(pair1).wins += 1 }
      else if(team2Sets > team1Sets){ ensure(pair2); stats.get(pair2).wins += 1 }
      else {
        if ((m.s12 || '') === '1') { ensure(pair1); stats.get(pair1).wins += 1 }
        else if ((m.s22 || '') === '1') { ensure(pair2); stats.get(pair2).wins += 1 }
      }
    } else {
      if(team1Sets > team2Sets){ p1.forEach(n=>{ if(n){ ensure(n); stats.get(n).wins += 1 } }) }
      else if(team2Sets > team1Sets){ p2.forEach(n=>{ if(n){ ensure(n); stats.get(n).wins += 1 } }) }
      else {
        if ((m.s12 || '') === '1') { p1.forEach(n=>{ if(n){ ensure(n); stats.get(n).wins += 1 } }) }
        else if ((m.s22 || '') === '1') { p2.forEach(n=>{ if(n){ ensure(n); stats.get(n).wins += 1 } }) }
      }
    }
  })

  const out = Array.from(stats.values()).map(s => {
    const totalGames = (s.gamesWon||0) + (s.gamesLost||0)
    const pct = totalGames > 0 ? (s.gamesWon / totalGames) : null
    return Object.assign({}, s, { gamesTotal: totalGames, gamesPct: pct })
  })

  out.sort((a,b)=>{
    if((b.wins||0) !== (a.wins||0)) return (b.wins||0) - (a.wins||0)
    const pa = a.gamesPct===null ? -1 : a.gamesPct
    const pb = b.gamesPct===null ? -1 : b.gamesPct
    if(pb !== pa) return pb > pa ? 1 : -1
    return 0
  })

  // assign positions (same position when wins and pct equal)
  let lastKey = null
  let pos = 0
  let displayPos = 0
  out.forEach(row => {
    pos++
    const key = `${row.wins}_${row.gamesPct}`
    if(key !== lastKey){ displayPos = pos; lastKey = key }
    row.position = displayPos
  })

  return out
}

function enlazarApocalipsis(container, eventId){
  container.innerHTML = ''
  const aviso = document.createElement('div')
  aviso.className = 'vt-estado'
  aviso.textContent = 'Este Apocalipsis lleva sus grupos, su cuadro y su clasificación final en su pantalla.'
  const enlace = document.createElement('button')
  enlace.className = 'vt-btn'
  enlace.textContent = 'Ver el torneo'
  enlace.addEventListener('click', () => { window.location = '/apocalipsis?id=' + encodeURIComponent(eventId) + '&volver=' + encodeURIComponent(vtEstadoUrl.aqui()) })
  container.appendChild(aviso)
  container.appendChild(enlace)
}

function renderRating(matches, eventType = '', eventId = ''){
  const container = document.getElementById('ratingContainer')
  if (apocalipsisPropios.has(String(eventId))) return enlazarApocalipsis(container, eventId)
  if (pozosPropios?.has(String(eventId))) {
    container.innerHTML = ''
    const aviso = document.createElement('div')
    aviso.className = 'vt-estado'
    aviso.textContent = 'Este pozo lleva su propia clasificación, con sus desempates y sus puntos por pista.'
    const enlace = document.createElement('button')
    enlace.className = 'vt-btn'
    enlace.textContent = 'Ver la clasificación del pozo'
    enlace.addEventListener('click', () => { window.location = '/pozo?id=' + encodeURIComponent(eventId) + '&volver=' + encodeURIComponent(vtEstadoUrl.aqui()) })
    container.appendChild(aviso)
    container.appendChild(enlace)
    return
  }
  const rating = computeRating(matches || [], eventType)
  if(!rating || rating.length === 0){ container.innerHTML = '<p class="vt-vacio">Sin clasificación para mostrar.</p>'; return }

  const table = Object.assign(document.createElement('table'), { className: 'vt-table' })
  const thead = document.createElement('thead')
  thead.innerHTML = '<tr><th>Jugador</th><th class="vt-num">Victorias</th><th class="vt-num">Juegos</th></tr>'
  table.appendChild(thead)
  const tbody = document.createElement('tbody')

  rating.forEach(r => {
    const tr = document.createElement('tr')
    const tdName = document.createElement('td')
    const nameWrap = document.createElement('div')
    nameWrap.className = 'rating-name'
    const badge = document.createElement('span')
    badge.className = 'vt-puesto'
    if (r.position === 1) badge.classList.add('vt-puesto--1')
    else if (r.position === 2) badge.classList.add('vt-puesto--2')
    else if (r.position === 3) badge.classList.add('vt-puesto--3')
    badge.innerText = String(r.position)
    const nameSpan = document.createElement('span')
    nameSpan.innerText = r.name
    nameWrap.append(badge, nameSpan)
    tdName.appendChild(nameWrap)

    const tdWins = document.createElement('td'); tdWins.innerText = String(r.wins||0)
    const tdGames = document.createElement('td')
    const gw = Math.round(r.gamesWon||0)
    const gl = Math.round(r.gamesLost||0)
    const pct = (r.gamesPct===null) ? '-' : Math.round((r.gamesPct||0)*100) + '%'
    tdGames.innerText = `${gw}-${gl} (${pct})`
    tdWins.className = tdGames.className = 'vt-num'
    tr.append(tdName, tdWins, tdGames)
    tbody.appendChild(tr)
  })

  table.appendChild(tbody)
  container.innerHTML = ''
  container.appendChild(table)
}

function renderTable(matches, eventType){
  const container = document.getElementById('tableContainer')
  if (!matches.length) {
    container.innerHTML = '<p class="vt-vacio">No hay resultados para los filtros introducidos</p>'
    return
  }

  // helper to render a list of matches into a table element
  function buildTableForMatches(list){
    const table = Object.assign(document.createElement('table'), { className: 'vt-table' })
    const thead = document.createElement('thead')
    thead.innerHTML = '<tr><th>Jugadores</th><th><span class="th-full-res">Marcador</span></th></tr>'
    table.appendChild(thead)
    const tbody = document.createElement('tbody')

    list.forEach(m => {
      const tr = document.createElement('tr')

      const tdPlayers = document.createElement('td')
      let team1Sets = 0
      let team2Sets = 0

      for (let i = 1; i <= 3; i++) {
        const aRaw = m['s1' + i]
        const bRaw = m['s2' + i]
        const a = (aRaw !== undefined && aRaw !== '') ? parseInt(aRaw, 10) : NaN
        const b = (bRaw !== undefined && bRaw !== '') ? parseInt(bRaw, 10) : NaN
        if (!isNaN(a) && !isNaN(b)) {
          if (a > b) team1Sets++
          else if (b > a) team2Sets++
        }
      }

      let resultType = 'tie'
      if (team1Sets > team2Sets) resultType = 'team1'
      else if (team2Sets > team1Sets) resultType = 'team2'
      else {
        if ((m.s12 || '') === '1') resultType = 'team1'
        else if ((m.s22 || '') === '1') resultType = 'team2'
      }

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

      const mobileTeam1 = vtResultados.crearChip(`${(m.p1a || '').trim()} / ${(m.p1b || '').trim()}`, 1, resultType, 'mobile-only')
      const mobileTeam2 = vtResultados.crearChip(`${(m.p2a || '').trim()} / ${(m.p2b || '').trim()}`, 2, resultType, 'mobile-only')
      tdPlayers.appendChild(mobileTeam1)
      tdPlayers.appendChild(mobileTeam2)

      const sets = []
      for (let i = 1; i <= 3; i++) {
        if (i === 2 && (String(m.format) === 'timed_games' || String(m.format) === 'timed_games_long')) continue

        let a = m['s1' + i] || ''
        let b = m['s2' + i] || ''
        if (a === '' && b === '') continue
        const score = String(a) + '-' + String(b)
        const display = (String(m.format) === 'bo3_stb' && i === 3) ? `[${score}]` : score
        sets.push(display)
      }

      const tdScore = document.createElement('td')
      const list = document.createElement('div')
      list.className = 'set-list'
      sets.forEach(s => {
        const it = document.createElement('span')
        it.className = 'set-item'
        it.innerText = String(s).replace(/-/g, '\u2011')
        list.appendChild(it)
      })
      tdScore.appendChild(list)

      tr.appendChild(tdPlayers)
      tr.appendChild(tdScore)
      tbody.appendChild(tr)
    })

    table.appendChild(tbody)
    return table
  }

  // If compas, group by round (ignore bracket) and render each round separately
  if (String(eventType).toLowerCase() === 'compas') {
    // group by round number (round field may be like "1-E"), take part before '-'
    const groups = new Map()
    matches.forEach(m => {
      const raw = String(m.round || '').trim()
      const roundKey = raw ? raw.split('-')[0] : '0'
      if (!groups.has(roundKey)) groups.set(roundKey, [])
      groups.get(roundKey).push(m)
    })

    // sort round keys numerically
    const sortedKeys = Array.from(groups.keys()).sort((a,b)=>{ const na = parseInt(a,10)||0; const nb = parseInt(b,10)||0; return na - nb })

    container.innerHTML = ''
    for (const rk of sortedKeys) {
      const roundMatches = groups.get(rk) || []
      const header = document.createElement('div')
      header.className = 'ronda'
      header.innerText = `Ronda ${rk}`
      container.appendChild(header)
      // build table for this round
      const tbl = buildTableForMatches(roundMatches)
      container.appendChild(tbl)
    }
    return
  }

  // default: render flat list
  const table = buildTableForMatches(matches)
  container.innerHTML = ''
  container.appendChild(table)
}

function descargarExcel(){
  const matches = lastFiltered.slice()
  if (!matches.length) {
    vtDialogo.avisar('No hay resultados para descargar')
    return
  }

  const header = ['fecha', 'equipo1_jugA', 'equipo1_jugB', 'equipo2_jugA', 'equipo2_jugB', 'equipo1_set1', 'equipo2_set1', 'equipo1_set2', 'equipo2_set2', 'equipo1_set3', 'equipo2_set3']
  const rows = matches.map(m => [
    m.date,
    m.p1a || '', m.p1b || '',
    m.p2a || '', m.p2b || '',
    m.s11 || '', m.s21 || '',
    m.s12 || '', m.s22 || '',
    m.s13 || '', m.s23 || ''
  ])

  // Los juegos llegan como texto; en Excel van como numero, como en /history.
  const comoNumero = v => /^\d+$/.test(String(v)) ? Number(v) : v
  vtExcel.descargar('torneos.xlsx', 'Torneos', [header, ...rows.map(r => r.map(comoNumero))])
}

document.querySelectorAll('.view-btn[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setTournamentView(btn.getAttribute('data-view'))
    vtEstadoUrl.poner({ vista: currentTournamentView === 'results' ? 'results' : null })
  })
})

document.getElementById('eventSelect').addEventListener('change', applyFilter)
document.getElementById('player').addEventListener('change', applyFilter)
document.getElementById('downloadBtn').addEventListener('click', descargarExcel)

setTournamentView(currentTournamentView)
vtCargando.arranque(loadData, 'Cargando los torneos')
