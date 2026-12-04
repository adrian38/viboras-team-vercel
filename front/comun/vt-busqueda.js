// Buscador de una lista ya visible. El filtro sigue escuchando input.
(function () {
  if (window.vtBusqueda) return;
  const { el } = window.vtDom;
  const montados = new WeakSet();
  function icono(nombre) {
    return el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true', texto: nombre });
  }
  function normalizar(texto) {
    return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
  }
  function montar(campo) {
    if (montados.has(campo)) return;
    montados.add(campo);
    const limpiar = el('button', {
      class: 'vt-btn vt-btn--quiet vt-btn--icon vt-busqueda__limpiar', type: 'button', 'aria-label': 'Limpiar búsqueda',
      onclick: () => {
        campo.value = '';
        campo.dispatchEvent(new Event('input', { bubbles: true }));
        campo.focus();
      }
    }, icono('close'));
    const caja = el('div', { class: 'vt-busqueda' }, icono('search'), limpiar);
    campo.before(caja);
    caja.insertBefore(campo, limpiar);
    const actualizar = () => { limpiar.hidden = !campo.value; };
    campo.addEventListener('input', actualizar);
    actualizar();
  }
  document.querySelectorAll('input[type=search][data-vt-busqueda]').forEach(montar);
  window.vtBusqueda = { montar, normalizar };
})();
