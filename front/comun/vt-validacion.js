// La nota queda junto al campo o al grupo de opciones y se anuncia al enfocar.
let siguienteId = 0;

export function errorDeCampo(control, ancla = control) {
  const nota = document.createElement('span');
  nota.id = 'vt-error-campo-' + ++siguienteId;
  nota.className = 'vt-nota-aviso vt-nota-aviso--error';
  nota.setAttribute('role', 'alert');
  nota.hidden = true;
  ancla.after(nota);
  const descripcion = control.getAttribute('aria-describedby');
  return {
    mostrar(mensaje) {
      nota.textContent = mensaje;
      nota.hidden = false;
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', [descripcion, nota.id].filter(Boolean).join(' '));
    },
    limpiar() {
      nota.hidden = true;
      control.removeAttribute('aria-invalid');
      if (descripcion) control.setAttribute('aria-describedby', descripcion);
      else control.removeAttribute('aria-describedby');
    },
    quitar() {
      this.limpiar();
      nota.remove();
    }
  };
}

export function mensajeDeCampo(control) {
  const { valueMissing, typeMismatch, tooShort } = control.validity;
  if (valueMissing && control.type === 'checkbox') return 'Marca esta casilla para continuar.';
  if (valueMissing && control.type === 'file') return 'Selecciona un archivo.';
  if (valueMissing && control.type === 'radio') return 'Elige una opción.';
  if (valueMissing) return 'Completa este campo.';
  if (typeMismatch && control.type === 'email') return 'Escribe una dirección de correo válida.';
  if (tooShort) return `Escribe al menos ${control.minLength} caracteres.`;
  return control.validationMessage;
}

// Los selectores y calendarios trasladan su error al botón visible desde vt-campo.
//
// Un grupo de radios obligatorio es un solo campo: el navegador avisa de cada
// radio del grupo, pero sale una sola nota, detrás de sus `.vt-casillas`, y
// cuelga del primero del grupo.
export function vigilarCampos(form) {
  const notas = new Map();
  const esRadio = (control) => control.type === 'radio' && control.name;
  const claveDe = (control) => (esRadio(control) && form.elements[control.name]?.[0]) || control;
  const anclaDe = (control) => (esRadio(control)
    ? control.closest('[data-vt-error-ancla], .vt-casillas')
    : control.closest('.vt-casilla, [data-vt-error-ancla]')) || control;
  form.addEventListener('invalid', (evento) => {
    const control = evento.target;
    if (control.hidden) return;
    evento.preventDefault();
    const clave = claveDe(control);
    if (!notas.has(clave)) notas.set(clave, errorDeCampo(clave, anclaDe(control)));
    notas.get(clave).mostrar(mensajeDeCampo(control));
    const primero = [...form.elements].find((campo) => campo.willValidate && !campo.validity.valid);
    if (primero === control) control.focus();
  }, true);
  const alCambiar = ({ target }) => {
    const clave = claveDe(target);
    const nota = notas.get(clave);
    if (!nota) return;
    if (!target.validity.valid) return nota.mostrar(mensajeDeCampo(target));
    nota.quitar();
    notas.delete(clave);
  };
  form.addEventListener('input', alCambiar);
  form.addEventListener('change', alCambiar);
  form.addEventListener('reset', () => {
    notas.forEach((nota) => nota.quitar());
    notas.clear();
  });
}
