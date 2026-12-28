// Seguir a un jugador: el boton de /comunidad y /jugador, y como se dice
// cuantos le siguen. A quien sigues lo guarda /api/perfil?action=seguir; el
// aviso lo manda el servidor. Detalle: ai_context/seguir_jugadores.md
//
//   const { boton, nota } = vtSeguir.crear(jugador, alCambiar);
//
// `jugador` es { id, nombre, loSigo, seguidores } como lo manda el servidor, y
// se queda al dia al pulsar. Con `loSigo` null no se le puede seguir (soy yo,
// o mi cuenta no tiene jugador) y devuelve null. `nota` es donde sale el
// rechazo: cada pantalla la pone cerca del boton.
(function publicarSeguir(global) {
  const cuantos = (n) => `${n} ${n === 1 ? 'seguidor' : 'seguidores'}`;

  function pintar(boton, jugador) {
    boton.textContent = jugador.loSigo ? 'Siguiendo' : 'Seguir';
    boton.classList.toggle('vt-btn--ghost', !jugador.loSigo);
    boton.classList.toggle('vt-btn--quiet', jugador.loSigo);
    boton.setAttribute('aria-label', jugador.loSigo
      ? `Siguiendo a ${jugador.nombre}. Dejar de seguir` : `Seguir a ${jugador.nombre}`);
  }

  async function cambiar(jugador, boton, nota, alCambiar) {
    nota.textContent = '';
    try {
      const json = await global.vtApi.pedir('/api/perfil?action=seguir', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ id: jugador.id, seguir: !jugador.loSigo })
      }, 'No se pudo guardar. Inténtalo otra vez.');
      jugador.loSigo = json.loSigo;
      jugador.seguidores = json.seguidores;
      pintar(boton, jugador);
      global.vtToast(jugador.loSigo
        ? `Te avisaremos cuando ${jugador.nombre} entre en un partido al que puedas apuntarte`
        : `Ya no sigues a ${jugador.nombre}`);
      if (alCambiar) alCambiar(jugador);
    } catch (err) {
      nota.textContent = err.message;
    }
  }

  function crear(jugador, alCambiar) {
    if (typeof jugador.loSigo !== 'boolean') return null;
    const nota = global.vtDom.nodo('p', 'vt-nota-aviso vt-nota-aviso--error');
    nota.setAttribute('role', 'alert');
    const boton = global.vtDom.nodo('button', 'vt-btn vt-btn--sm');
    boton.type = 'button';
    boton.addEventListener('click', () => global.vtDom.unaVez(boton, () => cambiar(jugador, boton, nota, alCambiar)));
    pintar(boton, jugador);
    return { boton, nota };
  }

  global.vtSeguir = Object.freeze({ crear, cuantos });
})(window);
