// Lo que pinta /submit-result.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de submit-result.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

function formatToday(){
  const d=new Date();
  const day=String(d.getDate()).padStart(2,'0');
  const month=String(d.getMonth()+1).padStart(2,'0');
  const year=d.getFullYear();
  return `${day}/${month}/${year}`;
}
function isoToday(){
  const d=new Date();
  const day=String(d.getDate()).padStart(2,'0');
  const month=String(d.getMonth()+1).padStart(2,'0');
  const year=d.getFullYear();
  return `${year}-${month}-${day}`;
}
// set native date input to today (ISO format) so browsers show calendar picker
document.getElementById('date').value = isoToday();

// Lo que trae el enlace de «Meter resultado» de /partidos: la fecha, los
// cuatro jugadores por nombre y el id del partido previsto, para cerrarlo al
// guardar. Sin esos parametros la pagina se comporta exactamente como antes.
//
// Nota: aqui NO se prohiben las fechas pasadas, y no es un olvido. Esta
// pantalla registra partidos ya jugados; la que no deja convocar en el
// pasado es /partido-nuevo. Detalle: ai_context/partidos_previstos.md
const parametrosDeLaUrl = new URLSearchParams(location.search)
const partidoPrevisto = Number(parametrosDeLaUrl.get('previsto')) || null

// La fecha llega en DD/MM/YYYY y el <input type=date> la quiere en ISO. Si no
// cuadra se queda la de hoy, que es lo que habia.
function precargarFecha(){
  const pedida = parametrosDeLaUrl.get('fecha') || ''
  if(!isValidDateDDMMYYYY(pedida)) return
  const [d,m,y] = pedida.split('/')
  document.getElementById('date').value = `${y}-${m}-${d}`
}

// Pone cada jugador en su hueco, pero SOLO si ese nombre esta en la lista que
// vino de la base: un nombre que no exista se deja en blanco en vez de
// inventarse una ficha.
//
// El `change` es obligatorio, no una costumbre: el <select> esta oculto
// detras del buscador de vt-combo.js, que se entera por ese evento
// (front/comun/vt-combo.js). Sin el, el valor estaria puesto y el campo
// visible aparecria vacio. Es lo mismo que hace vtPreseleccionarJugador.
function precargarJugadores(names){
  let puestos = 0
  for(const id of ['p1a','p1b','p2a','p2b']){
    const nombre = parametrosDeLaUrl.get(id) || ''
    const sel = document.getElementById(id)
    if(!sel || !nombre || !names.includes(nombre)) continue
    sel.value = nombre
    sel.dispatchEvent(new Event('change', { bubbles:true }))
    puestos += 1
  }
  return puestos
}

// Marca el partido previsto como cerrado. El resultado ya esta guardado, asi
// que un fallo aqui no puede tirar nada ni ensenar un error: lo unico que
// pasaria es que el partido siguiera saliendo en /partidos.
async function cerrarPrevisto(matchId){
  if(!partidoPrevisto) return
  try{
    await fetch('/api/partidos?action=cerrar',{
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ id: partidoPrevisto, matchId: matchId || null })
    })
  }catch(e){ console.error('No se pudo cerrar el partido previsto', e) }
}

// normalize value from date input (YYYY-MM-DD) to DD/MM/YYYY for validation/payload
function normalizeDateInput(val){
  if(/^\d{4}-\d{2}-\d{2}$/.test(val)){
    const [y,m,d] = val.split('-')
    return `${d}/${m}/${y}`
  }
  return val
}

function isNonNegativeIntegerString(s){ return /^\d+$/.test(String(s).trim()) }
function isValidDateDDMMYYYY(str){ if(!/^\d{2}\/\d{2}\/\d{4}$/.test(str)) return false; const parts=str.split('/'); const d=new Date(parseInt(parts[2],10), parseInt(parts[1],10)-1, parseInt(parts[0],10)); return d && d.getFullYear()==parseInt(parts[2],10) && d.getMonth()==parseInt(parts[1],10)-1 && d.getDate()==parseInt(parts[0],10) }

let submitInFlight = false

function mostrarAviso(texto){
  document.getElementById('avisoTexto').innerText = texto
  const caja = document.getElementById('aviso')
  caja.hidden = false
  caja.scrollIntoView({behavior:'smooth', block:'center'})
}
function limpiarAviso(){ document.getElementById('aviso').hidden = true }

// Un set no pasa de 7 juegos, asi que en la casilla no entra un 8. El tope
// sube solo en el tercer set cuando esta marcado el super tie-break, que no
// tiene techo. El API vuelve a mirarlo todo: esto es para no llegar hasta alli.
const TOPE_JUEGOS = 7
const TOPE_TIEBREAK = 99

function esTercerSet(id){ return id === 's13' || id === 's23' }

function topeDeCasilla(id){
  const stb = document.getElementById('stb')
  return (esTercerSet(id) && stb && stb.checked) ? TOPE_TIEBREAK : TOPE_JUEGOS
}

// La pista del super tie-break solo vale en el tercero; en el set 1 confunde.
function porQueNoCabe(id, tope){
  if(tope === TOPE_TIEBREAK) return 'Un super tie-break no llega a 100 puntos.'
  const base = 'Un set no pasa de 7 juegos: a 6-6 se juega el tie-break.'
  return esTercerSet(id) ? base + ' Si el tercero fue un super tie-break, marca su casilla.' : base
}

function vigilarCasilla(el){
  el.addEventListener('input', () => {
    const limpio = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
    if(limpio === ''){ el.value = ''; el.dataset.ultimo = ''; return }
    const tope = topeDeCasilla(el.id)
    if(parseInt(limpio, 10) > tope){
      el.value = el.dataset.ultimo || ''
      mostrarAviso(porQueNoCabe(el.id, tope))
      return
    }
    el.value = limpio
    el.dataset.ultimo = limpio
    limpiarAviso()
  })
}

// Al quitar el super tie-break, un 10-8 ya escrito deja de valer.
function vigilarMarcador(){
  for(const id of ['s11','s12','s13','s21','s22','s23']) vigilarCasilla(document.getElementById(id))
  document.getElementById('stb').addEventListener('change', () => {
    for(const id of ['s13','s23']){
      const el = document.getElementById(id)
      if(el.value !== '' && parseInt(el.value, 10) > topeDeCasilla(id)){
        el.value = ''
        el.dataset.ultimo = ''
        mostrarAviso('El set 3 se queda en blanco: sin super tie-break no pasa de 7 juegos.')
      }
    }
  })
}
vigilarMarcador()

// En iPhone el campo de un nombre puede seguir con el foco al pulsar
// Guardar, y entonces lo escrito no ha pasado al <select>. Se fija aqui con
// valorFirme (vt-combo.js); si lo escrito no cuadra con nadie, el jugador
// queda vacio y lo dice la validacion, en vez de guardarse el que estaba
// elegido antes de escribir encima.
function fijarJugadores(){
  for(const id of ['p1a','p1b','p2a','p2b']){
    const sel = document.getElementById(id)
    if(sel && sel.vtCombo) sel.value = sel.vtCombo.valorFirme()
  }
}

async function submitResult(){
  if (submitInFlight) return
  limpiarAviso()
  fijarJugadores()

  // basic required
  const required = ['p1a','p1b','p2a','p2b','s11','s21']
  for(const id of required){ const el=document.getElementById(id); if(!el || !el.value.trim()){ mostrarAviso('Faltan campos por rellenar: los cuatro jugadores y el primer set.'); el && el.focus(); return } }

  const rawDate = document.getElementById('date').value.trim();
  const dateVal = normalizeDateInput(rawDate)
  if(!isValidDateDDMMYYYY(dateVal)){ mostrarAviso('La fecha no vale. Tiene que ser DD/MM/AAAA.'); return }

  const setIds = ['s11','s12','s13','s21','s22','s23']
  for(const id of setIds){ const v=document.getElementById(id).value.trim(); if(v!=='' && !isNonNegativeIntegerString(v)){ mostrarAviso('Los juegos se escriben con números enteros.'); document.getElementById(id).focus(); return } }

  // ensure names unique across both teams
  const names = ['p1a','p1b','p2a','p2b'].map(id=>document.getElementById(id).value.trim())
  const set = new Set(); for(const n of names){ if(set.has(n)){ mostrarAviso('Hay un jugador repetido: cada uno juega en una sola pareja.'); return } set.add(n) }

  const payload = {
    date: dateVal,
    p1a: names[0], p1b: names[1], p2a: names[2], p2b: names[3],
    s11: document.getElementById('s11').value.trim(), s12: document.getElementById('s12').value.trim(), s13: document.getElementById('s13').value.trim(),
    s21: document.getElementById('s21').value.trim(), s22: document.getElementById('s22').value.trim(), s23: document.getElementById('s23').value.trim()
  }

  // include format when set 3 is a super tie-break
  const stbEl = document.getElementById('stb')
  if(stbEl && stbEl.checked){ payload.format = 'bo3_stb' }

  const saveButton = document.getElementById('guardarResultado')
  if (saveButton) {
    saveButton.disabled = true
    saveButton.textContent = 'Guardando...'
  }

  submitInFlight = true

  try{
    const res = await fetch('/api/write?action=submitResult',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
    const json = await res.json().catch(() => ({}))
    // El API rechaza los partidos a medias y dice por que; el motivo se enseña
    // tal cual, que para eso lo escribe.
    if(json && json.error === 'invalid_score'){ mostrarAviso(json.message || 'El partido no está terminado.'); return }
    if(json && json.error === 'bad_match'){ mostrarAviso(json.message); return }
    if(!res.ok || !json.ok){ throw new Error('save_failed') }
    await cerrarPrevisto(json && json.matchId)
    window.vtToast('Resultado guardado')
    // El toast vive en la pagina que se abandona: 1200 ms es lo que tarda en
    // leerse (180 ms de entrada incluidos) antes de que el navegador cambie.
    setTimeout(() => { window.location='/' }, 1200)
  }catch(e){ console.error(e); mostrarAviso('No se pudo guardar. Mira la conexión y vuelve a intentarlo.') } finally {
    submitInFlight = false
    if(saveButton){
      saveButton.disabled = false
      saveButton.textContent = 'Guardar resultado'
    }
  }
}

// load names into selects
async function loadNamesIntoSelects(){
  const isLocal = location.hostname==='localhost' || location.hostname==='127.0.0.1'
  try{
    const res = await fetch('/api/read?action=getNames')
    const db = await res.json()
    const names = (db && db.names) ? (db.names.slice().sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase()))) : []
    const ids = ['p1a','p1b','p2a','p2b']
    // El select se rellena igual que siempre y queda oculto detras del
    // buscador: sigue siendo el valor que lee submitResult(), asi que aqui no
    // se puede escribir un nombre que no este en la lista.
    for(const id of ids){ const sel=document.getElementById(id); if(!sel) continue; sel.innerHTML=''; const empty=document.createElement('option'); empty.value=''; empty.innerText='-- Nombre --'; sel.appendChild(empty); for(const n of names){ const opt=document.createElement('option'); opt.value=n; opt.innerText=n; sel.appendChild(opt) } window.vtCombo.montar(sel) }
    // Con sesion abierta, el primer hueco ya viene con tu nombre. Va aqui y no
    // en auth-client.js porque los <select> acaban de rellenarse.
    // auth-client.js lleva defer: si el fetch volvio antes que el, se espera.
    precargarFecha()
    // Si el enlace trajo jugadores, manda el enlace: preseleccionar al de la
    // sesion encima machacaria el primero de los cuatro que vienen dados.
    const puestos = precargarJugadores(names)
    const poner = () => window.vtPreseleccionarJugador && window.vtPreseleccionarJugador('p1a')
    if(puestos === 0){
      if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poner); else poner()
    }
  }catch(e){ console.error('Could not load names',e) }
}
vtCargando.arranque(loadNamesIntoSelects, 'Cargando los jugadores')

