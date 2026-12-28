(function () {
  // `panel` es el que cambian todas las pestanas o, si cada una ensena el
  // suyo, un objeto { filtro: panel }. Esconder el que no toca es de la
  // pantalla, en `alElegir`.
  function montar(caja, panel, inicial, alElegir) {
    const botones = [...caja.querySelectorAll('button[data-filtro]')];
    const panelDe = (boton) => (panel instanceof Element ? panel : panel[boton.dataset.filtro]);
    const rotulos = botones.map((boton) => boton.textContent.trim());

    function seleccionar(indice) {
      botones.forEach((boton, i) => {
        boton.setAttribute('aria-selected', String(i === indice));
        boton.tabIndex = i === indice ? 0 : -1;
      });
      panelDe(botones[indice]).setAttribute('aria-labelledby', botones[indice].id);
    }

    function elegir(indice) {
      seleccionar(indice);
      alElegir(botones[indice].dataset.filtro);
    }

    botones.forEach((boton, i) => {
      boton.id = caja.id + '-' + boton.dataset.filtro;
      boton.setAttribute('aria-controls', panelDe(boton).id);
      boton.addEventListener('click', () => elegir(i));
      boton.addEventListener('keydown', (evento) => {
        const destinos = {
          ArrowLeft: (i + botones.length - 1) % botones.length,
          ArrowRight: (i + 1) % botones.length, Home: 0, End: botones.length - 1
        };
        if (!Object.hasOwn(destinos, evento.key)) return;
        const destino = destinos[evento.key];
        evento.preventDefault();
        botones[destino].focus();
        elegir(destino);
      });
    });

    // Enciende una desde la pantalla, sin llamar a `alElegir`.
    const marcar = (filtro) => seleccionar(Math.max(0, botones.findIndex((boton) => boton.dataset.filtro === filtro)));

    marcar(inicial);
    return {
      marcar,
      contar(cuentas) {
        botones.forEach((boton, i) => { boton.textContent = `${rotulos[i]} (${cuentas.get(boton.dataset.filtro)})`; });
      }
    };
  }

  window.vtSegmentos = { montar };
})();
