// Apuntar a otros a un partido, y el panel de elegir a una persona.
//
// Lo usan /partido y /partidos. Pueden apuntar a otros quien creo el partido y
// cualquiera que ya juegue en el (decision de Adrian, 2026-11-30); la regla
// la aplica el servidor (`puedeApuntarA` en api/partidos.js) y la pantalla
// solo ofrece el boton a quien se la va a aceptar.
//
// Se puede elegir a VARIOS de una vez (2026-11-30): el buscador sigue abierto
// tras cada eleccion hasta llenar los huecos, cada elegido sale como chip con
// su ✕ y la pantalla lo pinta «sin guardar» en su hueco. Un solo boton los
// apunta a todos.
//
// Al apuntar, lo normal es pasar al grupo el mensaje ya con los nuevos dentro:
// por eso el boton principal es «Apuntar y compartir en WhatsApp», igual que
// «Guardar y compartir» al apuntarse uno. El mensaje sale del partido que
// devuelve el servidor DESPUES de apuntar, nunca del que esta pintado.
//
// Los rechazos van en la .vt-nota-aviso--error del propio panel, no en un
// toast, que en el catalogo es para confirmar lo que ya se hizo.
//
// Necesita vt-partido-tarjeta.js, vt-partido-compartir.js, vt-combo.js y
// vt-dialogo.js.
(function () {
  const escapar = (t) => window.vtPartido.escapar(t);
  const llamar = (accion, cuerpo) => window.vtPartido.llamar(accion, cuerpo);

  const opcionesHtml = (personas) => '<option value="">Escribe un nombre</option>' + personas
    .map((p) => `<option value="${escapar(p.nombre)}" data-id="${p.id}" data-puesto="${p.puesto || ''}">${escapar(p.nombre)}</option>`).join('');

  // Las listas de este panel van con el buscador de /submit-result
  // (vt-combo.js). Un <select> a pelo abre en el movil la lista nativa del
  // sistema, que se sale del diseno.
  //
  // vt-combo ensena como nombre el valor de cada <option>, asi que el id del
  // jugador va aparte, en data-id. Dos nombres no pueden chocar: players.name
  // es unico. El <select> lleva la clase de un campo de texto porque vt-combo
  // se la copia al campo que pinta. Con vt-select tambien saldria bien desde
  // el 2026-12-01: theme.css le quita al campo la flecha del desplegable.
  //
  // Un <div> y no un <label> alrededor: dentro de un <label>, el clic en un
  // nombre de la lista rebota al campo de texto y la vuelve a abrir.
  //
  // `alElegir(persona)` lo llama cada vez que se elige a alguien en la lista.
  // `entre` es lo que va entre el campo y la nota (los chips, al apuntar).
  // El hueco entre todo ello lo pone .vt-campos; aqui ningun margen suelto:
  // con ellos «Apuntar sin compartir» quedaba pegado a «Cancelar».
  function panel(caja, { pregunta, idSelect, personas, botones, alElegir, entre = '' }) {
    caja.innerHTML = `<div class="vt-campos">
      <div class="vt-field" id="${idSelect}Caja">
        <label for="${idSelect}Campo">${pregunta}</label>
        <select class="vt-input" id="${idSelect}">${opcionesHtml(personas)}</select>
      </div>
      ${entre}
      <p class="vt-nota-aviso vt-nota-aviso--error" id="${idSelect}Nota" role="alert" hidden>
        <span class="ms notranslate" translate="no" aria-hidden="true">error</span><span></span>
      </p>
      ${botones}</div>`;
    caja.hidden = false;
    const sel = document.getElementById(idSelect);
    const combo = window.vtCombo.montar(sel);
    caja.querySelector('.vt-combo__campo').id = `${idSelect}Campo`;
    if (alElegir) sel.addEventListener('change', () => alElegir(deOpcion(sel.options[sel.selectedIndex])));
    combo.abrir();
  }

  const deOpcion = (o) => (o && o.value
    ? { id: Number(o.dataset.id), nombre: o.value, puesto: Number(o.dataset.puesto) || null }
    : null);

  const opcionLlamada = (sel, nombre) => Array.from(sel.options).find((o) => o.value && o.value === nombre);

  // La nota del panel. Un rechazo va en rojo (.vt-nota-aviso--error); lo que
  // solo hay que saber, en dorado (`informa`). Sin texto, se esconde.
  function decir(idSelect, texto, informa = false) {
    const nota = document.getElementById(`${idSelect}Nota`);
    if (!nota) return;
    nota.classList.toggle('vt-nota-aviso--error', !informa);
    nota.setAttribute('role', informa ? 'status' : 'alert');
    nota.firstElementChild.textContent = informa ? 'info' : 'error';
    nota.lastElementChild.textContent = texto || '';
    nota.hidden = !texto;
  }

  // Lo elegido en el buscador, tambien si solo se escribio y el campo sigue
  // con el foco (`valorFirme`, el caso del iPhone). Si aun no hay nadie, null:
  // se dice en la nota, y el foco vuelve al campo, que abre la lista. Un boton
  // que no hace nada y no dice nada se lee como «no funciona».
  function elegido(idSelect) {
    const sel = document.getElementById(idSelect);
    if (!sel) return null;
    const opcion = opcionLlamada(sel, sel.vtCombo ? sel.vtCombo.valorFirme() : sel.value);
    if (!opcion) {
      decir(idSelect, 'Elige a alguien de la lista.');
      sel.focus();
      return null;
    }
    decir(idSelect, '');
    return deOpcion(opcion);
  }

  const idSelect = (idPartido) => `aQuien${idPartido}`;

  // Los botones llevan data-id para /partidos, donde hay varias tarjetas y
  // cada panel es de la suya. /partido lo ignora: solo tiene un partido.
  function botones(idPartido) {
    return `
      <div class="vt-partido__acciones">
        <button type="button" class="vt-btn vt-btn--whatsapp" data-accion="confirmar-incorporar" data-id="${idPartido}">
          <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">share</span><span id="${idSelect(idPartido)}Etiqueta">${window.vtCompartirPartido.etiqueta('Apuntar')}</span>
        </button>
        <button type="button" class="vt-btn vt-btn--ghost" data-accion="cerrar-incorporar" data-id="${idPartido}">Cancelar</button>
      </div>
      <div class="vt-partido__menores">
        <button type="button" class="vt-enlace-accion" data-accion="incorporar-sin-compartir" data-id="${idPartido}">Apuntar sin compartir</button>
      </div>`;
  }

  // «Oti», «Oti y Dani», «Oti, Dani y Alvaro».
  const juntar = (ns) => (ns.length < 2 ? ns[0] : `${ns.slice(0, -1).join(', ')} y ${ns[ns.length - 1]}`);

  // Lo de cada panel de apuntar abierto, por partido.
  const estados = {};

  // Los elegidos, como chips que se quitan al tocarlos.
  function pintarElegidos(idPartido) {
    const e = estados[idPartido];
    const caja = document.getElementById(`${idSelect(idPartido)}Elegidos`);
    if (!caja) return;
    caja.innerHTML = e.elegidos.map((p) => `
      <button type="button" class="vt-chip vt-chip--quitar" data-quitar="${p.id}" aria-label="Quitar a ${escapar(p.nombre)}">
        ${escapar(p.nombre)}<span class="ms ms--sm notranslate" translate="no" aria-hidden="true">close</span>
      </button>`).join('');
    caja.hidden = !e.elegidos.length;
    const n = e.elegidos.length;
    const etiqueta = document.getElementById(`${idSelect(idPartido)}Etiqueta`);
    if (etiqueta) etiqueta.textContent = window.vtCompartirPartido.etiqueta(n > 1 ? `Apuntar a ${n}` : 'Apuntar');
  }

  // Pide al servidor la lista y los huecos con los elegidos de ahora dentro
  // (`ya`): el hueco del segundo depende de donde entra el primero, y la
  // regla del lado vive en el servidor. `turno` descarta una respuesta que
  // llega despues de otra mas nueva.
  async function refrescar(idPartido) {
    const e = estados[idPartido];
    const turno = ++e.turno;
    const ya = e.elegidos.map((p) => p.id).join(',');
    const r = await llamar(`a-quien-apuntar&id=${idPartido}&ya=${ya}`);
    if (turno !== e.turno) return;
    const sel = document.getElementById(idSelect(idPartido));
    if (!sel) return;
    if (!r.ok) { decir(idSelect(idPartido), r.mensaje); return; }
    // El servidor descarta a quien ya no se puede apuntar (se ha apuntado
    // por su cuenta, por ejemplo). Se dice, en vez de quitar su chip sin mas.
    const perdidos = e.elegidos.filter((p) => !r.datos.elegidos.some((x) => x.id === p.id)).map((p) => p.nombre);
    e.elegidos = r.datos.elegidos;
    e.libres = r.datos.quedan + r.datos.elegidos.length;
    sel.innerHTML = opcionesHtml(r.datos.jugadores);
    sel.value = '';
    window.vtCombo.montar(sel);
    document.getElementById(`${idSelect(idPartido)}Caja`).hidden = r.datos.quedan <= 0;
    pintarElegidos(idPartido);
    decir(idSelect(idPartido), perdidos.length
      ? `${juntar(perdidos)} ya no se puede elegir: puede que ya esté en el partido.` : '', true);
    e.alCambiar(e.elegidos);
  }

  // No mas elegidos que huecos: entre elegir y que conteste el servidor (que
  // esconde el buscador al llenarse) se podria elegir de mas.
  function anadir(idPartido, persona) {
    const e = estados[idPartido];
    if (!persona || e.elegidos.some((p) => p.id === persona.id)) return;
    if (e.elegidos.length >= e.libres) { decir(idSelect(idPartido), 'Ya no quedan huecos libres.'); return; }
    e.elegidos.push({ id: persona.id, nombre: persona.nombre, puesto: persona.puesto });
    pintarElegidos(idPartido);
    refrescar(idPartido);
  }

  function quitar(idPartido, id) {
    const e = estados[idPartido];
    e.elegidos = e.elegidos.filter((p) => p.id !== id);
    pintarElegidos(idPartido);
    refrescar(idPartido);
  }

  // Pide la lista al servidor y abre el panel. Devuelve el mensaje que hay
  // que ensenar si no se abre, o null si se abrio. `alCambiar(elegidos)` le
  // pasa a la pantalla los elegidos con su hueco, [] si no queda ninguno.
  async function abrir(caja, idPartido, alCambiar) {
    const r = await llamar(`a-quien-apuntar&id=${idPartido}`);
    if (!r.ok) return r.mensaje;
    if (!r.datos.jugadores.length) return 'No queda nadie a quien apuntar.';
    estados[idPartido] = { elegidos: [], turno: 0, libres: r.datos.quedan, alCambiar: alCambiar || (() => {}) };
    const id = idSelect(idPartido);
    panel(caja, {
      pregunta: '¿A quién apuntas?', idSelect: id, personas: r.datos.jugadores,
      botones: botones(idPartido), alElegir: (p) => anadir(idPartido, p),
      entre: `<div class="vt-chips" id="${id}Elegidos" hidden></div>`
    });
    document.getElementById(`${id}Elegidos`).addEventListener('click', (ev) => {
      const chip = ev.target.closest('[data-quitar]');
      if (chip) quitar(idPartido, Number(chip.dataset.quitar));
    });
    return null;
  }

  // Lo escrito y no elegido (el campo con el foco, en iPhone) cuenta como uno
  // mas si cuadra con alguien y aun queda hueco.
  function sumarEscrito(idPartido) {
    const sel = document.getElementById(idSelect(idPartido));
    const caja = document.getElementById(`${idSelect(idPartido)}Caja`);
    if (!sel || !sel.vtCombo || (caja && caja.hidden)) return;
    anadir(idPartido, deOpcion(opcionLlamada(sel, sel.vtCombo.valorFirme())));
  }


  async function compartirApuntados(idPartido, nombres) {
    const u = await llamar(`uno&id=${idPartido}`);
    if (!u.ok) {
      window.vtDialogo.avisar(`${nombres.length === 1 ? 'Ya está apuntado' : 'Ya están apuntados'}, pero no se pudo preparar el mensaje. Vuelve a compartirlo.`);
      return;
    }
    await window.vtCompartirPartido.compartir(u.datos.partido,
      { tipo: 'incorporado', nombres, por: u.datos.yoSoy });
  }

  // Apunta a los elegidos y, si se pide, comparte el partido tal como ha
  // quedado. Devuelve null si no entro nadie: el porque queda en la nota del
  // panel, que sigue abierto. Si entro alguno, { hecho }, y si alguno no
  // pudo, se avisa con su motivo. Si el servidor dice que no, no se comparte:
  // un mensaje al grupo diciendo que alguien va cuando no esta apuntado es
  // justo lo que no puede salir.
  async function confirmar(idPartido, compartir) {
    const id = idSelect(idPartido);
    sumarEscrito(idPartido);
    const e = estados[idPartido];
    if (!e || !e.elegidos.length) {
      decir(id, 'Elige a alguien de la lista.');
      const sel = document.getElementById(id);
      if (sel) sel.focus();
      return null;
    }
    const r = await llamar('apuntar-a', { id: idPartido, playerIds: e.elegidos.map((p) => p.id) });
    e.turno += 1;
    if (!r.ok) { decir(id, r.mensaje); return null; }
    const nombres = r.datos.apuntados.map((p) => p.nombre);
    if (compartir) await compartirApuntados(idPartido, nombres);
    if (r.datos.fallos.length) window.vtDialogo.avisar(r.datos.fallos.join(' '), { titulo: 'No han entrado todos' });
    const hecho = `${juntar(nombres)} ${nombres.length > 1 ? 'apuntados' : 'apuntado'}. Se lo decimos.`;
    return { hecho };
  }

  window.vtApuntarA = { panel, elegido, abrir, confirmar };
})();
