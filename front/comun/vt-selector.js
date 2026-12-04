// Desplegable de selección única, con el <select> original como valor.
import { cambiar, montar as montarCampo } from './vt-campo.js';

const { el } = window.vtDom;

function moverFoco(evento, opciones) {
  const teclas = ['ArrowUp', 'ArrowDown', 'Home', 'End'];
  if (!teclas.includes(evento.key)) return;
  const habilitadas = opciones.filter((opcion) => !opcion.disabled);
  const indice = habilitadas.indexOf(evento.target);
  if (indice < 0) return;
  const ultimo = habilitadas.length - 1;
  const destinos = { ArrowUp: Math.max(0, indice - 1), ArrowDown: Math.min(ultimo, indice + 1), Home: 0, End: ultimo };
  evento.preventDefault();
  habilitadas[destinos[evento.key]].focus();
}

export function elegirOpcion(titulo, lista, seleccion, alCerrar) {
  const opciones = lista.map((opcion, indice) => el('button', {
    type: 'submit', value: String(indice),
    class: 'vt-btn vt-btn--ghost vt-selector__opcion',
    'aria-pressed': String(indice === seleccion),
    disabled: opcion.deshabilitada,
    texto: opcion.texto
  }));
  const cancelar = el('button', { type: 'submit', value: '', class: 'vt-btn vt-btn--quiet', texto: 'Cancelar' });
  const filas = el('div', { class: 'vt-selector__opciones' }, opciones);
  filas.addEventListener('keydown', (evento) => moverFoco(evento, opciones));
  const dialogo = el('dialog', { class: 'vt-dialogo', 'aria-label': titulo },
    el('h2', { texto: titulo }),
    el('form', { method: 'dialog' },
      filas,
      el('div', { class: 'vt-dialogo__botones' }, cancelar)));
  dialogo.addEventListener('close', () => {
    const resultado = dialogo.returnValue;
    dialogo.remove();
    alCerrar(resultado === '' ? -1 : Number(resultado));
  });
  const inicial = opciones[seleccion];
  const foco = inicial && !inicial.disabled ? inicial : opciones.find((opcion) => !opcion.disabled) || cancelar;
  foco.setAttribute('autofocus', '');
  document.body.append(dialogo);
  dialogo.showModal();
}

function elegir(select, titulo, disparador) {
  const originales = Array.from(select.options);
  const lista = originales.map((opcion) => ({ texto: opcion.label, deshabilitada: opcion.matches(':disabled') }));
  elegirOpcion(titulo, lista, select.selectedIndex, (resultado) => {
    const opcion = originales[resultado];
    const indice = Array.from(select.options).indexOf(opcion);
    if (indice >= 0 && !opcion.matches(':disabled') && !select.matches(':disabled')) {
      cambiar(select, indice, 'selectedIndex');
    }
    disparador.focus();
  });
}

export function montar(select) {
  if (select.multiple || select.size > 1 || select.vtCombo || select.hasAttribute('data-vt-busqueda')) return;
  return montarCampo(select, {
    clase: 'vt-selector',
    alternativo: 'Elegir opción',
    texto: (campo) => campo.selectedOptions[0]?.label || '',
    abrir: elegir,
    observar: { attributes: true, childList: true, characterData: true, subtree: true }
  });
}

window.vtSelector = { montar };
