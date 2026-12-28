// Los invitados de amistoso en Administración → Jugadores y cuentas.
//
// Salen en el mismo directorio, en el filtro «Invitado» que ya tenian los
// invitados del Apocalipsis (que son fichas de `players`), y su ficha es esta: lo que dijo, su contacto si lo dejó, sus amistosos, y las
// cuatro cosas que puede hacer un administrador. Lee y escribe por
// /api/partidos (acciones `invitados` e `invitado-*`, api/_invitados-admin.js).
//
// Detalle: ai_context/amistosos.md
(function () {
  const el = vtDom.el;
  const ESTADO = 'Invitado';

  const post = (accion, cuerpo) => vtApi.pedir(`/api/partidos?action=${accion}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
  }, 'Inténtalo otra vez.');

  const fecha = (v) => (v ? vtCuando.dia(v) : '—');

  // Las filas del directorio. Si falla, el directorio sale sin ellos.
  async function filas() {
    try {
      const j = await vtApi.pedir('/api/partidos?action=invitados');
      return (j.invitados || []).map((i) => ({
        invitadoId: i.id, name: i.nombre, email: i.correo, form: { phone: i.telefono }, estado: ESTADO, invitado: i
      }));
    } catch (err) {
      console.warn('Sin invitados de amistoso', err);
      return [];
    }
  }

  function dato(titulo, valor) {
    return el('dl', { class: 'admin-dato' }, el('dt', { class: 'vt-small vt-muted', texto: titulo }), el('dd', { texto: valor }));
  }

  function tarjeta(titulo, ...hijos) {
    return el('section', { class: 'vt-card vt-campos' }, el('div', { class: 'vt-sec-title' }, el('h2', { texto: titulo })), ...hijos);
  }

  function datos(i) {
    return tarjeta('Invitado de amistoso', el('div', { class: 'vt-rejilla admin-ficha-grid' },
      dato('Nombre', i.nombre), dato('Nivel que dijo', i.nivel),
      dato('Primera vez', fecha(i.created_at)), dato('Última vez', fecha(i.usado_at)),
      i.player_id && dato('Asociado a', i.socio), i.player_id && dato('Asociado el', fecha(i.asociado_at))));
  }

  function amistosos(i) {
    if (!i.amistosos.length) return tarjeta('Amistosos', el('p', { class: 'vt-vacio', texto: 'Ya no está en ningún amistoso.' }));
    return tarjeta('Amistosos', el('ul', { class: 'admin-resultados' }, i.amistosos.map((a) => el('li', {},
      el('a', { class: 'vt-fila-enlace', href: `/partido?id=${a.id}&volver=${encodeURIComponent('/administracion?vista=jugadores')}` },
        el('span', { class: 'vt-fila-enlace__cuerpo' },
          el('span', { class: 'vt-fila-enlace__titulo', texto: a.dice }),
          a.cancelado && el('span', { class: 'vt-small vt-muted', texto: 'Cancelado' })),
        el('span', { class: 'ms ms--sm notranslate vt-fila-enlace__flecha', translate: 'no', 'aria-hidden': 'true', texto: 'chevron_right' }))))));
  }

  // Cada boton pregunta antes con el dialogo comun y, si sale bien, vuelve a
  // la lista ya cargada de nuevo (`listo`). `pregunta.falta()` dice lo que
  // queda por elegir, si queda algo: se mira antes de preguntar.
  function accion(texto, clase, pregunta, hacer, ctx) {
    return el('button', { type: 'button', class: `vt-btn ${clase}`, texto, onclick: async () => {
      const falta = pregunta.falta && pregunta.falta();
      ctx.error.textContent = falta || '';
      ctx.error.hidden = !falta;
      if (falta || !await vtDialogo.confirmar(pregunta)) return;
      try {
        await hacer();
        await ctx.listo(pregunta.hecho);
      } catch (err) {
        ctx.error.textContent = err.message;
        ctx.error.hidden = false;
      }
    } });
  }

  function contacto(i, ctx) {
    if (!i.correo && !i.telefono) return tarjeta('Contacto', el('p', { class: 'vt-small vt-muted', texto: 'No dejó contacto.' }));
    return tarjeta('Contacto', el('div', { class: 'vt-rejilla admin-ficha-grid' },
      i.correo && dato('Correo', i.correo), i.telefono && dato('Teléfono', i.telefono), dato('Lo consintió el', fecha(i.consentido_at))),
    el('div', { class: 'vt-acciones' }, accion('Borrar contacto', 'vt-btn--danger', {
      titulo: '¿Borrar su contacto?', texto: 'Se borran su correo y su teléfono. Sigue en sus amistosos.',
      aceptar: 'Borrar', peligro: true, hecho: 'Contacto borrado'
    }, () => post('invitado-borrar-contacto', { invitadoId: i.id }), ctx)));
  }

  // Los que entraron con el mismo correo o telefono: se pueden juntar en uno.
  function mismaPersona(i, otros, ctx) {
    const iguales = otros.filter((o) => o.id !== i.id && o.grupo === i.grupo && !o.player_id);
    if (!iguales.length || i.player_id) return null;
    return tarjeta('Con el mismo contacto', el('p', { class: 'vt-small vt-muted vt-mb-0',
      texto: 'Se apuntaron con el mismo correo o teléfono. Si son la misma persona, júntalos: sus amistosos pasan a esta ficha y la otra se borra.' }),
    el('div', { class: 'vt-acciones' }, iguales.map((o) => accion(`Juntar con ${o.nombre}`, 'vt-btn--ghost', {
      titulo: `¿Juntar a ${o.nombre} con ${i.nombre}?`, texto: `Los amistosos de ${o.nombre} pasan a ${i.nombre}, y la ficha de ${o.nombre} se borra.`,
      aceptar: 'Juntar', hecho: 'Invitados juntados'
    }, () => post('invitado-juntar', { invitadoId: o.id, conId: i.id }), ctx))));
  }

  // Asociar a un socio: los propuestos (mismo correo o telefono en su cuenta,
  // o la cuenta que se pidio desde su movil) van primero en la lista, con el
  // motivo; elegir sigue siendo del administrador.
  const POR = { alta: 'pidió su cuenta desde este móvil', correo: 'mismo correo', telefono: 'mismo teléfono' };
  function asociar(i, socios, ctx) {
    if (i.player_id) return null;
    const propuestos = new Set(i.propuestas.map((p) => p.id));
    const lista = [...i.propuestas.map((p) => [p.id, `${p.nombre} (${POR[p.por] || 'mismo contacto'})`]),
      ...socios.filter((s) => !propuestos.has(s.playerId)).map((s) => [s.playerId, s.name])];
    const elegir = el('select', { class: 'vt-select', id: 'socioDelInvitado', 'data-vt-busqueda': '', 'data-vt-vacio': '' },
      el('option', { value: '', texto: 'Elige un socio' }), lista.map(([id, nombre]) => el('option', { value: id, texto: nombre })));
    if (i.propuestas.length === 1) elegir.value = String(i.propuestas[0].id);
    const socio = () => elegir.vtCombo.valorFirme();
    // Cuando la ficha ya esta en la pagina, que es cuando su rotulo le apunta.
    setTimeout(() => vtCombo.montar(elegir), 0);
    const boton = accion('Asociar', 'vt-btn--ghost', {
      titulo: '¿Asociarlo a este socio?', texto: `Sus amistosos pasan a la ficha del socio, que recibe un aviso. Se borran su contacto de invitado y su enlace. Se puede deshacer, pero eso no vuelve.`,
      aceptar: 'Asociar', hecho: 'Invitado asociado', falta: () => (socio() ? '' : 'Elige a qué socio.')
    }, () => post('invitado-asociar', { invitadoId: i.id, playerId: Number(socio()) }), ctx);
    return tarjeta('Es un socio', el('p', { class: 'vt-small vt-muted vt-mb-0', texto: 'Si se ha dado de alta en el grupo, sus amistosos de invitado pueden pasar a su ficha.' }),
      el('div', { class: 'vt-field' }, el('label', { for: 'socioDelInvitado', texto: 'Socio' }), el('div', {}, elegir)), el('div', { class: 'vt-acciones' }, boton));
  }

  // Deshacer una asociacion equivocada: sus amistosos vuelven al invitado.
  function separar(i, ctx) {
    if (!i.player_id) return null;
    return tarjeta('Asociado a un socio', el('p', { class: 'vt-small vt-muted vt-mb-0',
      texto: `Sus amistosos salen en la ficha de ${i.socio}. Si no era la misma persona, deshazlo.` }),
    el('div', { class: 'vt-acciones' }, accion('Deshacer la asociación', 'vt-btn--ghost', {
      titulo: `¿Separarlo de ${i.socio}?`,
      texto: `Sus amistosos vuelven a ${i.nombre}, invitado, y ${i.socio} recibe un aviso. Su contacto y su enlace de invitado no vuelven: se borraron al asociarlo.`,
      aceptar: 'Deshacer', hecho: 'Asociación deshecha'
    }, () => post('invitado-separar', { invitadoId: i.id }), ctx)));
  }

  function borrar(i, ctx) {
    return el('div', { class: 'vt-acciones' }, accion('Borrar invitado', 'vt-btn--danger', {
      titulo: `¿Borrar a ${i.nombre}?`,
      texto: 'Sale de los amistosos que aún no se han jugado, y se avisa a quienes los juegan. En los demás queda como «Invitado», sin nombre. Se borra su contacto y su enlace deja de reconocerle. No se puede deshacer.',
      aceptar: 'Borrar', peligro: true, hecho: 'Invitado borrado'
    }, () => post('invitado-borrar', { invitadoId: i.id }), ctx));
  }

  // `f` es la fila del directorio; `todas`, las demas, para los socios y los
  // de su mismo contacto; `listo(texto)` vuelve a la lista recargada.
  function ficha(f, todas, listo, volver) {
    const i = f.invitado;
    const error = el('p', { class: 'vt-nota-aviso vt-nota-aviso--error', role: 'alert', hidden: true });
    const ctx = { error, listo };
    const otros = todas.filter((o) => o.invitado).map((o) => o.invitado);
    const socios = todas.filter((o) => o.playerId && o.estado === 'Activo');
    return [datos(i), contacto(i, ctx), amistosos(i), mismaPersona(i, otros, ctx), asociar(i, socios, ctx), separar(i, ctx),
      error, el('div', { class: 'vt-acciones' }, volver), i.player_id ? null : borrar(i, ctx)];
  }

  window.vtAdminInvitados = { filas, ficha, ESTADO };
})();
