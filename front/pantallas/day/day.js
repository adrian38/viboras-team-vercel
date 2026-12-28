// Lo que pinta /day.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de day.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

const params = new URLSearchParams(window.location.search)

const hoy = window.vtHorario.hoy()

function fechaValidaOHoy(value){
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  if(!match) return hoy
  const parsed = new Date(value + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : hoy
}

const date = fechaValidaOHoy(params.get("date"))
const parts = date.split("-")

const selectedDate = new Date(date + 'T00:00:00Z')
const diffDays = (selectedDate - new Date(hoy + 'T00:00:00Z')) / 86400000
const readonly = params.get("readonly") === "1"

// Un dia pasado no se vota (submitVote lo rechaza: getSlots borra lo vencido).
// Se llega escribiendo la URL o con un enlace viejo del grupo.
const pasado = !readonly && date < hoy

if(pasado){
  const aviso = document.getElementById("warning")
  aviso.textContent = 'Ese día ya ha pasado: ya no se puede apuntar disponibilidad.'
  aviso.hidden = false
}else if(!readonly && diffDays < 2){
  document.getElementById("warning").hidden = false
}

// El dia de la semana por delante: se llega aqui desde el calendario del
// perfil o desde un enlace del grupo, y lo que uno comprueba es si es el
// sabado o el martes, no el numero. La fecha sigue, en pequeno, porque
// «Sabado» a secas no distingue dos sabados.
const formatted = `${parts[2]}/${parts[1]}/${parts[0]}`
const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const diaDeLaSemana = DIAS_SEMANA[selectedDate.getUTCDay()]
document.getElementById("title").innerText = diaDeLaSemana
document.getElementById("fecha").innerText = formatted

const slotsDiv = document.getElementById("slots")
const enviarVoto = document.getElementById('enviarVoto')
document.getElementById('preferencias').hidden = readonly || pasado
document.getElementById('accionesDia').hidden = readonly || pasado
slotsDiv.hidden = pasado

// Lo que hay guardado para este dia: hora -> nombres. Se queda aqui para
// poder volver a marcar las horas propias cuando se sabe quien eres.
let votos = {}

// Una franja por hora de juego dentro del horario de las pistas de ese dia
// (front/comun/vt-horario.js): de 8:00 a 21:00, y el domingo de 9:00 a 18:00,
// porque la de las 21:00 es jugar de 21:00 a 22:00. Hasta el 2026-12-07 eran
// de 9:00 a 21:00 todos los dias. El servidor acepta las mismas
// (franjasDelDia en api/_horario.js).
for(const time of window.vtHorario.horas(date, 0, 60, true)){
  const franja = document.createElement(readonly ? 'span' : 'label')
  franja.className = readonly ? 'vt-chip' : 'vt-casilla'
  if(!readonly){
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.value = time
    franja.append(input)
  }
  franja.dataset.time = time
  franja.append(time)
  slotsDiv.append(franja)
}

// Las horas que uno ya tiene votadas salen marcadas. Hace falta saber
// quien eres, asi que se llama otra vez cuando el <select> de nombres se
// rellena y cada vez que cambia.
function marcarMias(){
  const yo = document.getElementById('name').value
  if(readonly) return
  slotsDiv.querySelectorAll('input').forEach(casilla=>{
    const mias = votos[casilla.value] || []
    casilla.checked = !!yo && mias.includes(yo)
  })
}

async function loadSlots(){
  const { ok, cuerpo } = await vtApi.respuesta(`/api/read?action=getSlots&date=${date}`)
  if(!ok) throw new Error('No se pudo cargar la disponibilidad.')
  votos = cuerpo
  if(readonly){
    for (const franja of slotsDiv.children) franja.hidden = !votos[franja.dataset.time]?.length
  } else marcarMias()
}

function errorDisponibilidad(texto){
  const caja = document.getElementById('errorDisponibilidad')
  caja.textContent = texto
  caja.hidden = !texto
}

async function submitVote(){
  const name = document.getElementById("name").value
  const slots = [...slotsDiv.querySelectorAll('input:checked')].map(e=>e.value)
  enviarVoto.disabled = true
  errorDisponibilidad('')
  try{
    const { status } = await vtApi.respuesta('/api/write?action=submitVote',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ date, name, slots })
    })
    if(status !== 200){
      errorDisponibilidad(status === 403 ? 'Solo puedes apuntar tu propia disponibilidad.'
        : status === 409 ? 'Ese día ya ha pasado: ya no se puede apuntar disponibilidad.'
        : 'No se pudo guardar. Elige tu nombre y vuelve a intentarlo.')
      return
    }
    window.vtToast('Disponibilidad guardada')
    await loadSlots().catch(()=>{
      errorDisponibilidad('La disponibilidad se guardó, pero no se pudo volver a cargar.')
    })
  }catch{
    errorDisponibilidad('No se pudo guardar la disponibilidad. Inténtalo otra vez.')
  }finally{
    enviarVoto.disabled = false
  }
}

// Un administrador apunta la de cualquiera y elige de la lista; un miembro,
// solo la suya (submitVote le da 403 con otro nombre), asi que su lista es
// su nombre y no se le ensena. Hasta el 2026-12-07 veia a todo el grupo.
async function nombresQuePuedoApuntar(){
  const user = await window.vtMe
  if(user && user.role !== 'admin'){
    if(!user.playerName) throw new Error('Tu cuenta todavía no está enlazada con un jugador.')
    return [user.playerName]
  }
  const { ok, cuerpo } = await vtApi.respuesta('/api/read?action=getNames')
  if(!ok || !Array.isArray(cuerpo.names)) throw new Error('No se pudo cargar la lista de jugadores.')
  document.getElementById('eligeJugador').hidden = false
  return cuerpo.names.slice().sort((a,b)=>a.localeCompare(b,'es'))
}

async function loadNames(){
  const names = await nombresQuePuedoApuntar()
  const sel = document.getElementById('name')
  sel.replaceChildren(new Option('Selecciona tu nombre', ''), ...names.map(n=>new Option(n,n)))
  sel.addEventListener('change', marcarMias)
  await window.vtPreseleccionarJugador(sel)
}

// Las franjas se quedan sin pintar hasta que se sabe lo guardado: marcar
// encima de una carga fallida borraria lo que ya habia.
async function cargarDia(){
  const caja = document.getElementById('falloDia')
  caja.hidden = true
  slotsDiv.hidden = false
  try{
    await Promise.all(readonly ? [loadSlots()] : [loadSlots(), loadNames()])
    enviarVoto.disabled = readonly
  }catch(err){
    if(err?.message?.startsWith('Tu cuenta')) return errorDisponibilidad(err.message)
    slotsDiv.hidden = true
    vtCargando.fallo(caja, 'No se pudo cargar la disponibilidad.', cargarDia)
    caja.hidden = false
  }
}

enviarVoto.addEventListener('click', submitVote)
document.addEventListener('DOMContentLoaded', ()=>{
  if(!pasado) vtCargando.arranque(cargarDia, 'Cargando el día')
})
