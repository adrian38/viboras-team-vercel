(function () {
  const el = window.vtDom.el;

  function campoDe({ nombre, juegos, propio }) {
    const campo = el('input', {
      class: 'vt-input vt-input--numero juegos', type: 'number', inputmode: 'numeric',
      min: '0', max: '99', required: '', value: juegos ?? '', 'aria-label': 'Juegos de ' + nombre
    });
    const clase = 'marcador__equipo' + (propio ? ' marcador__equipo--yo' : '');
    return { campo, fila: el('div', { class: 'marcador__fila' }, el('span', { class: clase, texto: nombre }), campo) };
  }

  function crear({ equipos, guardar, borrar, cancelar }) {
    const campos = equipos.map(campoDe);
    const empate = el('p', {
      class: 'vt-nota-aviso vt-nota-aviso--error', role: 'status', hidden: '',
      texto: 'Vais empatados a juegos: jugad la bola de oro y apuntad cómo queda.'
    });
    const boton = el('button', { type: 'button', class: 'vt-btn',
      onclick: () => ejecutar(() => guardar({ juegos1: campos[0].campo.valueAsNumber, juegos2: campos[1].campo.valueAsNumber }))
    }, el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true', texto: 'scoreboard' }), 'Guardar resultado');
    const quitar = borrar && el('button', { type: 'button', class: 'vt-btn vt-btn--danger vt-btn--sm', texto: 'Borrar',
      onclick: () => ejecutar(async () => {
        if (await vtDialogo.confirmar({ titulo: '¿Borrar el resultado de esta pista?', aceptar: 'Borrar', peligro: true })) await borrar();
      })
    });
    const salir = cancelar && el('button', { type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm', texto: 'Cancelar', onclick: cancelar });
    let guardando = false;

    function refrescar() {
      const validos = campos.every(({ campo }) => campo.validity.valid && campo.value !== '');
      empate.hidden = !validos || campos[0].campo.valueAsNumber !== campos[1].campo.valueAsNumber;
      boton.disabled = guardando || !validos || !empate.hidden;
    }

    async function ejecutar(accion) {
      if (guardando) return;
      guardando = true;
      campos.forEach(({ campo }) => { campo.readOnly = true; });
      if (quitar) quitar.disabled = true;
      if (salir) salir.disabled = true;
      refrescar();
      try { await accion(); }
      finally {
        guardando = false;
        campos.forEach(({ campo }) => { campo.readOnly = false; });
        if (quitar) quitar.disabled = false;
        if (salir) salir.disabled = false;
        refrescar();
      }
    }

    campos.forEach(({ campo }) => campo.addEventListener('input', refrescar));
    refrescar();
    return el('div', { class: 'marcador' }, campos.map(({ fila }) => fila), empate,
      el('div', { class: 'vt-acciones' }, boton, quitar, salir));
  }

  function confirmarPerdida({ message, perdidos }) {
    return vtDialogo.confirmar({
      titulo: '¿Rehacer los cruces?',
      texto: `${message} Los partidos que no cambian se quedan como están.`,
      aceptar: perdidos === 1 ? 'Perder 1 resultado' : `Perder ${perdidos} resultados`,
      peligro: true
    });
  }

  window.vtMarcadorTorneo = { crear, confirmarPerdida };
})();
