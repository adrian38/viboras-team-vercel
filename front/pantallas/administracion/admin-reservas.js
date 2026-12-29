// Administración → App de reservas: quién puede entrar en la aplicación
// hermana, y darle o quitarle el acceso a una cuenta.
//
// Lee /api/read?action=exportPlayers, la misma lista que «Jugadores y
// cuentas», y guarda con /api/write?action=accesoReservas (api/_reservas.js).
//
// Detalle: ai_context/app_hermana_de_reservas.md
(function () {
  const { el } = vtDom;
  const $ = (id) => document.getElementById(id);
  const CUENTA = { pending: 'pendiente', blocked: 'bloqueada', rejected: 'rechazada' };

  const nombreDe = (f) => f.name || f.email;

  function decir(error, texto) {
    error.textContent = texto;
    error.hidden = !texto;
  }

  // Lo que hay que saber de quien tiene el acceso puesto. La app de reservas
  // sólo mira que la cuenta esté activa: a un dado de baja lo deja entrar.
  function nota(f) {
    if (f.status !== 'active') return `Cuenta ${CUENTA[f.status] || f.estado}: ahora no puede entrar`;
    return f.playerActive === false ? 'De baja en el grupo, pero puede entrar' : '';
  }

  function fila(f) {
    const nombre = nombreDe(f);
    const aviso = nota(f);
    return el('li', { class: 'vt-panel vt-panel--estado' },
      el('div', { class: 'vt-grow admin-acceso' },
        el('div', { texto: nombre }),
        f.name && el('div', { class: 'vt-small', texto: f.email }),
        aviso && el('div', { class: 'vt-small', texto: aviso })),
      f.bookingRole === 'admin'
        ? el('span', { class: 'vt-badge', texto: 'Administrador' })
        : el('button', { type: 'button', class: 'vt-btn vt-btn--danger vt-btn--sm', texto: 'Quitar',
          'aria-label': 'Quitar el acceso a ' + nombre, onclick: () => quitar(f) }));
  }

  function pintar(filas) {
    const cuentas = filas.filter((f) => f.userId)
      .sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), 'es', { sensitivity: 'base' }));
    const dentro = cuentas.filter((f) => f.bookingRole);
    $('reservasLista').replaceChildren(...dentro.map(fila));
    $('reservasVacio').hidden = dentro.length > 0;

    const fuera = cuentas.filter((f) => !f.bookingRole && f.estado === 'Activo');
    const select = $('reservasJugador');
    select.replaceChildren(el('option', { value: '', texto: 'Elige un jugador' }),
      ...fuera.map((f) => el('option', { value: f.userId, texto: nombreDe(f) })));
    vtCombo.montar(select);
    $('adminDarAcceso').hidden = !fuera.length;
  }

  // Si la lista no llega, en su sitio sale el motivo con «Reintentar».
  function abrir() {
    return vtCargando.formulario($('adminReservas'), async () => {
      const datos = await vtApi.pedir('/api/read?action=exportPlayers', undefined, 'No se pudo cargar quién tiene acceso.');
      pintar(datos.players || []);
    });
  }

  // Un 4xx es que la lista de delante ya no es la de la base (otro
  // administrador se adelantó): se vuelve a pedir y el motivo se queda.
  async function cambiar(userId, acceso, error, hecho) {
    decir($('reservasErrorDar'), '');
    decir($('reservasErrorQuitar'), '');
    try {
      await vtApi.pedir('/api/write?action=accesoReservas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, acceso })
      });
    } catch (err) {
      if (err.status >= 400 && err.status < 500) await abrir();
      decir(error, err.message);
      return;
    }
    window.vtToast(hecho);
    await abrir();
  }

  async function quitar(f) {
    const nombre = nombreDe(f);
    if (!await vtDialogo.confirmar({
      titulo: `¿Quitar el acceso a ${nombre}?`,
      texto: 'Dejará de poder entrar en la app de reservas, en cinco minutos como mucho. Las reservas que tenga puestas allí no se anulan.',
      aceptar: 'Quitar acceso', peligro: true
    })) return;
    await cambiar(f.userId, false, $('reservasErrorQuitar'), 'Acceso quitado a ' + nombre);
    // El botón pulsado ya no está: el foco se queda en la lista.
    $('reservasTitulo').focus();
  }

  $('adminDarAcceso').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const select = $('reservasJugador');
    const error = $('reservasErrorDar');
    const userId = Number(select.vtCombo.valorFirme());
    if (!userId) { decir(error, 'Elige un jugador de la lista.'); return; }
    const boton = evento.target.querySelector('button[type=submit]');
    boton.disabled = true;
    try { await cambiar(userId, true, error, 'Acceso dado a ' + select.selectedOptions[0].text); }
    finally { boton.disabled = false; }
  });

  window.vtAdminReservas = { abrir };
})();
