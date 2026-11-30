// Las preguntas y avisos de la app, en vez de alert(), confirm() y prompt().
//
// Los del navegador salen con su tipografia y su marco, no con los de la app;
// en la app instalada parecen un cuadro de otro programa, y no dejan poner un
// titulo aparte del texto. Esto es un <dialog> nativo, que trae el fondo, el
// foco y el Esc hechos, pintado con .vt-dialogo (theme.css), el mismo cuadro
// que la pregunta de los avisos push. Nacio del aviso de borrar un torneo de
// la portada y salio aqui el 2026-11-30 (ai_context/catalogo_de_componentes.md).
//
// Las cuatro devuelven una promesa:
//   await vtDialogo.confirmar({ titulo, texto, aceptar, peligro })  -> true / false
//   await vtDialogo.avisar(texto, { titulo })                       -> nada
//   await vtDialogo.pedir({ titulo, texto, tipo, valor, min, max }) -> el valor / null
//   await vtDialogo.elegir({ titulo, texto, opciones })             -> el valor / null
//
// Esc o «Cancelar» es que no. Con `peligro`, el boton de aceptar va en rojo y
// el foco arranca en «Cancelar»: un Enter de mas no borra nada.
(function () {
  function crear(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function boton(clase, texto) {
    const b = crear('button', clase, texto);
    b.type = 'button';
    return b;
  }

  // Monta el cuadro y lo abre. `contenido` son los nodos entre el titulo y los
  // botones; `botones` es [[boton, valor]]; `alCancelar` es lo que devuelve Esc.
  function abrir({ titulo, texto, contenido = [], botones, alCancelar, foco, columna = false }) {
    return new Promise((resolver) => {
      const dialogo = crear('dialog', 'vt-dialogo');
      if (titulo) dialogo.appendChild(crear('h2', null, titulo));
      if (texto) dialogo.appendChild(crear('p', null, texto));
      contenido.forEach((n) => dialogo.appendChild(n));
      const fila = crear('div', columna ? 'vt-dialogo__botones vt-dialogo__botones--columna' : 'vt-dialogo__botones');
      const cerrar = (valor) => {
        if (!dialogo.open) return;
        dialogo.close();
        dialogo.remove();
        resolver(typeof valor === 'function' ? valor() : valor);
      };
      for (const [b, valor] of botones) {
        b.addEventListener('click', () => cerrar(valor));
        fila.appendChild(b);
      }
      dialogo.appendChild(fila);
      dialogo.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(alCancelar); });
      document.body.appendChild(dialogo);
      dialogo.showModal();
      (foco || botones[botones.length - 1][0]).focus();
    });
  }

  function confirmar({ titulo, texto, aceptar = 'Aceptar', cancelar = 'Cancelar', peligro = false }) {
    const no = boton('vt-btn vt-btn--quiet', cancelar);
    const si = boton(peligro ? 'vt-btn vt-btn--danger' : 'vt-btn', aceptar);
    return abrir({ titulo, texto, botones: [[no, false], [si, true]], alCancelar: false, foco: peligro ? no : si });
  }

  function avisar(texto, { titulo } = {}) {
    const vale = boton('vt-btn', 'Entendido');
    return abrir({ titulo, texto, botones: [[vale, undefined]], alCancelar: undefined });
  }

  function pedir({ titulo, texto, tipo = 'text', valor = '', min, max, aceptar = 'Aceptar' }) {
    const campo = crear('input', 'vt-input');
    campo.type = tipo;
    campo.value = valor;
    if (min) campo.min = min;
    if (max) campo.max = max;
    const no = boton('vt-btn vt-btn--quiet', 'Cancelar');
    const si = boton('vt-btn', aceptar);
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') si.click(); });
    return abrir({ titulo, texto, contenido: [campo], botones: [[no, null], [si, () => campo.value]], alCancelar: null, foco: campo });
  }

  // Varias salidas para una misma cosa (la foto de perfil: cambiarla o
  // quitarla). `opciones` es [{ texto, valor, peligro }], en el orden en que
  // salen, en columna y a lo ancho; la primera es la principal y se lleva el
  // foco. «Cancelar» va la ultima, abajo, y como Esc devuelve null.
  function elegir({ titulo, texto, opciones }) {
    const botones = opciones.map((o, i) => [
      boton(o.peligro ? 'vt-btn vt-btn--danger' : (i === 0 ? 'vt-btn' : 'vt-btn vt-btn--ghost'), o.texto),
      o.valor
    ]);
    const no = boton('vt-btn vt-btn--quiet', 'Cancelar');
    return abrir({ titulo, texto, botones: [...botones, [no, null]], alCancelar: null, foco: botones[0][0], columna: true });
  }

  window.vtDialogo = { confirmar, avisar, pedir, elegir };
})();
