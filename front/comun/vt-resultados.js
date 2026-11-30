(function publicarResultados(global) {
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

  global.vtResultados = Object.freeze({ cargarNombres, crearChip });
})(window);
