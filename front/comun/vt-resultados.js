(function publicarResultados(global) {
  const fechaMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
  const hoy = () => fechaMadrid.format(new Date());

  function prepararLote() {
    let instantanea;
    let lote;
    return (resultados, previsto = null) => {
      const datos = JSON.stringify({ previsto, resultados });
      if (datos !== instantanea) {
        lote = crypto.randomUUID();
        instantanea = datos;
      }
      return global.vtApi.respuesta('/api/write?action=submitResults', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lote, previsto, resultados })
      });
    };
  }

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
    const { ok, cuerpo } = await global.vtApi.respuesta('/api/read?action=getNames&ts=' + Date.now());
    if (!ok || !Array.isArray(cuerpo.names)) throw new Error('No se pudo cargar la lista de jugadores.');
    const elegido = select.value;
    select.replaceChildren(new Option('Todos', ''), ...cuerpo.names.map((nombre) => new Option(nombre, nombre)));
    if (cuerpo.names.includes(elegido)) select.value = elegido;
  }

  global.vtResultados = Object.freeze({ cargarNombres, crearChip, hoy, montarJugador, prepararLote });
})(window);
