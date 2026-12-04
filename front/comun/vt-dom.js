// Crear nodos desde el JavaScript sin innerHTML. Las dos formas que ya usaban
// las pantallas, cada una con su copia hasta el 2026-12-04:
//
//   vtDom.nodo(tag, clase, texto)  -> buzon, comunidad, tablon, valorar,
//                                     graficas de /statistics
//   vtDom.el(tag, props, ...hijos) -> pozo, pozo-nuevo, apocalipsis,
//                                     apocalipsis-nuevo
//
// En `props`: `class`, `texto` (textContent), `onclick` y `onchange` se
// enganchan como tales; lo demas es atributo, y null, undefined o false lo
// omiten. Los hijos pueden venir en listas; null, undefined y false se
// saltan y un texto se mete como nodo de texto.
(function publicarDom(global) {
  function nodo(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function el(tag, props, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') n.className = v;
      else if (k === 'texto') n.textContent = v;
      else if (k === 'onclick') n.addEventListener('click', v);
      else if (k === 'onchange') n.addEventListener('change', v);
      else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v);
    }
    for (const hijo of hijos.flat()) {
      if (hijo === null || hijo === undefined || hijo === false) continue;
      n.append(typeof hijo === 'string' ? document.createTextNode(hijo) : hijo);
    }
    return n;
  }

  global.vtDom = Object.freeze({ nodo, el });
})(window);
