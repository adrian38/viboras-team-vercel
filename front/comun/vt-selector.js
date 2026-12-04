// Selector desplegable para un <select> simple con etiqueta explícita.
// El select conserva el valor y recibe input/change. Tras cambiar su valor
// u opciones por código, llamar a actualizar() para refrescar el botón.
(function () {
  const { el } = window.vtDom;
  const montados = new WeakMap();

  function elegir(select, titulo, disparador, actualizar) {
    const seleccion = select.selectedIndex;
    const opciones = Array.from(select.options, (opcion, indice) => el('button', {
      type: 'submit', value: String(indice),
      class: 'vt-btn vt-btn--ghost vt-selector__opcion',
      'aria-pressed': String(indice === seleccion),
      disabled: opcion.matches(':disabled'),
      texto: opcion.label
    }));
    const cancelar = el('button', { type: 'submit', value: '', class: 'vt-btn vt-btn--quiet', texto: 'Cancelar' });
    const dialogo = el('dialog', { class: 'vt-dialogo', 'aria-label': titulo },
      el('h2', { texto: titulo }),
      el('form', { method: 'dialog' },
        el('div', { class: 'vt-selector__opciones' }, opciones),
        el('div', { class: 'vt-dialogo__botones' }, cancelar)));
    dialogo.addEventListener('close', () => {
      const resultado = dialogo.returnValue;
      dialogo.remove();
      if (resultado !== '' && select.selectedIndex !== Number(resultado)) {
        select.selectedIndex = Number(resultado);
        actualizar();
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      disparador.focus();
    });
    const inicial = opciones[seleccion];
    (inicial && !inicial.disabled ? inicial : opciones.find((opcion) => !opcion.disabled) || cancelar)
      .setAttribute('autofocus', '');
    document.body.append(dialogo);
    dialogo.showModal();
  }

  function montar(select) {
    if (montados.has(select)) return montados.get(select);
    if (!window.HTMLDialogElement?.prototype.showModal || select.multiple || select.size > 1 || select.required) return;
    const etiqueta = [...select.labels].find((label) => label.htmlFor === select.id);
    if (!select.id || !etiqueta) return;
    const titulo = etiqueta.textContent.trim();
    const disparador = el('button', {
      id: select.id + '-selector', class: 'vt-select vt-selector', type: 'button', 'aria-haspopup': 'dialog',
      onclick: () => elegir(select, titulo, disparador, actualizar)
    });
    function actualizar() {
      const valor = select.selectedOptions[0]?.label || '';
      disparador.textContent = valor;
      disparador.setAttribute('aria-label', [titulo, valor].filter(Boolean).join(', '));
      disparador.disabled = select.matches(':disabled') || !select.options.length;
    }
    actualizar();
    select.after(disparador);
    select.hidden = true;
    etiqueta.htmlFor = disparador.id;
    select.addEventListener('change', actualizar);
    select.form?.addEventListener('reset', () => setTimeout(actualizar, 0));
    const selector = { actualizar };
    montados.set(select, selector);
    return selector;
  }

  window.vtSelector = { montar };
})();
