// Calendario de la app. Las fechas se manejan como días civiles en UTC.
import { cambiar, montar as montarCampo } from './vt-campo.js';
import { elegirOpcion } from './vt-selector.js';

const { el } = window.vtDom;
const DIA = 86400000;
const formatoMes = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatoDia = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'UTC' });
const diaDeMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
const semana = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const iso = (fecha) => fecha.toISOString().split('T')[0];

function mesDesde(fecha, salto = 0) {
  const mes = new Date(fecha);
  mes.setUTCDate(1);
  mes.setUTCMonth(mes.getUTCMonth() + salto);
  return mes;
}

function permitido(campo, valor) {
  const fecha = new Date(valor).getTime();
  const min = new Date(campo.min).getTime();
  const max = new Date(campo.max).getTime();
  const base = Number.isFinite(min) ? min : new Date(campo.defaultValue).getTime() || 0;
  const paso = Number(campo.step) > 0 ? Number(campo.step) : 1;
  return !(fecha < min || fecha > max) && (campo.step === 'any' || (fecha - base) / DIA % paso === 0);
}

function pintarDias(campo, contenedor, mes, hoy) {
  contenedor.replaceChildren(...semana.map((nombre) => el('abbr', { title: nombre, texto: nombre.slice(0, 2) })));
  const offset = (mes.getUTCDay() + 6) % 7;
  const dias = (mesDesde(mes, 1) - mes) / DIA;
  for (let i = 0; i < offset; i++) contenedor.append(el('span', { 'aria-hidden': 'true' }));
  for (let i = 0; i < dias; i++) {
    const fecha = new Date(mes.getTime() + i * DIA);
    const valor = iso(fecha);
    contenedor.append(el('button', {
      type: 'submit', value: valor, class: 'vt-btn vt-btn--ghost vt-fecha__dia',
      'aria-label': formatoDia.format(fecha), 'aria-pressed': String(campo.value === valor),
      'aria-current': valor === hoy ? 'date' : null,
      disabled: !permitido(campo, valor), texto: String(i + 1)
    }));
  }
}

function elegir(campo, titulo, disparador) {
  const hoy = diaDeMadrid.format(new Date());
  const origen = campo.value || hoy;
  // Si el rango no incluye la fecha inicial, abrir en el límite más próximo.
  const inicial = campo.min && origen < campo.min ? campo.min : campo.max && origen > campo.max ? campo.max : origen;
  let mes = mesDesde(new Date(inicial));
  const cabecera = el('span', { class: 'vt-fecha__mes', 'aria-live': 'polite' });
  const dias = el('div', { class: 'vt-fecha__dias' });
  const anterior = navegar('‹', 'Mes anterior', -1);
  const siguiente = navegar('›', 'Mes siguiente', 1);
  const anteriorAno = navegar('«', 'Año anterior', -12);
  const siguienteAno = navegar('»', 'Año siguiente', 12);
  const pie = el('div', { class: 'vt-dialogo__botones' },
    !campo.required && el('button', { type: 'submit', value: 'borrar', class: 'vt-btn vt-btn--quiet', disabled: !campo.value, texto: 'Borrar fecha' }),
    el('button', { type: 'submit', value: '', class: 'vt-btn vt-btn--quiet', texto: 'Cancelar' }));
  const dialogo = el('dialog', { class: 'vt-dialogo vt-fecha', 'aria-label': titulo },
    el('h2', { texto: titulo }),
    el('form', { method: 'dialog' },
      el('div', { class: 'vt-fecha__navegacion' }, anteriorAno, anterior, cabecera, siguiente, siguienteAno),
      dias, pie));

  function navegar(simbolo, etiqueta, salto) {
    return el('button', { type: 'button', class: 'vt-btn vt-btn--quiet vt-fecha__flecha', 'aria-label': etiqueta, texto: simbolo,
      onclick: () => { mes = mesDesde(mes, salto); pintar(); } });
  }
  function pintar() {
    const minimo = campo.min ? mesDesde(new Date(campo.min)) : new Date('0001-01-01');
    const maximo = campo.max ? mesDesde(new Date(campo.max)) : new Date('9999-12-01');
    cabecera.textContent = formatoMes.format(mes);
    for (const [boton, salto] of [[anteriorAno,-12], [anterior,-1], [siguiente,1], [siguienteAno,12]]) {
      const destino = mesDesde(mes, salto);
      boton.disabled = destino < minimo || destino > maximo;
    }
    pintarDias(campo, dias, mes, hoy);
  }
  pintar();
  const foco = dias.querySelector('[aria-pressed="true"]:enabled') || dias.querySelector('[aria-current="date"]:enabled')
    || dias.querySelector('button:enabled') || pie.lastElementChild;
  foco.setAttribute('autofocus', '');
  dialogo.addEventListener('close', () => {
    const valor = dialogo.returnValue;
    dialogo.remove();
    if (valor && !campo.matches(':disabled') && (valor === 'borrar' || permitido(campo, valor))) {
      cambiar(campo, valor === 'borrar' ? '' : valor);
    }
    disparador.focus();
  });
  document.body.append(dialogo);
  dialogo.showModal();
}

export function montar(campo) {
  return montarCampo(campo, {
    clase: 'vt-fecha__boton', alternativo: 'Fecha',
    texto: (input) => input.value ? input.value.split('-').reverse().join('/') : 'Elegir fecha',
    icono: el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true', texto: 'calendar_month' }),
    abrir: elegir, observar: { attributes: true }
  });
}

export function elegirMes({ valor, min, max }) {
  const meses = [];
  for (let mes = new Date(min + '-01'); iso(mes).slice(0, 7) <= max; mes = mesDesde(mes, 1)) {
    meses.push({ valor: iso(mes).slice(0, 7), texto: formatoMes.format(mes) });
  }
  const seleccionado = meses.findIndex((mes) => mes.valor === valor);
  return new Promise((resolver) => {
    elegirOpcion('Elige un mes', meses, seleccionado, (indice) => resolver(meses[indice]?.valor ?? null));
  });
}
