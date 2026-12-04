(function () {
  const { el } = window.vtDom;
  const $ = (id) => document.getElementById(id);
  const inicio = '/administracion';
  const torneos = inicio + '?vista=torneos';
  const vistas = {
    inicio: ['Administración', '/'],
    jugadores: ['Jugadores y cuentas', inicio],
    alta: ['Nuevo jugador', inicio + '?vista=jugadores'],
    torneos: ['Torneos', inicio],
    'importar-pozo': ['Importar Pozo', torneos],
    'importar-compas': ['Importar Compás', torneos],
    borrar: ['Borrar torneo', torneos]
  };

  async function post(url, datos) {
    const r = await vtApi.respuesta(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos)
    });
    if (!r.ok || !r.cuerpo.ok) throw new Error(r.cuerpo?.message || r.cuerpo?.error || 'No se pudo completar.');
    return r.cuerpo;
  }

  function alEnviar(form, accion) {
    form.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const boton = form.querySelector('button[type=submit]');
      const error = form.querySelector('[role=alert]');
      boton.disabled = true;
      error.hidden = true;
      try { await accion(form); }
      catch (err) { error.textContent = err.message; error.hidden = false; }
      finally {
        const select = form.querySelector('select');
        boton.disabled = Boolean(select && !select.value);
      }
    });
  }

  async function alta(form) {
    const nombre = form.elements['nombre-jugador'];
    const name = nombre.value.trim();
    if (!name) throw new Error('Introduce un nombre completo.');
    const r = await post('/api/write?action=submitName', { name });
    if (!r.added) throw new Error('Ese nombre ya está registrado.');
    form.reset();
    nombre.focus();
    window.vtToast('Jugador registrado');
  }

  const fecha = (iso) => iso.split('-').reverse().join('/');

  async function importar(form) {
    const [nombre, inicio, fin, csv] = form.querySelectorAll('input');
    const name = nombre.value.trim();
    if (!name) throw new Error('Introduce el nombre del torneo.');
    if (fin.value < inicio.value) throw new Error('La fecha de fin debe ser igual o posterior a la de inicio.');
    await post('/api/league-admin?action=create' + form.dataset.importar + 'Tournament', {
      name, start_date: fecha(inicio.value), end_date: fecha(fin.value), csv: await csv.files[0].text()
    });
    form.reset();
    window.vtToast('Torneo importado');
  }

  const partidos = (cantidad) => Number(cantidad) === 1 ? '1 partido' : Number(cantidad) + ' partidos';

  async function cargarTorneos() {
    const select = $('borrarTorneoSelect');
    const estado = $('adminTorneosEstado');
    const boton = $('adminBorrar').querySelector('button[type=submit]');
    select.disabled = boton.disabled = true;
    select.replaceChildren();
    estado.textContent = 'Cargando torneos…';
    try {
      const datos = await vtApi.pedir('/api/read?action=getTournaments&ts=' + Date.now());
      const lista = datos.torneos || [];
      estado.textContent = lista.length ? '' : 'No hay torneos disponibles.';
      if (!lista.length) return;
      select.replaceChildren(el('option', { value: '', texto: 'Elige un torneo' }), ...lista.map((t) =>
        el('option', { value: t.id, texto: [t.name, t.start_date, partidos(t.partidos)].filter(Boolean).join(' · ') })));
      select.disabled = false;
    } catch (error) {
      estado.replaceChildren(document.createTextNode('No se pudo cargar la lista. '),
        el('button', { type: 'button', class: 'vt-btn vt-btn--quiet vt-btn--sm', texto: 'Reintentar', onclick: cargarTorneos }));
    }
  }

  async function borrar() {
    const select = $('borrarTorneoSelect');
    if (!select.value) return;
    const id = Number(select.value);
    const descripcion = select.selectedOptions[0].label;
    select.disabled = true;
    try {
      if (!await vtDialogo.confirmar({
        titulo: '¿Borrar este torneo?',
        texto: descripcion + '. Se borrarán también sus partidos, marcadores y valoraciones. No se puede deshacer.',
        aceptar: 'Borrar torneo', peligro: true
      })) return;
      const r = await post('/api/league-admin?action=deleteTournament', { event_id: id });
      window.vtToast('Torneo borrado (' + partidos(r.partidos) + ')');
      await cargarTorneos();
    } finally { select.disabled = !select.options.length; }
  }

  async function arrancar() {
    const usuario = await window.vtMe;
    if (usuario?.role !== 'admin') { $('adminAcceso').hidden = false; return; }
    const pedida = new URLSearchParams(location.search).get('vista');
    const vista = Object.hasOwn(vistas, pedida) ? pedida : 'inicio';
    const [titulo, volver] = vistas[vista];
    $('adminTitulo').textContent = titulo;
    $('adminContexto').hidden = vista === 'inicio';
    $('adminContexto').textContent = volver === torneos ? 'Torneos' : vista === 'alta' ? 'Jugadores y cuentas' : 'Administración';
    document.title = titulo + ' · Administración';
    window.vtVolver.poner($('adminVolver'), volver);
    document.querySelector('[data-vista="' + vista + '"]').hidden = false;
    if (vista === 'jugadores') await window.vtAdminJugadores.abrir();
    if (vista === 'borrar') await cargarTorneos();
  }

  alEnviar($('adminAlta'), alta);
  alEnviar($('adminBorrar'), borrar);
  document.querySelectorAll('[data-importar]').forEach((form) => alEnviar(form, importar));
  $('borrarTorneoSelect').addEventListener('change', (evento) => {
    $('adminBorrar').querySelector('button[type=submit]').disabled = !evento.target.value;
  });
  document.addEventListener('DOMContentLoaded', () => window.vtCargando.arranque(arrancar, 'Cargando'));
})();
