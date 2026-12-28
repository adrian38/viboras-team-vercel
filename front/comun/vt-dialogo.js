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
//     con `error`, el rechazo de lo que se acaba de enviar, encima del campo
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

  function boton(clase, texto, alPulsar) {
    const b = crear('button', clase, texto);
    b.type = 'button';
    if (alPulsar) b.addEventListener('click', alPulsar);
    return b;
  }

  // Las acciones que actualizan el diálogo, como la prueba de avisos, pueden
  // cambiar el mensaje y los botones sin perder el mismo cuadro ni su foco.
  function montar({ titulo, texto, contenido = [], botones, foco, columna = false, alCerrar, estadoVivo = false }) {
    const dialogo = crear('dialog', 'vt-dialogo');
    if (titulo) {
      dialogo.setAttribute('aria-label', titulo);
      dialogo.appendChild(crear('h2', null, titulo));
    }
    const mensaje = crear('p', null, texto);
    if (estadoVivo) mensaje.setAttribute('role', 'status');
    if (texto || estadoVivo) dialogo.appendChild(mensaje);
    dialogo.append(...contenido);
    const fila = crear('div', columna ? 'vt-dialogo__botones vt-dialogo__botones--columna' : 'vt-dialogo__botones');
    fila.append(...botones);
    dialogo.appendChild(fila);
    function finalizar() {
      if (!dialogo.isConnected) return;
      dialogo.remove();
      alCerrar?.();
    }
    // Resuelve en el mismo gesto. Compartir necesita conservar la activación
    // del toque que acaba de confirmar el diálogo.
    function cerrar() {
      if (!dialogo.open) return;
      dialogo.close();
      finalizar();
    }
    dialogo.addEventListener('cancel', (evento) => {
      evento.preventDefault();
      cerrar();
    });
    dialogo.addEventListener('close', finalizar, { once: true });
    document.body.appendChild(dialogo);
    dialogo.showModal();
    (foco || botones[botones.length - 1])?.focus();
    return { mensaje, fila, cerrar };
  }

  function abrir({ titulo, texto, contenido = [], botones, alCancelar, foco, columna = false }) {
    return new Promise((resolver) => {
      let resultado = alCancelar;
      for (const [b, valor] of botones) {
        b.addEventListener('click', () => {
          resultado = typeof valor === 'function' ? valor() : valor;
          cuadro.cerrar();
        });
      }
      const cuadro = montar({
        titulo, texto, contenido, botones: botones.map(([b]) => b), foco, columna,
        alCerrar: () => resolver(resultado)
      });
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

  function pedir({ titulo, texto, tipo = 'text', valor = '', min, max, aceptar = 'Aceptar',
    multilinea = false, longitudMaxima, etiqueta, placeholder, error }) {
    const campo = multilinea ? crear('textarea', 'vt-textarea') : crear('input', 'vt-input');
    if (!multilinea) campo.type = tipo;
    campo.value = valor;
    if (min != null) campo.min = min;
    if (max != null) campo.max = max;
    if (longitudMaxima != null) campo.maxLength = longitudMaxima;
    if (placeholder) campo.placeholder = placeholder;
    if (etiqueta || titulo) campo.setAttribute('aria-label', etiqueta || titulo);
    const contenido = [campo];
    if (error) {
      const nota = crear('div', 'vt-nota-aviso vt-nota-aviso--error', error);
      nota.setAttribute('role', 'alert');
      contenido.unshift(nota);
    }
    const no = boton('vt-btn vt-btn--quiet', 'Cancelar');
    const si = boton('vt-btn', aceptar);
    if (!multilinea) campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') si.click(); });
    return abrir({ titulo, texto, contenido, botones: [[no, null], [si, () => campo.value]], alCancelar: null, foco: campo });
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

  window.vtDialogo = { confirmar, avisar, pedir, elegir, montar, boton };
})();
