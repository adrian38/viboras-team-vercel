// El «Atras» de la cabecera de pantalla (.vt-volver en theme.css).
//
// A donde vuelve, por orden:
// 1. El ?volver= de quien enlazo, si es una ruta de este sitio: empieza por
//    / y no por // (un //otro.com seria un redirect abierto).
// 2. Si no, el data-volver del boton, que es la pantalla madre.
// 3. Si no, la portada.
//
// Y si ese destino es una de las cinco pestanas de la barra de abajo, el boton
// no sale: la barra ya lleva ahi (Adrian, 2026-11-30). Solo cuenta la ruta
// exacta: /cuenta?alta no es la pestana Perfil, es otra pantalla.
//
// Sustituye a las cuatro lineas que cada pagina repetia con su nombre
// (goBack, volverAtras, volver...). Detalle:
// ai_context/boton_atras_y_parametro_volver.md
//
// Una pagina que calcule su destino en el momento llama a
// vtVolver.poner(boton, ruta); el resto no tiene que hacer nada.
(function () {
  const PESTANAS = ['/', '/index.html', '/tablon', '/partidos', '/comunidad', '/cuenta'];

  const valida = (ruta) => typeof ruta === 'string' && ruta.startsWith('/') && !ruta.startsWith('//');

  function destino(boton) {
    const pedido = new URLSearchParams(location.search).get('volver');
    if (valida(pedido)) return pedido;
    return valida(boton.dataset.volver) ? boton.dataset.volver : '/';
  }

  function poner(boton, porDefecto) {
    if (porDefecto) boton.dataset.volver = porDefecto;
    const ruta = destino(boton);
    boton.hidden = PESTANAS.includes(ruta);
    boton.onclick = () => { window.location.href = ruta; };
    return ruta;
  }

  document.querySelectorAll('.vt-volver').forEach((boton) => poner(boton));
  window.vtVolver = { poner, esPestana: (ruta) => PESTANAS.includes(ruta) };
})();
