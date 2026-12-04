// Mantiene el valor y la validación en el control original del formulario.
import './vt-dom.js';

const { el } = window.vtDom;
const campos = new WeakMap();
let siguienteId = 0;

function nombre(campo, etiqueta, alternativo) {
  const copia = etiqueta?.cloneNode(true);
  copia?.querySelectorAll('input, select, button').forEach((nodo) => nodo.remove());
  return campo.getAttribute('aria-label') || copia?.textContent.trim() || alternativo;
}

export function actualizar(campo) {
  campos.get(campo)?.actualizar();
}

export function cambiar(campo, valor, propiedad = 'value') {
  const anterior = campo[propiedad];
  campo[propiedad] = valor;
  if (campo[propiedad] === anterior) return;
  actualizar(campo);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  campo.dispatchEvent(new Event('change', { bubbles: true }));
}

export function montar(campo, { clase, alternativo, texto, abrir, observar, icono }) {
  if (campos.has(campo)) return campos.get(campo);
  if (!window.HTMLDialogElement?.prototype.showModal || campo.hidden) return;
  const etiqueta = campo.labels[0];
  const titulo = nombre(campo, etiqueta, alternativo);
  const id = 'vt-campo-' + ++siguienteId;
  const contenido = el('span');
  const boton = el('button', {
    id, class: campo.className + ' ' + clase, type: 'button', 'aria-haspopup': 'dialog',
    onclick: () => abrir(campo, titulo, boton)
  }, contenido, icono);
  const error = el('span', { id: id + '-error', class: 'vt-nota-aviso vt-nota-aviso--error', role: 'alert', hidden: true });
  function refrescar() {
    const valor = texto(campo);
    contenido.textContent = valor;
    boton.setAttribute('aria-label', [titulo, valor].filter(Boolean).join(', '));
    boton.disabled = campo.disabled || campo.readOnly || (campo.options && !campo.options.length);
    if (campo.validity.valid) {
      error.hidden = true;
      boton.removeAttribute('aria-invalid');
      boton.removeAttribute('aria-describedby');
    }
  }
  campos.set(campo, { actualizar: refrescar });
  campo.after(boton, error);
  campo.hidden = true;
  if (etiqueta) etiqueta.htmlFor = id;
  campo.addEventListener('change', refrescar);
  campo.addEventListener('input', refrescar);
  campo.addEventListener('invalid', (evento) => {
    evento.preventDefault();
    error.textContent = campo.validationMessage;
    error.hidden = false;
    boton.setAttribute('aria-invalid', 'true');
    boton.setAttribute('aria-describedby', error.id);
    const primero = [...(campo.form?.elements || [campo])].find((nodo) => nodo.willValidate && !nodo.validity.valid);
    if (primero === campo) boton.focus();
  });
  // El reset restaura los valores después de emitir el evento.
  campo.form?.addEventListener('reset', () => setTimeout(refrescar, 0));
  new MutationObserver(refrescar).observe(campo, observar);
  refrescar();
  return campos.get(campo);
}
