(function publicarResultados(global) {
  const fechaMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
  const hoy = () => fechaMadrid.format(new Date());

  function montarJugador(select, nombres, elegido) {
    select.replaceChildren(new Option('Buscar jugador', ''), ...nombres.map((nombre) => new Option(nombre, nombre)));
    select.value = nombres.includes(elegido) ? elegido : '';
    global.vtCombo.montar(select);
  }

  function claseDeResultado(resultado, equipo) {
    if (resultado === 'tie') return 'vt-chip--apagado';
    return resultado === `team${equipo}` ? 'vt-chip--verde' : 'vt-chip--rojo';
  }

  function crearChip(texto, equipo, resultado, claseExtra) {
    const chip = document.createElement('span');
    chip.className = `vt-chip ${claseDeResultado(resultado, equipo)}`;
    if (claseExtra) chip.classList.add(claseExtra);
    chip.innerText = texto;
    return chip;
  }

  async function cargarNombres(select) {
    const res = await fetch('/api/read?action=getNames&ts=' + Date.now());
    const { names = [] } = await res.json();
    select.textContent = '';
    select.appendChild(new Option('Todos', ''));
    names.forEach((nombre) => select.appendChild(new Option(nombre, nombre)));
  }

  global.vtResultados = Object.freeze({ cargarNombres, crearChip, hoy, montarJugador });
})(window);
