// Lo que pinta /inscripcion.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de inscripcion.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

// Las respuestas se guardan en este navegador (localStorage) y /cuenta las
// manda con el alta. Por eso este formulario puede vivir en su propia pestana,
// como la normativa: la pestana del alta se entera por el evento `storage`.
// La validación es la misma que aplica el servidor al crear la cuenta.
// /cuenta borra las respuestas en cuanto la cuenta existe.
//
// Detalle: ai_context/cuentas_y_sesiones.md
import { OPCIONES, validarInscripcion } from '../../comun/vt-inscripcion.js'
import { errorDeCampo } from '../../comun/vt-validacion.js'
import { actualizar } from '../../comun/vt-campo.js'

const CLAVE = 'vt-inscripcion'
const CAMPOS = ['fullName', 'phone', ...Object.keys(OPCIONES)]
const form = document.getElementById('formInscripcion')
const listo = document.getElementById('listo')
const almacenamiento = document.getElementById('error')
let errorActual

function guardadas(){
  try{ const g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); return g && g.respuestas }
  catch(e){ return null }
}

// Si ya lo rellenaron, se ve lo que pusieron para poder corregirlo.
function rellenar(r){
  if(!r) return
  for(const campo of CAMPOS){
    const el = form.elements[campo]
    if(!el || !r[campo]) continue
    if(el instanceof RadioNodeList){
      for(const opcion of el) opcion.checked = opcion.value === r[campo]
    } else {
      el.value = r[campo]
      actualizar(el)
    }
  }
}

function mostrarError(campo, mensaje) {
  const elementos = form.elements[campo]
  const radio = elementos instanceof RadioNodeList
  const control = radio ? elementos[0] : elementos.hidden ? elementos.nextElementSibling : elementos
  const ancla = radio ? control.closest('.vt-casillas') : control
  const nota = errorDeCampo(control, ancla)
  nota.mostrar(mensaje)
  control.focus()
  errorActual = { campo, nota }
}

form.addEventListener('input', (ev) => {
  listo.classList.remove('visible')
  if (ev.target.name === errorActual?.campo) {
    errorActual.nota.quitar()
    errorActual = null
  }
})

form.onsubmit = (ev) => {
  ev.preventDefault()
  errorActual?.nota.quitar()
  errorActual = null
  almacenamiento.hidden = true
  listo.classList.remove('visible')
  const { form: respuestas, campo, message } = validarInscripcion(Object.fromEntries(new FormData(form)))
  if (!respuestas) { mostrarError(campo, message); return }
  try{
    localStorage.setItem(CLAVE, JSON.stringify({ respuestas, guardado: Date.now() }))
  }catch(e){
    almacenamiento.hidden = false
    return
  }
  listo.classList.add('visible')
  window.vtToast('Formulario guardado')
  listo.scrollIntoView({behavior:'smooth', block:'center'})
}

rellenar(guardadas())
