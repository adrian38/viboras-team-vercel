// Rellena el perfil de /cuenta con lo que responde /api/perfil. Lo llama
// pintarSesion() en cuenta.html, una vez, cuando ya se sabe quien ha entrado.
//
// Fichero aparte y no dentro de la pagina: cuenta.html ya lleva el alta, la
// entrada, Google y el panel de administracion, y el techo son 600 lineas de
// JavaScript por fichero (AGENTS.md).
//
// Lo que la pagina ensena y no sale de aqui:
//
//   - el rating, que lo calcula el navegador en /rating a partir del
//     historico. Aqui solo se ensena la salida inicial, que si esta en la
//     base, y un enlace.
//
// Lo que escribe: el lado de pista, la ficha y la foto.
;(function(){

const $ = (id) => document.getElementById(id)

function texto(id, valor){
  const nodo = $(id)
  if(nodo) nodo.innerText = valor === null || valor === undefined ? '—' : String(valor)
}

function ver(id, visible){
  const nodo = $(id)
  if(nodo) nodo.hidden = !visible
}

// 2026-10-31 -> "31 oct 2026". Las fechas llegan como ISO (timestamptz de
// Postgres) o como AAAA-MM-DD; las dos las entiende Date. El dia, el de Madrid
// (vtCuando), no el del movil.
const MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic']
function fecha(valor){
  if(!valor) return null
  const d = new Date(valor)
  if(isNaN(d)) return null
  const [dia, mes, ano] = vtCuando.dia(d).split('/').map(Number)
  return dia + ' ' + MESES[mes - 1] + ' ' + ano
}

/* ------------------------------------------------------------- cuenta -- */

function pintarCuenta(c){
  // El nombre y el correo los pinta ya pintarSesion() con lo que devuelve
  // /api/auth?action=me, antes de que esto llegue.
  texto('pInicial', window.vtFoto.iniciales(c.nombre || c.correo))
  ver('pVerificado', c.correoVerificado)
  ver('pActivo', c.estado === 'active')
  texto('pAlta', fecha(c.alta) || 'fecha desconocida')
  ver('pSalidaFrase', c.salida !== null)
  if(c.salida !== null) texto('pSalida', Math.round(c.salida) + ' pts')
  pintarFoto(c)
}

/* --------------------------------------------------------------- foto -- */

// El círculo abre la foto ampliada y sus acciones, o el diálogo de edición
// si aún no hay imagen. Dos <input> y no uno: en Android el de
// solo `accept="image/*"` abre el selector de fotos del sistema, que no
// ofrece la camara (visto en el movil de Adrian, 2026-11-30); el de
// `capture="user"` la abre directamente, en frontal. Se guarda nada mas
// elegirla, sin boton de guardar, igual que el lado de pista. Sin jugador no
// hay donde colgarla y el circulo no hace nada.
function pintarFoto(c){
  const circulo = $('pInicial')
  window.vtFoto.pintar(circulo, c.jugador, c.foto)
  if(!c.jugador) return
  let version = c.foto
  const camara = $('pFotoCamara')
  const fichero = $('pFotoFichero')
  const boton = $('btnFoto')
  boton.disabled = false
  $('pFotoLapiz').hidden = false
  const cambiar = async (sacarFoto) => {
    boton.setAttribute('aria-busy', 'true')
    texto('pFotoError', '')
    try{
      version = await window.vtFoto.guardar(await sacarFoto())
      window.vtFoto.pintar(circulo, c.jugador, version)
      window.vtToast(version ? 'Foto guardada.' : 'Foto quitada.')
    }catch(err){
      texto('pFotoError', err.message)
    }finally{
      boton.removeAttribute('aria-busy')
      camara.value = fichero.value = ''
    }
  }
  const ejecutar = (que) => {
    if(que === 'quitar') cambiar(async () => '')
    else if(que) que.click()
  }
  boton.onclick = async () => {
    if(boton.getAttribute('aria-busy')) return
    const opciones = [
      {texto: 'Cámara', icono: 'photo_camera', valor: camara},
      {texto: 'Galería', icono: 'photo_library', valor: fichero}
    ]
    if(version) opciones.push({texto: 'Quitar foto', icono: 'delete', valor: 'quitar', peligro: true})
    const img = circulo.querySelector('img')
    if(img?.naturalWidth){
      window.vtVisor.abrir(img, 'Foto de perfil', {
        controles: true,
        acciones: opciones.map(({ valor, ...opcion }) => ({ ...opcion, ejecutar: () => ejecutar(valor) }))
      })
      return
    }
    const que = await window.vtDialogo.elegir({
      titulo: 'Foto de perfil',
      texto: 'La ve el grupo en Comunidad y en tu perfil de jugador.',
      opciones
    })
    ejecutar(que)
  }
  for(const campo of [camara, fichero]){
    campo.onchange = () => {
      const elegido = campo.files[0]
      if(elegido) cambiar(() => window.vtFoto.preparar(elegido))
    }
  }
}

// Que fila se puede cambiar y cual no lo dice el servidor (campo.editable),
// que es quien lo tiene que decidir: la pagina solo pinta el candado o el
// lapiz segun lo que le digan.

function icono(nombre){
  const n = document.createElement('span')
  n.className = 'ms ms--sm notranslate'
  n.setAttribute('translate', 'no')
  n.setAttribute('aria-hidden', 'true')
  n.innerText = nombre
  return n
}

function filaFicha(titulo, valor, fija){
  const fila = document.createElement('div')
  fila.className = 'ficha__fila' + (fija ? ' ficha__fila--fija' : '')
  const et = document.createElement('span')
  et.className = 'ficha__et'
  et.innerText = titulo
  const val = document.createElement('span')
  val.className = 'ficha__val'
  const texto = document.createElement('span')
  texto.className = 'ficha__texto'
  texto.textContent = valor === null || valor === undefined ? '—' : String(valor)
  val.appendChild(texto)
  if(fija) val.appendChild(icono('lock'))
  fila.appendChild(et)
  fila.appendChild(val)
  return fila
}

// El lapiz de una fila que si se puede cambiar. Solo se ve en modo edicion:
// fuera de el, la ficha es una lista que se lee.
function lapiz(campo, fila){
  const boton = document.createElement('button')
  boton.className = 'vt-btn vt-btn--quiet vt-btn--icon ficha__lapiz'
  boton.type = 'button'
  boton.setAttribute('aria-label', 'Cambiar ' + campo.titulo.toLowerCase())
  boton.appendChild(icono('edit_note'))
  boton.addEventListener('click', () => abrirEditor(campo, fila))
  return boton
}

// El valor se cambia en la propia fila: un control, guardar y cancelar. Lo
// que vale cada campo lo dice el servidor (campo.opciones), que es quien lo
// valida; aqui solo se ofrece.
function control(campo){
  if(!campo.opciones){
    const input = document.createElement('input')
    input.className = 'vt-input ficha__input'
    input.type = campo.campo === 'phone' ? 'tel' : 'text'
    input.value = campo.crudo || ''
    return input
  }
  const select = document.createElement('select')
  select.className = 'vt-select ficha__input'
  for(const [valor, texto] of campo.opciones){
    const op = document.createElement('option')
    op.value = valor
    op.textContent = texto
    if(valor === campo.crudo) op.selected = true
    select.appendChild(op)
  }
  return select
}

// Con vtApi.pedir: un fallo de red tambien llega aqui como mensaje. Con el
// fetch suelto de antes rechazaba la promesa y «Guardar» se quedaba
// desactivado para siempre, sin decir nada.
async function guardarCampo(campo, valor, aviso, entrada){
  try {
    const json = await vtApi.pedir('/api/perfil?action=ficha', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({campo: campo.campo, valor})
    }, 'No se pudo guardar.')
    return json.ficha
  } catch(err) {
    aviso.textContent = err.message
    aviso.hidden = false
    entrada.setAttribute('aria-invalid', 'true')
    return null
  }
}

function abrirEditor(campo, fila){
  const val = fila.querySelector('.ficha__val')
  val.innerHTML = ''
  const entrada = control(campo)
  // El rechazo del servidor, debajo del campo: .vt-nota-aviso--error, como
  // los demas errores de un formulario (theme.css).
  const aviso = document.createElement('p')
  aviso.className = 'vt-nota-aviso vt-nota-aviso--error ficha__aviso'
  aviso.setAttribute('role', 'alert')
  aviso.id = 'fichaAviso-' + campo.campo
  aviso.hidden = true
  entrada.setAttribute('aria-describedby', aviso.id)
  const guardar = document.createElement('button')
  guardar.className = 'vt-btn vt-btn--sm'
  guardar.type = 'button'
  guardar.innerText = 'Guardar'
  const cancelar = document.createElement('button')
  cancelar.className = 'vt-btn vt-btn--quiet vt-btn--sm'
  cancelar.type = 'button'
  cancelar.innerText = 'Cancelar'
  cancelar.addEventListener('click', () => pintarFicha(ultimaCuenta))
  guardar.addEventListener('click', async () => {
    guardar.disabled = true
    aviso.hidden = true
    const ficha = await guardarCampo(campo, entrada.value, aviso, entrada)
    guardar.disabled = false
    if(!ficha) return
    ultimaCuenta = {...ultimaCuenta, ficha}
    pintarFicha(ultimaCuenta)
  })
  val.appendChild(entrada)
  val.appendChild(guardar)
  val.appendChild(cancelar)
  fila.appendChild(aviso)
  entrada.focus()
}

// innerText y createElement en vez de innerHTML: aqui entra el nombre y el
// telefono que escribio una persona.
// La ultima respuesta del API, para repintar la ficha sin volver a pedirla
// al guardar o al cancelar.
let ultimaCuenta = null
let editando = false

function modoEdicion(valor){
  editando = valor
  // Solo el texto: con innerText sobre el boton se perdia el icono.
  texto('pEditarFichaTexto', valor ? 'Listo' : 'Editar')
  if(ultimaCuenta) pintarFicha(ultimaCuenta)
}

function pintarFicha(c){
  ultimaCuenta = c
  const caja = $('pFicha')
  if(!caja) return
  // Las cuentas anteriores al formulario (2026-10-17) no tienen respuestas:
  // ocho filas vacias no dicen nada, una frase si.
  const vacia = (c.ficha || []).every((campo) => !campo.valor)
  ver('pSinFicha', vacia)
  caja.innerHTML = ''
  caja.appendChild(filaFicha('Nombre en el grupo', c.nombre, true))
  caja.appendChild(filaFicha('Correo', c.correo, true))
  if(vacia) return
  for(const campo of c.ficha || []){
    const fila = filaFicha(campo.titulo, campo.valor, !campo.editable)
    if(campo.editable && editando) fila.querySelector('.ficha__val').appendChild(lapiz(campo, fila))
    caja.appendChild(fila)
  }
  const boton = $('pEditarFicha')
  if(boton) boton.hidden = !(c.ficha || []).some((f) => f.editable)
}

/* ------------------------------------------------------ lado de pista -- */

function marcarLado(lado){
  for(const boton of document.querySelectorAll('.lado__op')){
    boton.setAttribute('aria-pressed', String(boton.dataset.lado === lado))
  }
}

// Se pinta el lado nuevo antes de que conteste el servidor: si falla, se
// vuelve al que habia y se dice. Esperar a la respuesta para mover el boton
// deja la pulsacion sin efecto visible medio segundo. Devuelve si se guardo.
async function elegirLado(lado, anterior){
  marcarLado(lado)
  texto('pLadoError', '')
  const botones = document.querySelectorAll('.lado__op')
  for(const b of botones) b.disabled = true
  try{
    await vtApi.pedir('/api/perfil?action=lado', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({lado})
    })
    $('pLadoPie').hidden = true
    window.vtToast('Guardado.')
    return true
  }catch(err){
    marcarLado(anterior)
    texto('pLadoError', err.message || 'No se pudo guardar. Vuelve a intentarlo.')
    return false
  }finally{
    for(const b of botones) b.disabled = false
  }
}

// «Mientras no elijas…» explica por que sale marcado «Los dos» sin haberlo
// tocado; con Drive o Reves elegido era falso y se seguia viendo (hasta el
// 2026-12-07). El servidor da 'ambos' tambien a quien no ha elegido.
function pintarLado(lado){
  let actual = lado
  marcarLado(actual)
  $('pLadoPie').hidden = lado !== 'ambos'
  for(const boton of document.querySelectorAll('.lado__op')){
    // Si no se guarda, `actual` vuelve al de antes, como el boton: si no, se
    // quedaba con el nuevo y volver a tocarlo no hacia nada (hasta 2026-12-06).
    boton.addEventListener('click', async () => {
      const nuevo = boton.dataset.lado
      if(nuevo === actual) return
      const anterior = actual
      actual = nuevo
      if(!await elegirLado(nuevo, anterior) && actual === nuevo) actual = anterior
    })
  }
}

/* ----------------------------------------------------------- partidos -- */

function pintarPersona(id, dato, sufijo){
  ver(id, Boolean(dato))
  if(!dato) return
  texto(id + 'Nombre', dato.nombre)
  const cuantos = dato.veces + (Number(dato.veces) === 1 ? ' partido' : ' partidos')
  // El porcentaje es de partidos GANADOS juntos, no de partidos jugados
  // juntos: «25% juntos» se leia como lo segundo y era lo primero.
  texto(id + 'Dato', sufijo === '%'
    ? cuantos + ' · ' + dato.porcentaje + '% ganados'
    : cuantos)
  const ini = $(id + 'Ini')
  if(ini) ini.innerText = window.vtFoto.iniciales(dato.nombre)
  window.vtFoto.pintar(ini, dato.id, dato.foto)
}

function pintarPartidos(p){
  texto('pJugados', p.jugados)
  texto('pGanados', p.ganados)
  texto('pPct', p.porcentaje + '%')
  texto('pRacha', p.racha)
  texto('pSetsFav', p.setsFavor)
  texto('pSetsCon', p.setsContra)
  const total = p.setsFavor + p.setsContra
  const barra = $('pBarraSets')
  if(barra) barra.style.width = (total ? Math.round((p.setsFavor / total) * 100) : 0) + '%'
  texto('pUltimo', fecha(p.ultimo) || 'sin partidos')
  pintarPersona('pCompa', p.companero, '%')
  pintarPersona('pRival', p.rival, 'n')
}

/* -------------------------------------------------------- valoracion -- */

// Lo que votaron los companeros en /valorar («Comparado con su rating: ¿jugo
// como cabia esperar?»), no una medida del motor.
const NIVEL = {
  '-1': 'Su nivel real es inferior',
  '0': 'Su nivel real coincide',
  '1': 'Su nivel real es superior'
}

function signo(neto){
  if(neto > 0) return '1'
  if(neto < 0) return '-1'
  return '0'
}

// Cinco estrellas: llena, media o vacia segun la calificacion. La media se dibuja con
// el degradado que define la pagina, porque la fuente de iconos viene con
// FILL 0 y no trae estrella llena.
function pintarEstrellas(nota){
  const caja = $('pEstrellas')
  if(!caja) return
  caja.innerHTML = ''
  for(let i = 1; i <= 5; i++){
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const uso = document.createElementNS('http://www.w3.org/2000/svg', 'use')
    uso.setAttribute('href', '#estrella')
    const lleno = nota >= i ? 'currentColor' : (nota >= i - 0.5 ? 'url(#mediaEstrella)' : 'transparent')
    svg.setAttribute('fill', lleno)
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1')
    svg.appendChild(uso)
    caja.appendChild(svg)
  }
  caja.setAttribute('aria-label', nota.toFixed(1).replace('.', ',') + ' sobre 5')
}

const coma = (n) => n.toFixed(1).replace('.', ',')

// La fiabilidad es la del ranking: el RD de Glicko, el mismo numero que la
// tarjeta de rating enseña como «Media» o «Alta». No hay otra fiabilidad en
// esta pantalla; la que hubo aqui hasta el 2026-10-31, calculada con votos y
// partidos, era un invento que ademas chocaba de nombre con esta.
// De 0 a 1 para poder
// multiplicar: RD 350 (nadie sabe nada de ti) es 0 y RD 80 (el suelo del
// motor) es 1. Los dos limites son los del motor, no inventados aqui.
function fiabilidadDeRd(rd){
  return window.vtCalificacion.fiabilidadDeRd(rd)
}

// La calificacion: las opiniones de buen rollo del grupo, pesadas por lo
// seguro que esta el motor de tu ranking. El 3 es el centro —sin fiabilidad
// no se sabe lo bastante para subir ni para bajar— y la fiabilidad
// multiplica en vez de sumar, que es lo que evita que dos opiniones den un 5
// redondo.
function calificacionDe(buenRollo, fiabilidad){
  return window.vtCalificacion.calificacionDe(buenRollo, fiabilidad)
}

// Lo ultimo que llega del API, para componer la calificacion cuando el motor
// tenga el RD: las dos mitades no vienen a la vez.
let ultimaValoracion = null

// La llama cuenta-rating.js cuando el motor termina. Antes de eso falta la
// mitad de la cuenta, asi que la caja esta escondida.
function pintarCalificacion(rd){
  const v = ultimaValoracion
  if(!v || v.buenRollo === null) return
  const fiabilidad = fiabilidadDeRd(rd)
  const calificacion = calificacionDe(v.buenRollo, fiabilidad)
  pintarEstrellas(calificacion)
  texto('pNota', coma(calificacion))
  texto('pVotos', v.votos + (v.votos === 1 ? ' opinión' : ' opiniones'))
  const barra = $('pBarraFiab')
  if(barra) barra.style.width = Math.round(fiabilidad * 100) + '%'
  texto('pValorFiab', window.getFiabilidadConfig(rd).label)
  ver('pConVotos', true)
}

function pintarValoracion(v){
  ultimaValoracion = v
  // La caja de la nota no se enseña hasta que el motor da el RD; la frase de
  // «todavia no te ha valorado nadie» se sabe ya.
  ver('pSinVotos', v.buenRollo === null)
  texto('pNivel', v.nivelVotos ? NIVEL[signo(v.nivelNeto)] : 'Sin votos')
  // Son partidos por valorar, no valoraciones sueltas: en cada uno hay tres
  // compañeros y dos preguntas.
  texto('pPendientes', v.pendientes
    ? (v.pendientes === 1 ? 'Te falta valorar un partido' : 'Te faltan ' + v.pendientes + ' partidos por valorar')
    : 'Los tienes todos valorados')
  ver('pValorar', v.pendientes > 0)
}

/* ---------------------------------------------------- disponibilidad -- */

const DIAS = ['L','M','X','J','V','S','D']

const enlaceDeDia = (iso) => '/day?date=' + iso + '&volver=' + encodeURIComponent('/cuenta')

// Los siete dias que vienen, empezando hoy. La base no guarda el pasado
// (getSlots borra las franjas vencidas), asi que esto es lo que hay votado de
// aqui en adelante, no un historico.
function pintarDisponibilidad(d){
  const caja = $('pSemana')
  if(!caja) return
  const votados = new Set((d.dias || []).map((x) => x.dia))
  caja.innerHTML = ''
  const dia = new Date(window.vtHorario.hoy() + 'T00:00:00Z')
  let primeroSinVotar = null
  for(let i = 0; i < 7; i++, dia.setUTCDate(dia.getUTCDate() + 1)){
    const iso = dia.toISOString().slice(0, 10)
    const si = votados.has(iso)
    if(!si && !primeroSinVotar) primeroSinVotar = iso
    const col = document.createElement('div')
    const et = document.createElement('span')
    et.className = 'semana__dia'
    et.innerText = DIAS[(dia.getUTCDay() + 6) % 7]
    // Cada dia lleva a su pagina de votacion. El `volver` es lo que hace que
    // su «Atras» traiga de vuelta aqui y no a la portada.
    const celda = document.createElement('a')
    celda.className = 'semana__celda' + (si ? ' semana__celda--si' : '')
    celda.href = enlaceDeDia(iso)
    celda.innerText = si ? '✓' : '·'
    celda.title = (si ? 'Votado el ' : 'Votar el ') + iso
    col.appendChild(et)
    col.appendChild(celda)
    caja.appendChild(col)
  }
  const votar = $('pVotar')
  if(votar) votar.href = enlaceDeDia(primeroSinVotar || (d.dias[0] && d.dias[0].dia))
  texto('pFranjas', d.franjas
    ? d.franjas + (d.franjas === 1 ? ' franja votada' : ' franjas votadas') + ' por delante'
    : 'No tienes ninguna franja votada')
}

function pintarDispositivos(d){
  texto('pPush', d.push
    ? 'Activos en ' + d.push + (d.push === 1 ? ' dispositivo' : ' dispositivos')
    : 'Sin activar en ningún dispositivo')
  texto('pBuzon', d.buzon
    ? d.buzon + (d.buzon === 1 ? ' mensaje enviado' : ' mensajes enviados')
    : 'No has enviado ninguno')
}

/* ---------------------------------------------------------------- api -- */

// Un fallo aqui no puede tumbar la pagina: lo importante de /cuenta es entrar
// y salir, y eso no depende de esto. Las tarjetas se quedan escondidas.
async function pedirPerfil(){
  return vtApi.pedir('/api/perfil', {headers:{accept:'application/json'}}, 'No se pudieron cargar tus datos.')
}

// La llama pintarSesion() y la espera, con el velo de arranque puesto: aqui
// no se pide otro velo ni se lanza nada por libre.
async function pintarPerfil(){
  let datos = null
  try{
    datos = await pedirPerfil()
  }catch(err){
    console.error('perfil', err)
    ver('pErrorPerfil', true)
    vtCargando.fallo($('pErrorPerfil'), err, pintarPerfil)
    return
  }
  ver('pErrorPerfil', false)
  pintarCuenta(datos.cuenta)
  pintarFicha(datos.cuenta)
  const editar = $('pEditarFicha')
  // onclick y no addEventListener: «Reintentar» vuelve a pasar por aqui.
  if(editar) editar.onclick = () => modoEdicion(!editando)
  const conJugador = Boolean(datos.partidos)
  // Sin ficha de jugador no hay donde guardar el lado, asi que la tarjeta no
  // se ensena: seria un boton que no hace nada.
  ver('pTarjetaLado', conJugador)
  if(conJugador) pintarLado(datos.cuenta.lado)
  ver('pTarjetaPartidos', conJugador)
  ver('pTarjetaValoracion', conJugador)
  ver('pTarjetaDisponibilidad', conJugador)
  if(conJugador){
    pintarPartidos(datos.partidos)
    pintarValoracion(datos.valoraciones)
    pintarDisponibilidad(datos.disponibilidad)
  }
  pintarDispositivos(datos.dispositivos)
  // El rating lo calcula el navegador (cuenta-rating.js) y tarda mas que
  // todo lo demas junto, pero SE ESPERA: su tarjeta, su grafica y la
  // calificacion de estrellas tienen que estar pintadas antes de que la
  // pagina se vea. Si falla, la pagina sale igual y sin su tarjeta.
  if(conJugador && window.pintarRating){
    await window.pintarRating(datos.cuenta.nombre, datos.cuenta.salida)
      .catch((err) => console.error('rating', err))
  }
}

window.pintarPerfil = pintarPerfil
window.pintarCalificacion = pintarCalificacion
// El perfil publico de otro jugador (/jugador) pinta las mismas tarjetas de
// partidos y valoracion con estas dos, en vez de una copia. Lo que alli no
// existe (pendientes, el boton de valorar) lo saltan ver() y texto(), que no
// fallan si el nodo no esta.
window.vtPerfil = {pintarPartidos, pintarValoracion}

})()
