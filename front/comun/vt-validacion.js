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
  if (valueMissing) return 'Completa este campo.';
  if (typeMismatch && control.type === 'email') return 'Escribe una dirección de correo válida.';
  if (tooShort) return `Escribe al menos ${control.minLength} caracteres.`;
  return control.validationMessage;
}

// Los selectores y calendarios trasladan su error al botón visible desde vt-campo.
export function vigilarCampos(form) {
  const notas = new Map();
  form.addEventListener('invalid', (evento) => {
    const control = evento.target;
    if (control.hidden) return;
    evento.preventDefault();
    if (!notas.has(control)) {
      const ancla = control.closest('.vt-casilla, [data-vt-error-ancla]') || control;
      notas.set(control, errorDeCampo(control, ancla));
    }
    notas.get(control).mostrar(mensajeDeCampo(control));
    const primero = [...form.elements].find((campo) => campo.willValidate && !campo.validity.valid);
    if (primero === control) control.focus();
  }, true);
  const alCambiar = ({ target }) => {
    const nota = notas.get(target);
    if (!nota) return;
    if (!target.validity.valid) return nota.mostrar(mensajeDeCampo(target));
    nota.quitar();
    notas.delete(target);
  };
  form.addEventListener('input', alCambiar);
  form.addEventListener('change', alCambiar);
  form.addEventListener('reset', () => {
    notas.forEach((nota) => nota.quitar());
    notas.clear();
  });
}
