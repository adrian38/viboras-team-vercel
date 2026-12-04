// Crear un Apocalipsis, o cambiar la configuracion de uno que no ha empezado
// (con ?id=). Aqui solo se configura: los jugadores, las parejas y los grupos
// se preparan en /apocalipsis, que es donde se ven.
//
// Lo que se valida de verdad lo valida el servidor (api/_apocalipsis-preparar.js);
// esta pagina solo lo manda y ensena lo que conteste.
//
// Detalle: ai_context/torneo_apocalipsis.md

const CRITERIOS = {
  puntos: 'Puntos',
  diferencia: 'Diferencia de juegos',
  favor: 'Juegos a favor',
  victorias: 'Partidos ganados'
};
// Los provisionales del documento del torneo; el servidor los tiene en
// api/_apocalipsis-reglas.js y son los que vienen puestos al crear.
const POR_DEFECTO = {
  puntuacion: { victoria: 3, empate: 1, derrota: 0 },
  desempates: ['puntos', 'diferencia', 'favor', 'victorias']
};
const PISTAS_POR_FORMATO = { 16: 4, 20: 5 };
const ELIMINATORIAS = 2;

const estado = { id: null, desempates: [...POR_DEFECTO.desempates], pistas: [], empate: POR_DEFECTO.puntuacion.empate };
const $ = (id) => document.getElementById(id);

function el(tag, props, ...hijos) {
  const nodo = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') nodo.className = v;
    else if (k === 'texto') nodo.textContent = v;
    else if (k === 'onclick') nodo.addEventListener('click', v);
    else if (v !== null && v !== undefined) nodo.setAttribute(k, v);
  }
  for (const hijo of hijos.flat()) if (hijo) nodo.append(hijo);
  return nodo;
}

// --- Pistas ------------------------------------------------------------------

function cuantasPistas() {
  return PISTAS_POR_FORMATO[$('participantes').value];
}

function leerPistas() {
  return [...$('pistas').querySelectorAll('input')].map((c) => c.value.trim());
}

function pintarPistas() {
  const actuales = leerPistas();
  if (actuales.length) estado.pistas = actuales;
  const caja = $('pistas');
  caja.textContent = '';
  for (let i = 0; i < cuantasPistas(); i++) {
    const id = 'pista' + (i + 1);
    caja.append(el('div', { class: 'vt-field' },
      el('label', { for: id, texto: `Pista ${i + 1} de la app` }),
      el('input', { id, class: 'vt-input', type: 'text', maxlength: '20', value: estado.pistas[i] || String(i + 1) })));
  }
}

// --- Desempates --------------------------------------------------------------

function mover(i, salto) {
  const j = i + salto;
  if (j < 0 || j >= estado.desempates.length) return;
  const d = estado.desempates;
  [d[i], d[j]] = [d[j], d[i]];
  pintarCriterios();
}

function pintarCriterios() {
  const lista = $('criterios');
  lista.textContent = '';
  estado.desempates.forEach((c, i) => {
    const flecha = (texto, salto, etiqueta) => el('button', {
      type: 'button', class: 'vt-btn vt-btn--quiet vt-btn--sm', 'aria-label': `${etiqueta} ${CRITERIOS[c]}`,
      texto, onclick: () => mover(i, salto)
    });
    lista.append(el('li', { class: 'vt-panel vt-between' },
      el('span', { texto: `${i + 1}. ${CRITERIOS[c]}` }),
      el('span', {}, flecha('↑', -1, 'Subir'), flecha('↓', 1, 'Bajar'))));
  });
}

// --- Horario -----------------------------------------------------------------

// Las pistas se reservan por hora en punto, como en /partido-nuevo, y de 7:00
// a 23:00. Una hora guardada antes que no este en la lista se conserva: abrir
// la configuracion no puede cambiarla por la espalda.
const PRIMERA_HORA = 7;
const ULTIMA_HORA = 23;

function pintarHoras(select, actual) {
  const horas = [];
  for (let h = PRIMERA_HORA; h <= ULTIMA_HORA; h += 1) horas.push(`${String(h).padStart(2, '0')}:00`);
  if (actual && !horas.includes(actual)) horas.push(actual);
  horas.sort();
  select.textContent = '';
  select.append(el('option', { value: '', texto: 'Sin hora' }), ...horas.map((h) => el('option', { value: h, texto: h })));
  select.value = actual || '';
}

function minutos(hhmm) {
  const p = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  return p ? Number(p[1]) * 60 + Number(p[2]) : null;
}

// Cinco jornadas (o seis) seguidas de la duracion puesta, sin descansos: si
// no caben entre la hora de empezar y la de acabar, se dice. No impide
// guardar: la hora es una reserva de pistas, no una regla del torneo.
function revisarHorario() {
  const aviso = $('avisoHorario');
  const ini = minutos($('horaInicio').value);
  const fin = minutos($('horaFin').value);
  const jornadas = Number($('jornadas').value) + ELIMINATORIAS;
  const hace = jornadas * Number($('duracion').value || 0);
  aviso.hidden = true;
  if (ini === null || fin === null) return;
  const hay = fin - ini;
  if (hay < hace) {
    aviso.textContent = `Son ${jornadas} jornadas de ${$('duracion').value} minutos, ${hace} minutos seguidos, y entre las dos horas hay ${hay}.`;
    aviso.hidden = false;
  }
}

// --- Enviar ------------------------------------------------------------------

function fechaEnFormato() {
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec($('fecha').value);
  return p ? `${p[3]}/${p[2]}/${p[1]}` : '';
}

// Un empate a juegos no se puede apuntar desde el 2026-12-04, asi que la
// pantalla ya no lo pregunta. El servidor sigue guardando su punto (cuenta
// solo un empate guardado antes) y exige ganar >= empatar >= perder: se manda
// el que habia, dentro de ese margen.
function puntosDelEmpate() {
  const ganar = Number($('victoria').value);
  const perder = Number($('derrota').value);
  return Math.min(Math.max(estado.empate, perder), ganar);
}

function cuerpo() {
  return {
    participantes: Number($('participantes').value),
    jornadas: Number($('jornadas').value),
    duracion: Number($('duracion').value),
    horaInicio: $('horaInicio').value,
    horaFin: $('horaFin').value,
    precio: $('precio').value,
    pistas: leerPistas(),
    metodoParejas: $('metodoParejas').value,
    metodoGrupos: $('metodoGrupos').value,
    puntuacion: { victoria: $('victoria').value, empate: puntosDelEmpate(), derrota: $('derrota').value },
    desempates: estado.desempates
  };
}

async function guardar() {
  const aviso = $('aviso');
  const boton = $('guardarBtn');
  aviso.textContent = '';
  const datos = estado.id
    ? { op: 'configurar', eventId: estado.id, ...cuerpo() }
    : { op: 'crear', nombre: $('nombre').value.trim(), fecha: fechaEnFormato(), ...cuerpo() };
  boton.disabled = true;
  try {
    const res = await fetch('/api/write?action=apocalipsis', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos)
    });
    const r = await res.json().catch(() => null);
    if (res.status === 409 && r && r.sugerencia) {
      $('nombre').value = r.sugerencia;
      aviso.textContent = `Ya hay un torneo llamado «${datos.nombre}». Le he puesto «${r.sugerencia}»: dale otra vez, o escribe el nombre que quieras.`;
      return;
    }
    if (!res.ok || !r || r.ok === false) { aviso.textContent = (r && r.message) || 'No se ha podido guardar.'; return; }
    window.location.href = '/apocalipsis?id=' + (estado.id || r.id);
  } catch {
    aviso.textContent = 'No se ha podido guardar. Comprueba la conexión.';
  } finally {
    boton.disabled = false;
  }
}

// --- Arranque ----------------------------------------------------------------

function poner(config) {
  for (const campo of ['participantes', 'jornadas', 'duracion', 'metodoParejas', 'metodoGrupos']) {
    if (config[campo] !== null && config[campo] !== undefined) $(campo).value = String(config[campo]);
  }
  pintarHoras($('horaInicio'), config.horaInicio || '');
  pintarHoras($('horaFin'), config.horaFin || '');
  $('precio').value = config.precio === null || config.precio === undefined ? '' : String(config.precio);
  for (const k of ['victoria', 'derrota']) $(k).value = String(config.puntuacion[k]);
  estado.empate = Number(config.puntuacion.empate);
  estado.desempates = [...config.desempates];
  estado.pistas = [...(config.pistas || [])];
}

async function cargarExistente(id) {
  const res = await fetch(`/api/read?action=getApocalipsis&id=${id}&ts=${Date.now()}`);
  const d = await res.json().catch(() => null);
  if (!res.ok || !d || !d.ok) { $('aviso').textContent = 'No se ha podido cargar el torneo.'; return; }
  estado.id = d.evento.id;
  poner(d.config);
  $('titulo').textContent = 'Configurar el torneo';
  $('guardarTexto').textContent = 'Guardar la configuración';
  $('nombreYFecha').hidden = true;
  $('nombreFijo').hidden = false;
  $('nombreFijo').textContent = `${d.evento.nombre} · ${d.evento.fecha}`;
  window.vtVolver.poner(document.querySelector('.vt-volver'), '/apocalipsis?id=' + d.evento.id);
  if (!d.permitidas.includes('configurar')) {
    $('aviso').textContent = 'El torneo ya ha empezado: la configuración no se puede cambiar.';
    $('guardarBtn').disabled = true;
  }
}

function hoy() {
  const d = new Date();
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

async function arrancar() {
  const user = await window.vtMe;
  if (!user || user.role !== 'admin') { $('soloAdmin').hidden = false; return; }
  $('formulario').hidden = false;
  const id = Number(new URLSearchParams(location.search).get('id'));
  if (id) await cargarExistente(id);
  else {
    poner({ ...POR_DEFECTO, participantes: 16, jornadas: 3, duracion: 20, metodoParejas: 'equilibrado', metodoGrupos: 'equilibrado' });
    $('fecha').value = hoy();
  }
  pintarPistas();
  pintarCriterios();
  revisarHorario();
}

$('participantes').addEventListener('change', pintarPistas);
for (const id of ['horaInicio', 'horaFin', 'duracion', 'jornadas']) $(id).addEventListener('input', revisarHorario);
$('guardarBtn').addEventListener('click', guardar);

document.addEventListener('DOMContentLoaded', () => {
  window.vtCargando.arranque(arrancar, 'Cargando');
});
