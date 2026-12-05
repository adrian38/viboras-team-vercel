// El visor de fotos a pantalla completa, con pellizco para agrandar.
//
// Nacio en /tablon (las fotos de los avisos) y salio aqui el 2026-11-30 para
// que lo use tambien la pestana de graficas de /statistics. La hoja de estilos
// es `.vt-visor` en front/comun/theme.css.
// Detalle: ai_context/tablon_de_avisos.md
//
// Uso: vtVisor.abrir(img) con un <img> que ya tenga su src, o
// vtVisor.abrir(nodo) con un trozo de pagina (el cartel de
// /apocalipsis-cartel): se abre una copia, entera en la pantalla, y el
// pellizco la agranda igual que a una foto. Desde el 2026-12-04.
// Para una foto, { controles: true, acciones } añade un cierre visible y
// botones opcionales. La acción se ejecuta en el clic que cierra el visor.
(function () {
  // Lo que dura el fundido del visor en theme.css (.18s). Si cambia alli,
  // cambia aqui: retirar el <dialog> antes corta la salida.
  const FUNDIDO_VISOR = 180;
  // Cuanto deja agrandar el pellizco, y cuanto puede moverse un dedo sin dejar
  // de ser un toque de cerrar.
  const ZOOM_MAXIMO = 4;
  const TOQUE_QUIETO = 10;

  // Escala alrededor del punto medio de los dos dedos: el trozo de foto que
  // hay debajo de ellos se queda donde esta y el resto crece a su alrededor.
  // Es lo que hace que agrandar una esquina del cartel no la mande fuera de
  // pantalla.
  function pellizcarFoto(gesto, visor, ahora) {
    const r = visor.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const nueva = Math.min(ZOOM_MAXIMO, Math.max(1, gesto.escala * ahora.d / gesto.previo.d));
    const k = nueva / gesto.escala;
    gesto.x = (ahora.mx - cx) - k * ((gesto.previo.mx - cx) - gesto.x);
    gesto.y = (ahora.my - cy) - k * ((gesto.previo.my - cy) - gesto.y);
    gesto.escala = nueva;
    gesto.previo = ahora;
  }

  function pintarZoom(pieza, gesto, botonZoom) {
    let ancho = pieza.clientWidth;
    let alto = pieza.clientHeight;
    if (pieza.naturalWidth) {
      const ajuste = Math.min(ancho / pieza.naturalWidth, alto / pieza.naturalHeight);
      ancho = pieza.naturalWidth * ajuste;
      alto = pieza.naturalHeight * ajuste;
    }
    const mx = ancho * (gesto.escala - 1) / 2;
    const my = alto * (gesto.escala - 1) / 2;
    gesto.x = Math.min(mx, Math.max(-mx, gesto.x));
    gesto.y = Math.min(my, Math.max(-my, gesto.y));
    pieza.style.transform = `translate(${gesto.x}px, ${gesto.y}px) scale(${gesto.escala})`;
    if (botonZoom) {
      const ampliado = gesto.escala > 1;
      botonZoom.setAttribute('aria-pressed', String(ampliado));
      botonZoom.firstElementChild.textContent = ampliado ? 'zoom_out' : 'zoom_in';
    }
  }

  // Dos dedos agrandan y uno arrastra la foto ampliada. Fuera del editor,
  // un toque quieto cierra. El gesto va a mano con pointer events porque el
  // navegador no hace zoom en el <dialog>; la zona lleva `touch-action:none`.
  function activarPellizco(visor, pieza, cerrar, botonZoom) {
    const dedos = new Map();
    const gesto = { escala: 1, x: 0, y: 0, previo: null };
    let origen = null;
    let arrastrado = false;
    let pellizcado = false;

    const pintar = () => pintarZoom(pieza, gesto, botonZoom);
    const reiniciar = (escala = 1) => {
      dedos.clear();
      Object.assign(gesto, { escala, x: 0, y: 0, previo: null });
      pintar();
    };

    const medir = () => {
      const [a, b] = [...dedos.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };

    visor.addEventListener('pointerdown', (ev) => {
      dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (dedos.size === 1) {
        origen = { x: ev.clientX, y: ev.clientY };
        arrastrado = false;
        pellizcado = false;
      }
      if (dedos.size === 2) {
        pellizcado = true;
        gesto.previo = medir();
      }
    });

    visor.addEventListener('pointermove', (ev) => {
      const antes = dedos.get(ev.pointerId);
      if (!antes) return;
      dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (origen && Math.hypot(ev.clientX - origen.x, ev.clientY - origen.y) > TOQUE_QUIETO) arrastrado = true;
      if (dedos.size >= 2) pellizcarFoto(gesto, visor, medir());
      else if (gesto.escala > 1) {
        gesto.x += ev.clientX - antes.x;
        gesto.y += ev.clientY - antes.y;
      } else return;
      pintar();
    });

    const soltar = (ev) => {
      if (!dedos.delete(ev.pointerId)) return;
      if (dedos.size) return;
      if (ev.type === 'pointerup' && !arrastrado && !pellizcado) cerrar?.();
    };
    visor.addEventListener('pointerup', soltar);
    visor.addEventListener('pointercancel', soltar);

    botonZoom?.addEventListener('click', () => reiniciar(gesto.escala > 1 ? 1 : 2));
    return reiniciar;
  }

  // Un <dialog> modal, que al estar en la top layer no necesita z-index, y un
  // toque o Escape lo cierran. Se crea y se destruye en cada apertura: no hay
  // estado que mantener.
  function fotoGrande(img) {
    const grande = document.createElement('img');
    grande.className = 'vt-visor__foto';
    grande.src = img.src;
    grande.alt = img.alt;
    grande.draggable = false;
    return grande;
  }

  // La copia va centrada en un lienzo que ocupa la pantalla. Lo que el gesto
  // mueve es la copia, no el lienzo: el punto medio de los dedos se mide
  // contra el centro del visor, que es el de la copia.
  function copiaDe(nodo) {
    const copia = nodo.cloneNode(true);
    copia.classList.add('vt-visor__copia');
    copia.removeAttribute('id');
    return copia;
  }

  // Ancha como la pantalla, salvo que asi no quepa de alto (en horizontal o
  // en el ordenador): entonces se estrecha hasta caber entera. Mas de una
  // vuelta porque no encoge en proporcion exacta (los bordes no escalan, el
  // texto parte de otra manera): a 812x375 la primera dejaba 11 px de mas.
  function encajar(copia, lienzo) {
    copia.style.removeProperty('width');
    const alto = Math.max(1, lienzo.clientHeight - 1); // offsetHeight redondea las fracciones.
    for (let vuelta = 0; vuelta < 4 && copia.offsetHeight > alto; vuelta++) {
      copia.style.width = Math.floor(copia.offsetWidth * alto / copia.offsetHeight) + 'px';
    }
  }

  function glifo(nombre) {
    const icono = document.createElement('span');
    icono.className = 'ms notranslate';
    icono.translate = false;
    icono.setAttribute('aria-hidden', 'true');
    icono.textContent = nombre;
    return icono;
  }

  function botonDeVisor(nombre, etiqueta) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'vt-btn vt-btn--ghost vt-btn--icon';
    boton.setAttribute('aria-label', etiqueta);
    boton.append(glifo(nombre));
    return boton;
  }

  function botonDeAccion({ texto, icono, peligro, ejecutar }, cerrar) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'vt-btn vt-btn--quiet vt-visor__accion' + (peligro ? ' vt-btn--danger' : '');
    if (icono) boton.append(glifo(icono));
    boton.append(texto);
    boton.addEventListener('click', () => { cerrar(); ejecutar(); });
    return boton;
  }

  function conControles(visor, foto, acciones, cerrar, botonZoom) {
    visor.classList.add('vt-visor--controles');
    const cabecera = document.createElement('div');
    cabecera.className = 'vt-visor__cabecera';
    const salir = botonDeVisor('close', 'Cerrar visor');
    salir.autofocus = true;
    salir.addEventListener('click', cerrar);
    if (botonZoom) cabecera.append(botonZoom);
    cabecera.append(salir);
    const zona = document.createElement('div');
    zona.className = 'vt-visor__media';
    zona.append(foto);
    visor.append(cabecera, zona);
    if (acciones.length) {
      const pie = document.createElement('div');
      pie.className = 'vt-visor__acciones';
      pie.append(...acciones.map((accion) => botonDeAccion(accion, cerrar)));
      visor.append(pie);
    }
    return zona;
  }

  function abrir(origen, titulo, { controles = false, acciones = [] } = {}) {
    if (!origen) return;
    const esFoto = origen.tagName === 'IMG';
    if (esFoto && !origen.src) return;
    const visor = document.createElement('dialog');
    visor.className = 'vt-visor';
    visor.setAttribute('aria-label', titulo || 'Visor a pantalla completa');
    const grande = esFoto ? fotoGrande(origen) : copiaDe(origen);
    const botonZoom = esFoto && controles && acciones.length ? botonDeVisor('zoom_in', 'Zoom de foto') : null;
    botonZoom?.setAttribute('aria-pressed', 'false');
    let lienzo = null;
    if (!esFoto) {
      lienzo = document.createElement('div');
      lienzo.className = 'vt-visor__lienzo';
      lienzo.appendChild(grande);
      visor.appendChild(lienzo);
    }
    // Retirarlo hay que retirarlo —un <dialog> cerrado que se queda en el DOM
    // se acumula—, pero no en el mismo toque: quitarlo corta el fundido de
    // salida. Por reloj y no por el evento `close`, que en el navegador de
    // pruebas no llego nunca.
    let ajuste;
    const cerrar = () => {
      if (!visor.open) return;
      ajuste?.disconnect();
      visor.close();
      visor.inert = true;
      setTimeout(() => visor.remove(), FUNDIDO_VISOR);
    };
    let zona = visor;
    if (esFoto) {
      if (controles) zona = conControles(visor, grande, acciones, cerrar, botonZoom);
      else visor.append(grande);
    }
    const reiniciarZoom = activarPellizco(zona, grande, botonZoom ? null : cerrar, botonZoom);
    visor.addEventListener('cancel', cerrar);
    document.body.appendChild(visor);
    visor.showModal();
    if (lienzo) {
      // Al girar la pantalla se vuelve a mostrar el cartel entero, centrado.
      ajuste = new ResizeObserver(() => {
        encajar(grande, lienzo);
        reiniciarZoom();
      });
      ajuste.observe(lienzo);
    }
  }

  // Deja un <img> listo para abrirse en el visor con el dedo, el raton o el
  // teclado.
  function enlazar(img, titulo) {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.title = titulo || 'Ver a pantalla completa';
    img.addEventListener('click', () => abrir(img));
    img.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      abrir(img);
    });
  }

  window.vtVisor = { abrir, enlazar };
})();
