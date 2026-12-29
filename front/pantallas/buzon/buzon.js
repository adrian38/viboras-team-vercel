// Lo que pinta /buzon.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de buzon.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

// Escribe cualquiera con sesion; la lista solo se pide si la cuenta es de
// administrador, y el servidor lo vuelve a comprobar (403 a los demas).
// Detalle: ai_context/buzon_de_quejas.md
const TIPOS = { queja: 'Queja', sugerencia: 'Sugerencia' };
// La barra sale con una elegida (regla de .vt-segmentos, theme.css): sin
// ninguna, el primer «Enviar» acababa en «Elige si es una sugerencia o una
// queja». Sugerencia, porque es la que menos pesa si no se cambia; y va a la
// izquierda, porque la elegida por defecto va siempre la primera.
let tipoElegido = 'sugerencia';

// front/comun/vt-dom.js
const el = vtDom.nodo;

function elegirTipo(boton) {
  tipoElegido = boton.dataset.tipo;
  document.querySelectorAll('.tipo').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
}

async function enviar() {
  const estado = document.getElementById('estado');
  const error = document.getElementById('errorEnviar');
  error.textContent = '';
  const caja = document.getElementById('texto');
  const texto = caja.value.trim();
  if (texto.length < 5) { error.textContent = 'Escribe un poco más.'; caja.focus(); return; }
  const boton = document.getElementById('enviar');
  boton.disabled = true;
  estado.textContent = 'Enviando…';
  try {
    await vtApi.pedir('/api/buzon?action=enviar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: tipoElegido, texto })
    });
    caja.value = '';
    contarLetras();
    window.vtToast('Enviado. Gracias, los administradores ya lo tienen.');
  } catch (e) {
    error.textContent = e.message;
  } finally {
    estado.textContent = '';
    boton.disabled = false;
  }
}

function contarLetras() {
  document.getElementById('letras').textContent = `${document.getElementById('texto').value.length} / 2000`;
}

// front/comun/vt-cuando.js
const fecha = vtCuando.diaYHora;

function pintarMensaje(m) {
  const fila = el('div', m.nuevo ? 'mensaje mensaje--nuevo' : 'mensaje');
  const cabeza = el('div', 'mensaje__cabeza');
  cabeza.appendChild(el('span', 'vt-badge', TIPOS[m.tipo] || m.tipo));
  cabeza.appendChild(el('span', 'mensaje__quien', m.quien));
  cabeza.appendChild(el('span', 'vt-small', fecha(m.cuando)));
  fila.appendChild(cabeza);
  fila.appendChild(el('p', 'mensaje__texto', m.texto));
  fila.appendChild(pieDeMensaje(m));
  return fila;
}

// Procesado: quien, cuando y lo que se le contesto, si se le contesto algo,
// con «Editar respuesta» mientras el autor pueda recibirla otra vez.
// Sin procesar: el boton, que abre el dialogo del mensaje opcional al autor.
function pieDeMensaje(m) {
  const pie = el('div', 'mensaje__pie');
  if (m.procesado) {
    const quien = m.procesadoPor ? ` por ${m.procesadoPor}` : '';
    pie.appendChild(el('span', 'mensaje__procesado', `✓ Procesada${quien} el ${fecha(m.procesado)}`));
    if (m.respuesta) ponerRespuesta(pie, m);
    return pie;
  }
  const boton = el('button', 'vt-btn vt-btn--ghost vt-btn--sm', 'Marcar como procesada');
  boton.type = 'button';
  boton.addEventListener('click', () => procesar(m, boton));
  pie.appendChild(boton);
  return pie;
}

function ponerRespuesta(pie, m) {
  pie.appendChild(el('p', 'mensaje__respuesta', `Respuesta: «${m.respuesta}»`));
  if (m.respuestaEditada) {
    const quien = m.respuestaEditadaPor ? ` por ${m.respuestaEditadaPor}` : '';
    pie.appendChild(el('span', 'vt-small', `Editada${quien} el ${fecha(m.respuestaEditada)}`));
  }
  if (!m.recibeAvisos) return;
  const boton = el('button', 'vt-enlace-accion', 'Editar respuesta');
  boton.type = 'button';
  boton.addEventListener('click', () => editarRespuesta(m, boton));
  pie.appendChild(boton);
}

// Al guardar se le vuelve a enviar al autor. Si se rechaza, el cuadro vuelve a
// salir con el motivo y lo escrito; con 409 no, porque la respuesta que se
// estaba corrigiendo ya no es esa y hay que verla antes.
async function editarRespuesta(m, boton) {
  let valor = m.respuesta;
  let error;
  boton.disabled = true;
  for (;;) {
    valor = await vtDialogo.pedir({
      titulo: 'Editar respuesta', texto: `A ${m.quien} le llegará otro aviso con la respuesta nueva.`,
      multilinea: true, longitudMaxima: 500, valor, error, aceptar: 'Guardar y enviar',
      etiqueta: `Respuesta para ${m.quien}`
    });
    if (valor === null) { boton.disabled = false; return; }
    try {
      await vtApi.pedir('/api/buzon?action=editar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: m.id, anterior: m.respuesta, respuesta: valor })
      });
      window.vtToast(`Enviada. ${m.quien} ya tiene la respuesta nueva`);
      break;
    } catch (e) {
      if (e.status === 409) { await vtDialogo.avisar(e.message); break; }
      error = e.message;
    }
  }
  pintarRecibidos();
}

// El dialogo de procesar: .vt-dialogo, el mismo cuadro que el de borrar un
// torneo (portada.js). Lo pidio Adrian el 2026-11-30 tras probar la caja
// siempre a la vista bajo cada mensaje. Devuelve el texto (vacio si no
// escribio nada) al confirmar, o null con Cancelar o Esc.
//
// Sin ficha de jugador, o con la cuenta borrada, no hay a quien avisar: se
// pregunta sin prometer un aviso que no saldria.
// `valor` y `error` son los de un intento rechazado: vuelve a salir con lo
// escrito y el motivo, como «Editar respuesta».
async function preguntarRespuesta(m, valor = '', error) {
  if (!m.recibeAvisos) {
    const aviso = 'Quien lo escribió no recibe avisos en la app: no le llegará nada.';
    return await vtDialogo.confirmar({
      titulo: '¿Marcar como procesada?', texto: error ? `${error} ${aviso}` : aviso, aceptar: 'Confirmar'
    }) ? '' : null;
  }
  const respuesta = await vtDialogo.pedir({
    titulo: '¿Marcar como procesada?',
    texto: `A ${m.quien} le llegará un aviso dándole las gracias. Si escribes algo, irá en el mismo aviso.`,
    multilinea: true, longitudMaxima: 500, valor, error, aceptar: 'Confirmar',
    etiqueta: `Mensaje para ${m.quien}, opcional`, placeholder: 'Mensaje (opcional)'
  });
  return respuesta === null ? null : respuesta.trim();
}

// Con 409 no se vuelve a preguntar: otro administrador ya lo proceso.
async function procesar(m, boton) {
  let respuesta = '';
  let error;
  boton.disabled = true;
  for (;;) {
    respuesta = await preguntarRespuesta(m, respuesta, error);
    if (respuesta === null) { boton.disabled = false; return; }
    try {
      await vtApi.pedir('/api/buzon?action=procesar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: m.id, respuesta })
      });
      window.vtToast(m.recibeAvisos ? `Procesada. ${m.quien} ya tiene el aviso` : 'Procesada');
      break;
    } catch (e) {
      if (e.status === 409) { await vtDialogo.avisar(e.message); break; }
      error = e.message;
    }
  }
  pintarRecibidos();
}

// Al verlos, se dan por leidos para este administrador: salen de su campanita.
async function pintarRecibidos() {
  document.getElementById('recibidos').hidden = false;
  const lista = document.getElementById('lista');
  try {
    const { mensajes } = await vtApi.pedir('/api/buzon?action=lista', undefined, 'No se pudieron cargar los mensajes.');
    lista.textContent = '';
    if (!mensajes.length) { lista.appendChild(el('p', 'vt-vacio', 'Todavía no ha llegado nada.')); return; }
    mensajes.forEach((m) => lista.appendChild(pintarMensaje(m)));
    // Si esto falla, siguen de no leidos y no pasa nada mas: la lista ya esta
    // pintada y no se borra por ello.
    if (mensajes.some((m) => m.nuevo)) {
      vtApi.pedir('/api/buzon?action=leidos', {
        velo: false, method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hasta: Math.max(...mensajes.map((m) => m.id)) })
      }).catch((e) => console.error('leidos', e));
    }
  } catch (e) {
    vtCargando.fallo(lista, e, pintarRecibidos);
  }
}

document.querySelectorAll('.tipo').forEach((b) => b.addEventListener('click', () => elegirTipo(b)));
document.getElementById('texto').addEventListener('input', contarLetras);
document.getElementById('enviar').addEventListener('click', enviar);
// auth-client.js va con defer: window.vtMe existe en DOMContentLoaded, no antes.
document.addEventListener('DOMContentLoaded', () => {
  // El arranque cubre las dos ramas: saber quien eres y, si eres
  // administrador, traerte los mensajes. Si solo se tapara la rama de admin,
  // quien no lo es se quedaria mirando la pagina tapada hasta el rescate.
  vtCargando.arranque(
    async () => {
      const usuario = await window.vtMe;
      if (usuario?.role !== 'admin') return;
      if (new URLSearchParams(location.search).get('vista') === 'recibidos') {
        document.getElementById('escribirMensaje').hidden = true;
      }
      await pintarRecibidos();
    },
    'Cargando el buzón'
  );
});
