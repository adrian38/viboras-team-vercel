// Lo que pinta /index.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de index.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

// Administration overlay for managing registered names
async function openAdmin(){
  // Lo decide la sesion; el servidor lo vuelve a comprobar en deleteName.
  const me = await window.vtMe
  if(!me || me.role !== 'admin'){
    vtDialogo.avisar('Solo para administradores')
    return
  }

  let overlay = document.getElementById('adminOverlay')
  if(!overlay){
    overlay = document.createElement('div')
    overlay.id = 'adminOverlay'
    overlay.className = 'vt-admin'
    overlay.hidden = true
    overlay.innerHTML = `
      <div class="vt-card vt-admin__panel">
        <div id="adminMenuColumn" class="vt-admin__menu">
          <div class="vt-admin__titulo">Administración</div>
          <button class="vt-btn vt-btn--ghost vt-btn--ancho" onclick="showPlayerPanel()">Nuevo jugador</button>
          <button class="vt-btn vt-btn--ghost vt-btn--ancho" onclick="vtAdminJugadores.abrir()">Jugadores</button>
          <button class="vt-btn vt-btn--ghost vt-btn--ancho" onclick="window.location='/buzon'">Buzón</button>
          <button class="vt-btn vt-btn--ghost vt-btn--ancho" onclick="showCompasPanel()">Nuevo torneo Compás</button>
          <button class="vt-btn vt-btn--ghost vt-btn--ancho" onclick="showPozoPanel()">Nuevo torneo Pozo</button>
          <button class="vt-btn vt-btn--ghost vt-btn--ancho" onclick="showBorrarTorneoPanel()">Borrar torneo</button>
          <button class="vt-btn vt-btn--danger vt-btn--ancho" onclick="closeAdmin()">Cerrar</button>
        </div>
        <div id="adminMain" class="vt-admin__main" hidden>
          <div class="vt-between">
            <div id="adminHeaderTitle" class="vt-admin__titulo">Jugadores</div>
            <button id="adminHeaderButton" class="vt-btn vt-btn--ghost" onclick="showAdminMenu()">Atrás</button>
          </div>
          <div id="adminContent" class="vt-admin__contenido"></div>
        </div>
      </div>
    `
    document.body.appendChild(overlay)
  }
  overlay.hidden = false
  showAdminMenu()
}

// El panel ensena el menu o una seccion, nunca los dos.
function verAdmin(enMenu){
  document.getElementById('adminMenuColumn').hidden = !enMenu
  document.getElementById('adminMain').hidden = enMenu
  document.getElementById('adminContent').hidden = enMenu
}

function showAdminMenu(){
  const content = document.getElementById('adminContent')
  const header = document.getElementById('adminHeaderTitle')
  verAdmin(true)
  if(header) header.innerText = 'Jugadores'
}

function normalizeDateInput(val){
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(val||''))){
    const [y,m,d] = String(val).split('-')
    return `${d}/${m}/${y}`
  }
  return String(val || '')
}

function addDaysToDateText(dateText, daysToAdd){
  const [d, m, y] = String(dateText || '').split('/')
  if(!d || !m || !y) return null
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
  date.setUTCDate(date.getUTCDate() + daysToAdd)
  const dd = String(date.getUTCDate()).padStart(2, '0')
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const yyyy = String(date.getUTCFullYear())
  return `${dd}/${mm}/${yyyy}`
}

function showPlayerPanel(){
  const content = document.getElementById('adminContent')
  const header = document.getElementById('adminHeaderTitle')
  verAdmin(false)
  if(header) header.innerText = 'Jugadores'
  content.innerHTML = `
    <div id="playerForm" class="vt-row">
      <input id="playerNameInput" class="vt-input register-input" placeholder="Nombre completo" />
      <button class="vt-btn" onclick="registerPlayer()">Registrar jugador</button>
    </div>
  `
}

function showPozoPanel(){
  const content = document.getElementById('adminContent')
  const header = document.getElementById('adminHeaderTitle')
  verAdmin(false)
  if(header) header.innerText = 'Nuevo torneo Pozo'
  content.innerHTML = `
    <div class="vt-campos vt-admin__form">
      <div class="vt-field">
        <label for="pozoName">Nombre del torneo</label>
        <input id="pozoName" class="vt-input register-input" placeholder="Ej: Pozo DD/MM/AAAA" />
      </div>
      <div class="pozo-form-grid">
        <div class="vt-field">
          <label for="pozoStartDate">Fecha inicio</label>
          <input id="pozoStartDate" type="date" class="vt-input vt-fecha-campo register-input" />
        </div>
        <div class="vt-field">
          <label for="pozoEndDate">Fecha fin</label>
          <input id="pozoEndDate" type="date" class="vt-input vt-fecha-campo register-input" />
        </div>
      </div>
      <div class="vt-field">
        <label for="pozoCsvFile">CSV del torneo</label>
        <input id="pozoCsvFile" type="file" class="vt-fichero" accept=".csv,text/csv" />
      </div>
      <p class="vt-small">
        Formato del fichero CSV (sin cabecera): jugador1;jugador2;jugador3;jugador4;juegos_pareja1;juegos_pareja2
      </p>
      <p class="vt-small">
        En caso de empate a juegos, añadir el símbolo '+' a los juegos de la pareja ganadora, por ejemplo J1;J2;J3;J4;4;4+
      </p>
      <button class="vt-btn" onclick="submitPozoTournament()">Guardar torneo</button>
    </div>
  `
}

function showCompasPanel(){
  const content = document.getElementById('adminContent')
  const header = document.getElementById('adminHeaderTitle')
  verAdmin(false)
  if(header) header.innerText = 'Nuevo torneo Compás'
  content.innerHTML = `
    <div class="vt-campos vt-admin__form">
      <div class="vt-field">
        <label for="compasName">Nombre del torneo</label>
        <input id="compasName" class="vt-input register-input" placeholder="Ej: Compás DD/MM/AAAA" />
      </div>
      <div class="pozo-form-grid">
        <div class="vt-field">
          <label for="compasStartDate">Fecha inicio</label>
          <input id="compasStartDate" type="date" class="vt-input vt-fecha-campo register-input" />
        </div>
        <div class="vt-field">
          <label for="compasEndDate">Fecha fin</label>
          <input id="compasEndDate" type="date" class="vt-input vt-fecha-campo register-input" />
        </div>
      </div>
      <div class="vt-field">
        <label for="compasCsvFile">CSV del torneo</label>
        <input id="compasCsvFile" type="file" class="vt-fichero" accept=".csv,text/csv" />
      </div>
      <p class="vt-small">
        Formato del fichero CSV (sin cabecera): ronda;bracket;jugador1;jugador2;jugador3;jugador4;juegos_pareja1;juegos_pareja2
      </p>
      <p class="vt-small">
        Valores válidos para <strong>bracket</strong>: E, W, N, S, NE, SE, NW, SW (mayúsculas o minúsculas aceptadas).
      </p>
      <button class="vt-btn" onclick="submitCompasTournament()">Guardar torneo</button>
    </div>
  `
}

// Borrar un torneo. El desplegable sale de getTournaments —solo admin— y dice
// cuantos partidos se lleva cada uno: ese numero es lo unico que avisa de lo
// que se va a perder antes de darle.
function showBorrarTorneoPanel(){
  const content = document.getElementById('adminContent')
  const header = document.getElementById('adminHeaderTitle')
  verAdmin(false)
  if(header) header.innerText = 'Borrar torneo'
  content.innerHTML = `
    <div class="vt-campos vt-admin__form">
      <div class="vt-field">
        <label for="borrarTorneoSelect">Torneo</label>
        <select id="borrarTorneoSelect" class="vt-select register-input"></select>
      </div>
      <p class="vt-small">
        Se borran el torneo y todos sus partidos, con sus marcadores y las valoraciones que dejaron sus jugadores. No tiene vuelta atrás.
      </p>
      <button class="vt-btn vt-btn--danger" onclick="borrarTorneo()">Borrar torneo</button>
    </div>
  `
  cargarTorneosBorrables()
}

async function cargarTorneosBorrables(){
  const select = document.getElementById('borrarTorneoSelect')
  if(!select) return
  select.innerHTML = ''
  try{
    const res = await fetch('/api/read?action=getTournaments&ts=' + Date.now())
    const json = await res.json().catch(() => ({}))
    const torneos = (json && json.torneos) || []
    if(!torneos.length){
      const vacio = document.createElement('option')
      vacio.value = ''
      vacio.innerText = 'No hay torneos'
      select.appendChild(vacio)
      return
    }
    torneos.forEach((t) => {
      const opt = document.createElement('option')
      opt.value = String(t.id)
      const partidos = Number(t.partidos) === 1 ? '1 partido' : `${Number(t.partidos)} partidos`
      opt.innerText = `${t.name} · ${t.start_date || 'sin fecha'} · ${partidos}`
      select.appendChild(opt)
    })
  }catch(e){
    console.error(e)
    const error = document.createElement('option')
    error.value = ''
    error.innerText = 'No se pudo cargar la lista'
    select.appendChild(error)
  }
}

// El aviso de antes de borrar: true solo si se pulsa el boton rojo. Es la
// pieza comun de preguntas (front/comun/vt-dialogo.js), que nacio aqui.
function confirmarBorradoDeTorneo(descripcion){
  return vtDialogo.confirmar({
    titulo: '¿Borrar este torneo?',
    texto: `${descripcion}. Desaparece para todo el grupo, con sus partidos, sus marcadores y las valoraciones que dejaron sus jugadores. No tiene vuelta atrás.`,
    aceptar: 'Borrar torneo',
    peligro: true
  })
}

async function borrarTorneo(){
  const select = document.getElementById('borrarTorneoSelect')
  const id = select && select.value ? select.value : ''
  if(!id){ vtDialogo.avisar('Selecciona un torneo'); return }
  const descripcion = select.options[select.selectedIndex].innerText
  if(!await confirmarBorradoDeTorneo(descripcion)) return

  try{
    const res = await fetch('/api/league-admin?action=deleteTournament', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_id: Number(id) })
    })
    const json = await res.json().catch(() => ({}))
    if(!res.ok || !json.ok){ throw new Error(json && json.error ? json.error : 'Error al borrar el torneo') }
    const partidos = Number(json.partidos) === 1 ? '1 partido' : `${Number(json.partidos)} partidos`
    window.vtToast(`Torneo borrado (${partidos})`)
    await cargarTorneosBorrables()
  }catch(e){ console.error(e); vtDialogo.avisar(e && e.message ? e.message : 'Error al borrar el torneo') }
}

async function submitCompasTournament(){
  const name = document.getElementById('compasName')?.value.trim() || ''
  const startInput = document.getElementById('compasStartDate')?.value || ''
  const endInput = document.getElementById('compasEndDate')?.value || ''
  const fileEl = document.getElementById('compasCsvFile')
  const file = fileEl && fileEl.files ? fileEl.files[0] : null

  if(!name){ vtDialogo.avisar('Introduce el nombre del torneo'); return }
  if(!startInput || !endInput){ vtDialogo.avisar('Selecciona la fecha de inicio y la de fin'); return }
  if(!file){ vtDialogo.avisar('Sube un fichero CSV'); return }

  try{
    const csvText = await file.text()
    const payload = {
      name,
      start_date: normalizeDateInput(startInput),
      end_date: normalizeDateInput(endInput),
      csv: csvText
    }

    const res = await fetch('/api/league-admin?action=createCompasTournament', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })

    const json = await res.json().catch(() => ({}))
    if(!res.ok || !json.ok){ throw new Error(json && json.error ? json.error : 'Error al guardar el torneo') }

    window.vtToast('Torneo Compás guardado')
    closeAdmin()
  }catch(e){ console.error(e); vtDialogo.avisar(e && e.message ? e.message : 'Error al guardar el torneo') }
}

async function submitPozoTournament(){
  const name = document.getElementById('pozoName')?.value.trim() || ''
  const startInput = document.getElementById('pozoStartDate')?.value || ''
  const endInput = document.getElementById('pozoEndDate')?.value || ''
  const fileEl = document.getElementById('pozoCsvFile')
  const file = fileEl && fileEl.files ? fileEl.files[0] : null

  if(!name){ vtDialogo.avisar('Introduce el nombre del torneo'); return }
  if(!startInput || !endInput){ vtDialogo.avisar('Selecciona la fecha de inicio y la de fin'); return }
  if(!file){ vtDialogo.avisar('Sube un fichero CSV'); return }

  try{
    const csvText = await file.text()
    const payload = {
      name,
      start_date: normalizeDateInput(startInput),
      end_date: normalizeDateInput(endInput),
      csv: csvText
    }

    const res = await fetch('/api/league-admin?action=createPozoTournament', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })

    const json = await res.json().catch(() => ({}))
    if(!res.ok || !json.ok){
      throw new Error(json && json.error ? json.error : 'Error al guardar el torneo')
    }

    window.vtToast('Torneo Pozo guardado')
    closeAdmin()
  }catch(e){
    console.error(e)
    vtDialogo.avisar(e && e.message ? e.message : 'Error al guardar el torneo')
  }
}

async function registerPlayer(){
  const el = document.getElementById('playerNameInput')
  if(!el) return
  const name = el.value.trim()
  if(!name){ vtDialogo.avisar('Introduce un nombre completo'); return }
  try{
    const res = await fetch('/api/write?action=submitName',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})})
    const j = await res.json()
    if(j && j.ok){
      if(j.added){ window.vtToast('Jugador guardado'); el.value = '' }
      else vtDialogo.avisar('Nombre ya registrado')
    } else {
      vtDialogo.avisar('Error al guardar')
    }
  }catch(e){ console.error(e); vtDialogo.avisar('Error al guardar') }
}
function closeAdmin(){ const o=document.getElementById('adminOverlay'); if(o) o.hidden=true }



