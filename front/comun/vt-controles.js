// Monta también los controles que las pantallas pintan al recibir datos.
import { actualizar } from './vt-campo.js';
import { montar as selector } from './vt-selector.js';
import { elegirMes, montar as fecha } from './vt-fecha.js';
import { vigilarCampos } from './vt-validacion.js';

const campos = 'select.vt-select, input.vt-fecha-campo[type=date]';

function montar(nodo) {
  if (nodo.matches(campos)) (nodo.tagName === 'SELECT' ? selector : fecha)(nodo);
}

document.querySelectorAll(campos).forEach(montar);
document.querySelectorAll('form[data-vt-validar]').forEach(vigilarCampos);
new MutationObserver((registros) => {
  for (const registro of registros) {
    for (const nodo of registro.addedNodes) {
      if (nodo.nodeType !== Node.ELEMENT_NODE || !nodo.isConnected) continue;
      montar(nodo);
      nodo.querySelectorAll(campos).forEach(montar);
    }
  }
}).observe(document.body, { childList: true, subtree: true });

window.vtControles = { actualizar, elegirMes };
