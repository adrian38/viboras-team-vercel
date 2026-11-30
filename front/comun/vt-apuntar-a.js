// Apuntar a otro a un partido, y el panel de elegir a una persona.
//
// Lo usan /partido y /partidos. Pueden apuntar a otro quien creo el partido y
// cualquiera que ya juegue en el (decision de Adrian, 2026-11-30); la regla
// la aplica el servidor (`puedeApuntarA` en api/partidos.js) y la pantalla
// solo ofrece el boton a quien se la va a aceptar.
//
// Al apuntar, lo normal es pasar al grupo el mensaje ya con el nuevo dentro:
// por eso el boton principal es «Apuntar y compartir en WhatsApp», igual que
// «Guardar y compartir» al apuntarse uno. El mensaje sale del partido que
// devuelve el servidor DESPUES de apuntar, nunca del que esta pintado.
//
// Necesita vt-partido-tarjeta.js, vt-partido-compartir.js y vt-combo.js.
(function () {
  // Las listas de este panel van con el buscador de /submit-result
  // (vt-combo.js). Un <select> a pelo abre en el movil la lista nativa del
  // sistema, que se sale del diseno.
  //
  // vt-combo ensena como nombre el valor de cada <option>, asi que el id del
  // jugador va aparte, en data-id. Dos nombres no pueden chocar: players.name
  // es unico. El <select> lleva la clase de un campo de texto porque vt-combo
  // se la copia al campo que pinta; con vt-select saldria la flecha del
  // desplegable junto a la lupa.
  //
  // Un <div> y no un <label> alrededor: dentro de un <label>, el clic en un
  // nombre de la lista rebota al campo de texto y la vuelve a abrir.
  //
  // `alElegir(persona)` lo llama al elegir a alguien en la lista, y con null
  // cuando lo escrito deja de ser esa persona: la pantalla lo usa para
  // pintarla «sin guardar» en su hueco (`puesto`, que da el servidor).
  function panel(caja, { pregunta, idSelect, personas, botones, alElegir }) {
    const escapar = window.vtPartido.escapar;
    const opciones = personas
      .map((p) => `<option value="${escapar(p.nombre)}" data-id="${p.id}" data-puesto="${p.puesto || ''}">${escapar(p.nombre)}</option>`).join('');
    caja.innerHTML = `
      <div class="vt-field vt-elegir__campo">
        <label for="${idSelect}Campo">${pregunta}</label>
        <select class="vt-input" id="${idSelect}"><option value="">Escribe un nombre</option>${opciones}</select>
      </div>
      ${botones}`;
    caja.hidden = false;
    const sel = document.getElementById(idSelect);
    const combo = window.vtCombo.montar(sel);
    const campo = caja.querySelector('.vt-combo__campo');
    campo.id = `${idSelect}Campo`;
    if (alElegir) {
      sel.addEventListener('change', () => alElegir(deOpcion(sel.options[sel.selectedIndex])));
      campo.addEventListener('input', () => { if (campo.value.trim() !== sel.value) alElegir(null); });
    }
    combo.abrir();
  }

  const deOpcion = (o) => (o && o.value
    ? { id: Number(o.dataset.id), nombre: o.value, puesto: Number(o.dataset.puesto) || null }
    : null);

  // Lo elegido en el buscador, tambien si solo se escribio y el campo sigue
  // con el foco (`valorFirme`, el caso del iPhone). Si aun no hay nadie, null:
  // se dice, y el foco vuelve al campo, que abre la lista. Un boton que no
  // hace nada y no dice nada se lee como «no funciona».
  function elegido(idSelect) {
    const sel = document.getElementById(idSelect);
    if (!sel) return null;
    const nombre = sel.vtCombo ? sel.vtCombo.valorFirme() : sel.value;
    const opcion = Array.from(sel.options).find((o) => o.value && o.value === nombre);
    if (!opcion) {
      window.vtToast('Elige a alguien de la lista.');
      sel.focus();
      return null;
    }
    return deOpcion(opcion);
  }

  const idSelect = (idPartido) => `aQuien${idPartido}`;

  // Los botones llevan data-id para /partidos, donde hay varias tarjetas y
  // cada panel es de la suya. /partido lo ignora: solo tiene un partido.
  function botones(idPartido) {
    const etiqueta = window.vtCompartirPartido.etiqueta('Apuntar');
    return `
      <div class="vt-partido__acciones">
        <button type="button" class="vt-btn vt-btn--whatsapp" data-accion="confirmar-incorporar" data-id="${idPartido}">
          <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">share</span>${etiqueta}
        </button>
        <button type="button" class="vt-btn vt-btn--ghost" data-accion="cerrar-incorporar" data-id="${idPartido}">Cancelar</button>
      </div>
      <div class="vt-partido__menores">
        <button type="button" class="vt-enlace-accion" data-accion="incorporar-sin-compartir" data-id="${idPartido}">Apuntar sin compartir</button>
      </div>`;
  }

  // Pide la lista al servidor y abre el panel. Devuelve el mensaje que hay
  // que ensenar si no se abre, o null si se abrio.
  async function abrir(caja, idPartido, alElegir) {
    const r = await window.vtPartido.llamar(`a-quien-apuntar&id=${idPartido}`);
    if (!r.ok) return r.mensaje;
    if (!r.datos.jugadores.length) return 'No queda nadie a quien apuntar.';
    panel(caja, {
      pregunta: '¿A quién apuntas?', idSelect: idSelect(idPartido),
      personas: r.datos.jugadores, botones: botones(idPartido), alElegir
    });
    return null;
  }

  // Apunta al elegido y, si se pide, comparte el partido tal como ha quedado.
  // Devuelve null si no se eligio a nadie (no ha pasado nada), o
  // { ok, mensaje, nombre }. Si el servidor dice que no, no se comparte: un
  // mensaje al grupo diciendo que alguien va cuando no esta apuntado es
  // justo lo que no puede salir.
  async function confirmar(idPartido, compartir) {
    const quien = elegido(idSelect(idPartido));
    if (!quien) return null;
    const r = await window.vtPartido.llamar('apuntar-a', { id: idPartido, playerId: quien.id });
    if (!r.ok) return { ok: false, mensaje: r.mensaje, nombre: quien.nombre };
    if (compartir) {
      const u = await window.vtPartido.llamar(`uno&id=${idPartido}`);
      if (u.ok) {
        await window.vtCompartirPartido.compartir(u.datos.partido,
          { tipo: 'incorporado', nombre: quien.nombre, por: u.datos.yoSoy });
      }
    }
    return { ok: true, nombre: quien.nombre };
  }

  window.vtApuntarA = { panel, elegido, abrir, confirmar };
})();
