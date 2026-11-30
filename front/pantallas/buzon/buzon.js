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

function el(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

async function pedir(url, opciones) {
  const res = await fetch(url, opciones);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.message || 'No se pudo completar. Inténtalo otra vez.');
  return json;
}

function elegirTipo(boton) {
  tipoElegido = boton.dataset.tipo;
  document.querySelectorAll('.tipo').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
}

async function enviar() {
  const estado = document.getElementById('estado');
  const caja = document.getElementById('texto');
  const texto = caja.value.trim();
  if (!tipoElegido) { estado.textContent = 'Elige si es una sugerencia o una queja.'; return; }
  if (texto.length < 5) { estado.textContent = 'Escribe un poco más.'; caja.focus(); return; }
  const boton = document.getElementById('enviar');
  boton.disabled = true;
  estado.textContent = 'Enviando…';
  try {
    await pedir('/api/buzon?action=enviar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: tipoElegido, texto })
    });
    caja.value = '';
    contarLetras();
    estado.textContent = '';
    window.vtToast('Enviado. Gracias, los administradores ya lo tienen.');
  } catch (e) {
    estado.textContent = e.message;
  } finally {
    boton.disabled = false;
  }
}

function contarLetras() {
  document.getElementById('letras').textContent = `${document.getElementById('texto').value.length} / 2000`;
}

function fecha(cuando) {
  return new Date(cuando).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function pintarMensaje(m) {
  const fila = el('div', m.nuevo ? 'mensaje mensaje--nuevo' : 'mensaje');
  const cabeza = el('div', 'mensaje__cabeza');
  cabeza.appendChild(el('span', 'vt-badge', TIPOS[m.tipo] || m.tipo));
  cabeza.appendChild(el('span', 'mensaje__quien', m.quien));
  cabeza.appendChild(el('span', 'mensaje__cuando', fecha(m.cuando)));
  fila.appendChild(cabeza);
  fila.appendChild(el('p', 'mensaje__texto', m.texto));
  fila.appendChild(pieDeMensaje(m));
  return fila;
}

// Procesado: quien, cuando y lo que se le contesto, si se le contesto algo.
// Sin procesar: el boton, que abre el dialogo del mensaje opcional al autor.
function pieDeMensaje(m) {
  const pie = el('div', 'mensaje__pie');
  if (m.procesado) {
    const quien = m.procesadoPor ? ` por ${m.procesadoPor}` : '';
    pie.appendChild(el('span', 'mensaje__procesado', `✓ Procesada${quien} el ${fecha(m.procesado)}`));
    if (m.respuesta) pie.appendChild(el('p', 'mensaje__respuesta', `Respuesta: «${m.respuesta}»`));
    return pie;
  }
  const boton = el('button', 'vt-btn vt-btn--ghost vt-btn--sm', 'Marcar como procesada');
  boton.type = 'button';
  boton.addEventListener('click', () => procesar(m, boton));
  pie.appendChild(boton);
  return pie;
}

// El dialogo de procesar: .vt-dialogo, el mismo cuadro que el de borrar un
// torneo (portada.js). Lo pidio Adrian el 2026-11-30 tras probar la caja
// siempre a la vista bajo cada mensaje. Devuelve el texto (vacio si no
// escribio nada) al confirmar, o null con Cancelar o Esc.
function preguntarRespuesta(m) {
  return new Promise((resolve) => {
    const dialogo = el('dialog', 'vt-dialogo');
    const texto = el('textarea', 'vt-textarea mensaje__respuesta-caja');
    texto.maxLength = 500;
    texto.placeholder = 'Mensaje (opcional)';
    texto.setAttribute('aria-label', `Mensaje para ${m.quien}, opcional`);
    const cerrar = (valor) => { dialogo.close(); dialogo.remove(); resolve(valor); };
    const cancelar = el('button', 'vt-btn vt-btn--quiet', 'Cancelar');
    cancelar.type = 'button';
    cancelar.addEventListener('click', () => cerrar(null));
    const confirmar = el('button', 'vt-btn', 'Confirmar');
    confirmar.type = 'button';
    confirmar.addEventListener('click', () => cerrar(texto.value.trim()));
    const botones = el('div', 'vt-dialogo__botones');
    botones.append(cancelar, confirmar);
    dialogo.append(el('h2', '', '¿Marcar como procesada?'),
      el('p', '', `A ${m.quien} le llegará un aviso dándole las gracias. Si escribes algo, irá en el mismo aviso.`),
      texto, botones);
    dialogo.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(null); });
    document.body.appendChild(dialogo);
    dialogo.showModal();
    texto.focus();
  });
}

async function procesar(m, boton) {
  const respuesta = await preguntarRespuesta(m);
  if (respuesta === null) return;
  boton.disabled = true;
  try {
    await pedir('/api/buzon?action=procesar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: m.id, respuesta })
    });
    window.vtToast(`Procesada. ${m.quien} ya tiene el aviso.`);
  } catch (e) {
    vtDialogo.avisar(e.message);
  }
  pintarRecibidos();
}

// Al verlos, se dan por leidos para este administrador: salen de su campanita.
async function pintarRecibidos() {
  document.getElementById('recibidos').hidden = false;
  const lista = document.getElementById('lista');
  try {
    const { mensajes } = await pedir('/api/buzon?action=lista');
    lista.textContent = '';
    if (!mensajes.length) { lista.appendChild(el('p', 'vt-vacio', 'Todavía no ha llegado nada.')); return; }
    mensajes.forEach((m) => lista.appendChild(pintarMensaje(m)));
    if (mensajes.some((m) => m.nuevo)) {
      await pedir('/api/buzon?action=leidos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hasta: Math.max(...mensajes.map((m) => m.id)) })
      });
    }
  } catch (e) {
    lista.textContent = '';
    lista.appendChild(el('p', 'vt-estado', e.message));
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
    () => window.vtMe.then((me) => (me && me.role === 'admin') ? pintarRecibidos() : null),
    'Cargando el buzón'
  );
});
