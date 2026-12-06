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
