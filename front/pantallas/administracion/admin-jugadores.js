// Directorio y ficha de Administración → Jugadores y cuentas.
// Incluye todas las cuentas y distingue sus estados para poder filtrarlas.
//
// Lee /api/read?action=exportPlayers, la misma lista que el Excel de /rating,
// y guarda con /api/write?action=updatePlayer. Las dos son sólo de admin: el
// servidor comprueba el rol antes de leer o escribir.
//
// Detalle: ai_context/exportar_jugadores.md
(function () {
  const el = vtDom.el;
  const pedir = vtApi.pedir;
  var COLORES = {
    'Activo': 'var(--vt-win)', 'Pendiente': 'var(--vt-yellow)', 'Rechazado': 'var(--vt-loss)',
    'Bloqueado': 'var(--vt-muted)', 'De baja': 'var(--vt-muted)',
    'Invitado': 'var(--vt-gold-light)', 'Sin cuenta': 'var(--vt-silver)'
  };
  var ROLES = { member: 'Jugador', admin: 'Admin' };

  var estado = { filas: [], inscripcion: [], ambiente: {}, texto: '', filtro: '', caja: null };

  // Lo que le votaron de ambiente tras los partidos (/valorar), solo cuentas.
  // Desde el 2026-10-17. Detalle: ai_context/valoraciones_y_avisos.md
  function ambienteDe(f) {
    var a = f.playerId ? estado.ambiente[f.playerId] : null;
    return a && (a.buen_rollo || a.neutro || a.mejorable) ? a : null;
  }

  function selector(pares, valor) {
    var s = el('select', { class: 'vt-select' });
    pares.forEach(function (p) { s.appendChild(el('option', { value: p[0], texto: p[1] })); });
    s.value = valor;
    return s;
  }

  // Un campo con su etiqueta. Con el texto suelto dentro de un <label> la
  // etiqueta salia sin el aspecto de las demas: .vt-field pinta a su <label>.
  var campoN = 0;
  function campo(texto, control) {
    control.id = control.id || 'fichaCampo' + (campoN += 1);
    return el('div', { class: 'vt-field' }, el('label', { for: control.id, texto: texto }), control);
  }

  // Lo que va a pasar al guardar con la opcion elegida: { valor: texto }.
  function notaSiElige(select, textos) {
    const nota = el('p', { class: 'vt-small vt-muted vt-mb-0', role: 'status', hidden: true });
    select.addEventListener('change', () => { nota.textContent = textos[select.value] || ''; nota.hidden = !nota.textContent; });
    return nota;
  }

  // «Sale de 2 partidos y de 1 torneo.»
  function deDondeSale({ partidos, torneos }) {
    const partes = [[partidos, 'partido'], [torneos, 'torneo']].filter(([n]) => n)
      .map(([n, que]) => `de ${n} ${que}${n === 1 ? '' : 's'}`);
    return partes.length ? `. Sale ${partes.join(' y ')}.` : '';
  }

  function fecha(v) {
    return v ? vtCuando.dia(v) : '—';
  }

  // ---- Lista ----

  function visibles() {
    const q = vtBusqueda.normalizar(estado.texto);
    return estado.filas.filter(function (f) {
      if (estado.filtro && f.estado !== estado.filtro) return false;
      return !q || vtBusqueda.normalizar([f.name, f.email, f.form?.fullName, f.form?.phone].join(' ')).includes(q);
    });
  }

  function distintivo(f) {
    const badge = el('span', { class: 'vt-badge vt-badge--estado', texto: f.estado });
    badge.style.setProperty('--vt-badge-color', COLORES[f.estado] || 'var(--vt-muted)');
    return badge;
  }

  function fila(f) {
    const nombre = f.name || '(sin nombre)';
    const rol = f.userId && ROLES[f.role];
    return el('li', {}, el('button', { type: 'button', class: 'vt-fila-enlace',
      'aria-label': 'Editar ' + nombre, onclick: (evento) => {
        estado.disparador = evento.currentTarget;
        history.pushState({ fichaAdministracion: clave(f) }, '');
        pantallaEditar(f);
      } },
      el('span', { class: 'vt-fila-enlace__cuerpo' },
        el('span', { class: 'vt-fila-enlace__titulo', texto: nombre }),
        f.email && el('span', { class: 'vt-small', texto: f.email }),
        el('span', { class: 'admin-fila-meta' }, distintivo(f), rol && el('span', { class: 'vt-small', texto: rol }))),
      el('span', { class: 'ms ms--sm notranslate vt-fila-enlace__flecha', translate: 'no', 'aria-hidden': 'true', texto: 'chevron_right' })));
  }

  function pintarLista() {
    const lista = estado.caja.querySelector('ul');
    const filas = visibles();
    lista.replaceChildren(...filas.map(fila));
    const estadoLista = estado.caja.querySelector('[role=status]');
    const filtrada = estado.filtro || estado.texto;
    estadoLista.textContent = filtrada && filas.length ? filas.length + (filas.length === 1 ? ' resultado' : ' resultados') : '';
    estado.caja.querySelector('.vt-vacio').hidden = filas.length > 0;
  }

  function filtros() {
    const cuantos = new Map();
    estado.filas.forEach((f) => cuantos.set(f.estado, (cuantos.get(f.estado) || 0) + 1));
    if (!cuantos.has(estado.filtro)) estado.filtro = '';
    const estados = [['', estado.filas.length], ...[...cuantos].sort(([a], [b]) => a.localeCompare(b, 'es'))];
    const buscar = el('input', { class: 'vt-input', type: 'search', 'aria-label': 'Buscar jugadores y cuentas',
      placeholder: 'Nombre, correo o teléfono', value: estado.texto });
    buscar.oninput = () => { estado.texto = buscar.value.trim(); pintarLista(); };
    const botones = el('div', { class: 'vt-filtros', role: 'group', 'aria-label': 'Estado' },
      estados.map(([valor, total]) => el('button', { type: 'button', class: 'vt-filtro',
        'aria-pressed': String(valor === estado.filtro), texto: (valor || 'Todos') + ' (' + total + ')', onclick: (evento) => {
          estado.filtro = valor;
          for (const boton of botones.children) boton.setAttribute('aria-pressed', String(boton === evento.currentTarget));
          pintarLista();
        } })));
    const alta = el('a', { class: 'vt-btn vt-btn--ghost vt-btn--sm', href: '?vista=alta' },
      el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true', texto: 'person_add' }), 'Nuevo jugador');
    const panel = el('div', { class: 'vt-card vt-campos admin-filtros' }, buscar, botones,
      el('div', { class: 'admin-directorio-pie' }, el('p', { class: 'vt-estado admin-estado', role: 'status' }), alta));
    vtBusqueda.montar(buscar);
    return panel;
  }

  // El ambiente es un extra: si falla, la lista sale igual, sin él.
  async function cargarAmbiente() {
    estado.ambiente = {};
    try {
      var j = await pedir('/api/read?action=getAmbiente');
      (j.ambiente || []).forEach(function (a) { estado.ambiente[a.player_id] = a; });
    } catch (err) { console.warn('Sin datos de ambiente', err); }
  }

  async function cargar() {
    var yo = await window.vtMe;
    estado.yo = yo && yo.email;
    var [datos, invitados] = await Promise.all([
      pedir('/api/read?action=exportPlayers', undefined, 'Inténtalo otra vez.'), window.vtAdminInvitados.filas().catch(() => null), cargarAmbiente()
    ]);
    estado.sinInvitados = !invitados;
    estado.inscripcion = datos.inscripcion || [];
    estado.filas = (datos.players || []).concat(invitados || []).sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name), 'es', { sensitivity: 'base' });
    });
  }

  const clave = (f) => (f.invitadoId ? 'i' + f.invitadoId : f.userId ? 'u' + f.userId : 'p' + f.playerId);

  function mostrarLista() {
    document.getElementById('adminFicha').hidden = true;
    document.getElementById('adminListaJugadores').hidden = false;
    document.getElementById('adminTitulo').textContent = 'Jugadores y cuentas';
    document.getElementById('adminContexto').textContent = 'Administración';
    window.vtVolver.poner(document.getElementById('adminVolver'), '/administracion');
  }

  async function abrir(recuperarFicha = true) {
    const caja = document.getElementById('adminDirectorio');
    estado.caja = caja;
    const aviso = el('p', { class: 'vt-estado', role: 'status', texto: 'Cargando jugadores…' });
    caja.replaceChildren(aviso);
    try { await cargar(); }
    catch {
      vtCargando.fallo(caja, 'No se pudo cargar la lista de jugadores.', abrir);
      return;
    }
    const falta = el('div', { hidden: !estado.sinInvitados });
    vtCargando.fallo(falta, 'No se pudieron cargar los invitados de los amistosos: la lista sale sin ellos.', () => abrir(false));
    caja.replaceChildren(filtros(), falta, el('ul', { class: 'admin-resultados', 'aria-label': 'Jugadores y cuentas' }),
      el('p', { class: 'vt-vacio', texto: 'No hay jugadores ni cuentas para esta búsqueda.' }));
    pintarLista();
    const ficha = recuperarFicha && estado.filas.find((f) => clave(f) === history.state?.fichaAdministracion);
    if (ficha) pantallaEditar(ficha);
  }

  window.addEventListener('popstate', () => {
    if (!estado.caja) return;
    const ficha = estado.filas.find((f) => clave(f) === history.state?.fichaAdministracion);
    if (ficha) pantallaEditar(ficha);
    else {
      mostrarLista();
      const foco = estado.disparador?.isConnected ? estado.disparador : estado.caja.querySelector('input[type=search]');
      foco?.focus();
    }
  });

  // ---- Editar ----

  function dato(titulo, valor) {
    return el('dl', { class: 'admin-dato' }, el('dt', { class: 'vt-small vt-muted', texto: titulo }), el('dd', { texto: valor }));
  }

  function seccionFicha(f, form, campos) {
    if (!f.playerId) return;
    campos.name = el('input', { class: 'vt-input', type: 'text', value: f.name, maxlength: 60 });
    campos.active = selector([['si', 'En activo'], ['no', 'Dado de baja']], f.playerActive === false ? 'no' : 'si');
    form.appendChild(campo('Nombre en las tablas', campos.name));
    form.appendChild(campo('Situación', campos.active));
    if (f.playerActive === false) return;
    return notaSiElige(campos.active, { no: 'Al guardar sale de los partidos y del Apocalipsis que no han empezado y de las listas de espera, y se avisa a los demás del partido. Su ficha y sus resultados se conservan.' });
  }

  // A qué estado se puede pasar desde cada uno (desde el 2026-10-18).
  // Rechazar es negar el alta: a una cuenta activa se la devuelve a
  // pendiente, no se la rechaza. «Bloqueada» no tiene pantalla.
  var ESTADOS = { pending: 'Pendiente', active: 'Activo', rejected: 'Rechazado' };
  function estadosDesde(status) {
    var a = status === 'active' ? ['active', 'pending'] : ['pending', 'active', 'rejected'];
    return a.map(function (s) { return [s, ESTADOS[s]]; });
  }

  // Lo que pasa al guardar cada cambio de estado. Aprobar y rechazar mandan un
  // correo, y en /cuenta se dice antes de hacerlo.
  function avisosDeEstado(actual) {
    if (actual === 'active') return { pending: 'Al guardar deja de poder entrar, sale de los partidos que no han empezado y de las listas de espera, y se avisa a los demás del partido.' };
    const correo = 'Al guardar se le manda un correo diciéndoselo.';
    return actual === 'rejected' ? { active: correo } : { active: correo, rejected: correo };
  }

  // El estado y el tipo se cambian aquí, salvo los de tu propia cuenta: un
  // admin podría quedarse fuera. El tipo también se elige en una pendiente:
  // es el que se le da al aprobarla.
  function seccionCuenta(f, form, campos) {
    if (!f.userId) {
      form.appendChild(el('div', { class: 'vt-small vt-muted', texto: 'Todavía no tiene cuenta en la app.' }));
      return;
    }
    var propia = estado.yo && estado.yo === f.email;
    if (ESTADOS[f.status] && !propia) {
      campos.status = selector(estadosDesde(f.status), f.status);
      form.appendChild(campo('Estado de la cuenta', campos.status));
    } else {
      form.appendChild(dato('Estado de la cuenta', ESTADOS[f.status] || f.estado));
    }
    if (!f.playerId) form.appendChild(dato('Nombre que pidió', f.name));
    form.appendChild(dato('Correo', f.email));
    if (!propia) {
      campos.role = selector([['member', 'Jugador'], ['admin', 'Admin']], f.role || 'member');
      form.appendChild(campo('Tipo de usuario', campos.role));
    } else {
      form.appendChild(dato('Tipo de usuario', ROLES[f.role]));
    }
    form.appendChild(dato('Correo confirmado', f.emailVerified ? 'Sí' : 'No'));
    if (f.createdAt) form.appendChild(dato('Alta', fecha(f.createdAt)));
    if (f.status === 'rejected' && f.rejectedAt) form.appendChild(dato('Rechazada', fecha(f.rejectedAt)));
    if (f.approvedAt && f.status !== 'rejected') form.appendChild(dato('Aprobada', fecha(f.approvedAt)));
    if (campos.status) return notaSiElige(campos.status, avisosDeEstado(f.status));
  }

  // Solo lectura: lo votan los compañeros, no se edita.
  function seccionAmbiente(f, form) {
    if (!f.playerId) return;
    var a = ambienteDe(f);
    if (!a) {
      form.appendChild(el('div', { class: 'vt-small vt-muted', texto: 'Todavía nadie ha valorado su ambiente.' }));
      return;
    }
    form.appendChild(dato('👍 Buen rollo', String(a.buen_rollo)));
    form.appendChild(dato('😐 Neutro', String(a.neutro)));
    form.appendChild(dato('👎 No tan bien', String(a.mejorable)));
    form.appendChild(el('div', { class: 'vt-small vt-muted', texto: 'Votos anónimos de sus compañeros de pista al terminar cada partido.' }));
  }

  function seccionInscripcion(f, form, campos) {
    if (!f.userId) return;
    campos.form = {};
    estado.inscripcion.forEach(function (p) {
      var valor = (f.form || {})[p.campo] || '';
      var control = p.opciones
        ? selector([['', '—']].concat(p.opciones), valor)
        : el('input', { class: 'vt-input', type: p.campo === 'phone' ? 'tel' : 'text', value: valor, maxlength: 100 });
      campos.form[p.campo] = control;
      form.appendChild(campo(p.titulo, control));
    });
  }

  function tarjeta(titulo, f, pintar, campos) {
    const grupo = el('div', { class: 'vt-rejilla admin-ficha-grid' });
    // Lo que devuelve va debajo, fuera de la rejilla: dentro, una nota a lo
    // ancho impide que se plieguen sus columnas vacias y encoge los campos.
    const nota = pintar(f, grupo, campos) || null;
    if (!grupo.childElementCount) return null;
    return el('section', { class: 'vt-card vt-campos' },
      el('div', { class: 'vt-sec-title vt-mb-0' }, el('h2', { texto: titulo })), grupo, nota);
  }

  function pantallaEditar(f) {
    const caja = document.getElementById('adminFicha');
    const titulo = document.getElementById('adminTitulo');
    document.getElementById('adminListaJugadores').hidden = true;
    caja.hidden = false;
    titulo.textContent = f.name || 'Ficha de jugador';
    document.getElementById('adminContexto').textContent = 'Jugadores y cuentas';
    titulo.tabIndex = -1;
    const atras = document.getElementById('adminVolver');
    atras.hidden = false;
    atras.onclick = () => history.back();
    const campos = {};
    const guardar = el('button', { type: 'button', class: 'vt-btn', texto: 'Guardar cambios' });
    const volver = el('button', { type: 'button', class: 'vt-btn vt-btn--ghost', texto: 'Volver a la lista', onclick: () => history.back() });
    if (f.invitadoId) {
      caja.replaceChildren(el('div', { class: 'vt-campos' }, el('div', {}, distintivo(f)),
        ...window.vtAdminInvitados.ficha(f, estado.filas, hechoEnInvitado, volver)));
      titulo.focus();
      window.scrollTo(0, 0);
      return;
    }
    const error = el('p', { class: 'vt-nota-aviso vt-nota-aviso--error', role: 'alert', hidden: true });
    guardar.onclick = () => enviar(f, campos, guardar, error);
    caja.replaceChildren(el('div', { class: 'vt-campos' },
      el('div', {}, distintivo(f)),
      tarjeta('Jugador', f, seccionFicha, campos),
      tarjeta('Cuenta', f, seccionCuenta, campos),
      tarjeta('Inscripción', f, seccionInscripcion, campos),
      tarjeta('Ambiente', f, seccionAmbiente, campos),
      error, el('div', { class: 'vt-acciones' }, volver, guardar)));
    titulo.focus();
    window.scrollTo(0, 0);
  }

  async function hechoEnInvitado(texto) {
    if (history.state?.fichaAdministracion) history.back();
    await abrir(false);
    window.vtToast(texto);
  }

  // La inscripción sólo se manda si tiene algo: las cuentas anteriores al
  // formulario la tienen vacía, y el servidor exige todas las preguntas.
  function cuerpoDe(f, campos) {
    var cuerpo = { playerId: f.playerId, userId: f.userId };
    if (campos.name) { cuerpo.name = campos.name.value; cuerpo.active = campos.active.value === 'si'; }
    if (campos.role) cuerpo.role = campos.role.value;
    if (campos.status && campos.status.value === 'pending' && f.status !== 'pending') cuerpo.status = 'pending';
    if (campos.form) {
      var respuestas = {};
      Object.keys(campos.form).forEach(function (k) { respuestas[k] = campos.form[k].value; });
      if (Object.keys(respuestas).some(function (k) { return respuestas[k]; })) cuerpo.form = respuestas;
    }
    return cuerpo;
  }

  function post(url, cuerpo) {
    return pedir(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
    }, 'Inténtalo otra vez.');
  }

  // Aprobar y rechazar van por las mismas acciones que /cuenta: crean la
  // ficha, comprueban el jugador y mandan el correo. Una rechazada se aprueba
  // pasando antes por pendiente (lo hace updatePlayer con cuerpo.status).
  async function cambiarEstado(f, campos) {
    var nuevo = campos.status && campos.status.value;
    if (!nuevo || nuevo === f.status || nuevo === 'pending') return;
    if (f.status === 'rejected' && nuevo === 'active') {
      await post('/api/write?action=updatePlayer', { userId: f.userId, status: 'pending' });
    }
    if (nuevo === 'active') await post('/api/auth?action=approveUser', { id: f.userId, role: campos.role.value });
    if (nuevo === 'rejected') await post('/api/auth?action=rejectUser', { id: f.userId });
  }

  async function enviar(f, campos, boton, error) {
    error.hidden = true;
    boton.disabled = true;
    try {
      const salidas = await post('/api/write?action=updatePlayer', cuerpoDe(f, campos));
      await cambiarEstado(f, campos);
      if (history.state?.fichaAdministracion) history.back();
      await abrir(false);
      window.vtToast('Jugador guardado' + deDondeSale(salidas));
    } catch (err) {
      error.textContent = 'No se pudo guardar: ' + err.message;
      error.hidden = false;
      boton.disabled = false;
    }
  }

  window.vtAdminJugadores = { abrir: abrir };
})();
