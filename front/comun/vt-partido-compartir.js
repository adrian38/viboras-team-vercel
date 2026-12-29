// El mensaje de WhatsApp de un partido, y como sale de la app.
//
// Hereda el formato del boton que vivia en /results, que era lo unico que
// habia: emojis, una linea por cosa y los cuatro jugadores. Lo que anade es
// el enlace de vuelta, que es el motivo de todo esto: quien lo pulsa aterriza
// en /partido?id=N y se apunta desde alli.
//
// No se puede mandar a un grupo concreto. WhatsApp solo deja prellenar texto
// hacia un numero de telefono (wa.me/<numero>?text=); los grupos no tienen
// URL a la que escribir, solo enlaces de invitacion para unirse. Lo mas cerca
// que se llega es navigator.share(), que abre la hoja de compartir del movil
// con los chats recientes dentro —el grupo suele estar ahi, a un toque—.
//
// En escritorio no hay via automatica que valga, y por dos motivos distintos:
// navigator.share existe en Edge y Chrome de Windows pero abre la hoja del
// sistema, donde WhatsApp no aparece aunque este instalado; y `wa.me/?text=`
// si llega a WhatsApp, pero por el camino los emojis se convierten en rombos.
// Asi que en escritorio el mensaje se copia al portapapeles y lo pega la
// persona. Detalle en `enEscritorio`.
//
// El partido que se le pasa es SIEMPRE el que acaba de devolver el servidor,
// nunca el que esta pintado: el mensaje dice quien va, y decir que vas cuando
// el servidor no te ha metido seria mandarle una mentira al grupo.
(function () {
  // `jugador` es la vibora y no una pelota: el grupo es Viboras Team y el
  // mensaje se lee de un vistazo por los iconos. `libre` sigue siendo el
  // circulo vacio, que marca un hueco, no a alguien.
  const EMOJI = { fecha: '\u{1F4C5}', sitio: '\u{1F3DF}\u{FE0F}', hora: '\u{23F0}', nivel: '\u{1F4CA}', jugador: '\u{1F40D}', libre: '\u{26AA}', ranking: '\u{1F3C6}', amistoso: '\u{1F91D}' };

  // Si cuenta para el ranking o es amistoso. Lo echo en falta Dani al
  // compartir uno (2026-12-01). Del amistoso se dice tambien lo que cambia:
  // no cuenta para el ranking. Hasta la fase 4 de los amistosos decia «no se
  // sube el resultado»; desde entonces se puede apuntar, aparte.
  const tipoTexto = (partido) => (partido.tipo === 'amistoso'
    ? `${EMOJI.amistoso}Amistoso, no cuenta para el ranking`
    : `${EMOJI.ranking}Partido de ranking`);

  function enHoraLocal(iso, opciones) {
    return new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', ...opciones });
  }

  // «sábado 5 de diciembre», como lo escribia /results.
  function diaLargo(iso) {
    const dia = enHoraLocal(iso, { weekday: 'long' });
    const numero = enHoraLocal(iso, { day: 'numeric' });
    const mes = enHoraLocal(iso, { month: 'long' });
    return `${dia} ${numero} de ${mes}`;
  }

  function soloHora(iso) {
    return enHoraLocal(iso, { hour: '2-digit', minute: '2-digit' });
  }

  // La primera linea, cuando el mensaje sale de apuntarse o de borrarse.
  // Sin ella el mensaje se repite entero en el grupo y no dice QUIEN se ha
  // movido: hay que comparar con el mensaje anterior para enterarse, y nadie
  // lo hace. Lo pidio el grupo con estas palabras: «se ha apuntado Oti, ya
  // sois 4».
  //
  // La cuenta sale de `libres`, que viene del servidor con el partido ya
  // cambiado. No se compone con lo que esta pintado ni se suma aqui.
  // «a Oti», «a Oti y a Dani», «a Oti, a Dani y a Alvaro».
  function conA(nombres) {
    const con = nombres.map((n) => `a ${n}`);
    return con.length < 2 ? con[0] : `${con.slice(0, -1).join(', ')} y ${con[con.length - 1]}`;
  }

  const plazasTexto = (libres) => (libres <= 0 ? 'ya sois 4'
    : (libres === 1 ? 'queda 1 plaza' : `quedan ${libres} plazas`));

  // «Guardar cambios y compartir» en «Editar partido»: lo que de verdad
  // cambio. `cambios` son las frases del servidor (las mismas del aviso) y
  // `quitados`, a quien se saco al guardar. Si no cambio nada que contar, sin
  // cabecera: decir «ha cambiado» sin que cambie nada seria inventarlo.
  function editadoTexto(partido, aviso) {
    const lineas = [];
    if (aviso.cambios && aviso.cambios.length) {
      lineas.push(`${aviso.por} ha cambiado el partido: ${aviso.cambios.join(', ')}.`);
    }
    if (aviso.quitados && aviso.quitados.length) {
      lineas.push(`${aviso.por} ha quitado ${conA(aviso.quitados)}, ${plazasTexto(partido.libres)}.`);
    }
    return lineas.join('\n');
  }

  function avisoTexto(partido, aviso) {
    if (aviso && aviso.tipo === 'editado' && aviso.por) return editadoTexto(partido, aviso);
    // Les ha apuntado otro (vt-apuntar-a.js), uno o varios. «Se ha apuntado»
    // seria falso: no se apuntaron ellos, y el grupo tiene que saber quien
    // lo ha hecho.
    if (aviso && aviso.tipo === 'incorporado' && aviso.por && aviso.nombres && aviso.nombres.length) {
      return `${aviso.por} ha apuntado ${conA(aviso.nombres)}, ya sois ${4 - partido.libres}.`;
    }
    if (!aviso || !aviso.nombre) return '';
    if (aviso.tipo === 'alta') {
      return `Se ha apuntado ${aviso.nombre}, ya sois ${4 - partido.libres}.`;
    }
    if (aviso.tipo === 'baja') {
      const hueco = partido.libres === 1 ? 'queda 1 plaza' : `quedan ${partido.libres} plazas`;
      // Si se fue quien organizaba, el grupo tiene que saber quien lleva ahora
      // el partido (`nuevoOrganizador` de `borrarme`).
      const organiza = aviso.organiza ? ` Ahora organiza ${aviso.organiza}.` : '';
      return `Se ha borrado ${aviso.nombre}, ${hueco}.${organiza}`;
    }
    return '';
  }

  function texto(partido, aviso) {
    const fin = new Date(new Date(partido.empieza).getTime() + partido.duracion * 60000).toISOString();
    const sitio = partido.sedePistas ? `${partido.sedeNombre} (${partido.sedePistas})` : partido.sedeNombre;
    const lineas = [
      `${EMOJI.fecha}${diaLargo(partido.empieza)}`,
      `${EMOJI.sitio}${sitio}`,
      `${EMOJI.hora}Hora ${soloHora(partido.empieza)} a ${soloHora(fin)}`,
      tipoTexto(partido),
      `${EMOJI.nivel}Nivel ${partido.nivelesTexto}`
    ];
    for (const plaza of partido.plazas) {
      lineas.push(plaza.nombre ? `${EMOJI.jugador}${plaza.nombre}` : `${EMOJI.libre}Libre`);
    }
    lineas.push('', `${location.origin}/partido?id=${partido.id}`);
    // Un amistoso con sitio lleva tambien el enlace para invitados: quien no
    // tiene cuenta y pulsa el de arriba acaba en /cuenta (ai_context/amistosos.md).
    if (partido.enlaceInvitados && partido.libres > 0) {
      lineas.push('', 'Sin cuenta en la app, apúntate como invitado aquí:', `${location.origin}${partido.enlaceInvitados}`);
    }
    const cabecera = avisoTexto(partido, aviso);
    return (cabecera ? [cabecera, ''] : []).concat(lineas).join('\n');
  }

  // En movil la hoja del sistema lleva a WhatsApp; en escritorio no. El dato
  // fiable es userAgentData.mobile, que Chrome y Edge dan; Safari y Firefox
  // no lo traen, y ahi se mira el userAgent.
  function esMovil() {
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
      return navigator.userAgentData.mobile;
    }
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  // En escritorio el mensaje se copia y lo pega la persona. No es un capricho:
  // desde Windows los emojis NO llegan a WhatsApp por ninguna de las dos vias
  // automaticas. Comprobado el 2026-11-22 con el mismo chat abierto en el
  // mismo WhatsApp: el mensaje mandado desde el movil pinta los seis emojis y
  // el mandado desde el PC los pinta como rombos, y la propia pagina de
  // `api.whatsapp.com` ya los ensena rotos antes de entregar nada. Pasa con la
  // hoja de compartir de Windows y pasa con `wa.me/?text=`.
  //
  // Pegado va por el camino de cualquier mensaje escrito y se ve bien. Es un
  // paso mas, y es el unico que no entrega un mensaje roto al grupo.
  //
  // Si el portapapeles falla —el navegador lo niega fuera de HTTPS, o sin el
  // permiso— se cae a `wa.me`: con los emojis rotos, pero con algo.
  // El de siempre: un <textarea> fuera de la vista y `execCommand('copy')`.
  // Esta obsoleto y hace falta igual, porque `navigator.clipboard` se niega
  // en cuanto el documento no tiene el foco —pasa en un panel embebido, y
  // pasa con la pestana en segundo plano— y entonces este si funciona.
  function copiarALaVieja(mensaje) {
    const caja = document.createElement('textarea');
    caja.value = mensaje;
    caja.setAttribute('readonly', '');
    caja.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
    document.body.appendChild(caja);
    caja.select();
    let bien = false;
    try { bien = document.execCommand('copy'); } catch (err) { bien = false; }
    caja.remove();
    return bien;
  }

  // Al portapapeles. True si se copio. Tambien para el enlace de invitados
  // de /partido.
  async function copiar(mensaje) {
    try {
      await navigator.clipboard.writeText(mensaje);
      return true;
    } catch (err) {
      return copiarALaVieja(mensaje);
    }
  }

  async function enEscritorio(mensaje) {
    if (await copiar(mensaje)) {
      if (window.vtToast) window.vtToast('Mensaje copiado. Pégalo en el grupo de WhatsApp.', 5000);
      return true;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener');
    return true;
  }

  // navigator.share puede fallar porque el usuario cierre la hoja, y eso no
  // es un error que ensenar: se distingue por el nombre AbortError. Cualquier
  // otro fallo (un navegador que lo anuncia y no lo hace) cae a wa.me.
  //
  // NotAllowedError es otra cosa: Safari solo deja abrir la hoja poco despues
  // de un toque, y entre el toque y aqui ha habido peticiones al servidor
  // (guardar, apuntar, leer el partido). Entonces tampoco dejaria abrir wa.me,
  // asi que se pide un toque nuevo con vtDialogo y se comparte desde el.
  async function compartir(partido, aviso) {
    const mensaje = texto(partido, aviso);
    if (!esMovil()) return enEscritorio(mensaje);
    return porLaHoja({ text: mensaje }, () => {
      window.open(`https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener');
      return true;
    });
  }

  // Hay moviles en los que la promesa de la hoja no acaba nunca, y lo que venia
  // detras (recargar la lista, salir del formulario) no llegaba: al volver de
  // WhatsApp seguia pintado el partido de antes, con quien ya se habia quitado
  // (Adrian, 2026-12-29). Volver a la app tambien cuenta como haber acabado,
  // con un segundo de margen para que conteste la hoja si va a hacerlo.
  function abrirHoja(datos) {
    let mirar;
    const deVuelta = new Promise((seguir) => {
      let fuera = false;
      mirar = () => {
        if (document.visibilityState === 'hidden') fuera = true;
        else if (fuera) setTimeout(seguir, 1000);
      };
      document.addEventListener('visibilitychange', mirar);
    });
    return Promise.race([navigator.share(datos), deVuelta])
      .finally(() => document.removeEventListener('visibilitychange', mirar));
  }

  // La hoja del sistema con lo que sea, texto o ficheros. `siNo` es lo que se
  // hace cuando el navegador no puede.
  async function porLaHoja(datos, siNo) {
    if (!navigator.share) return siNo();
    try {
      await abrirHoja(datos);
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      if (err && err.name === 'NotAllowedError' && window.vtDialogo) return conOtroToque(datos, siNo);
    }
    return siNo();
  }

  async function conOtroToque(datos, siNo) {
    const si = await window.vtDialogo.confirmar({
      titulo: 'Listo para mandar', texto: 'Toca «Compartir» para pasarlo al grupo de WhatsApp.',
      aceptar: 'Compartir', cancelar: 'Ahora no'
    });
    if (!si) return false;
    try {
      await abrirHoja(datos);
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
    return siNo();
  }

  // Una imagen (el cartel del Apocalipsis) en vez de un mensaje. En el movil,
  // la hoja con el fichero; en escritorio se copia y se pega en el chat, por
  // lo mismo que el texto. Donde no se pueda ni una cosa ni la otra, se
  // descarga. Sin texto al lado: con los dos, hay moviles en los que WhatsApp
  // se queda solo con uno (sin comprobar aqui: es por prudencia).
  // `tipoDeImagen` dice en que formato pedirla: el portapapeles solo admite PNG.
  const tipoDeImagen = () => (esMovil() ? 'image/jpeg' : 'image/png');

  async function compartirImagen(fichero) {
    const datos = { files: [fichero] };
    if (esMovil()) {
      const puede = navigator.canShare && navigator.canShare(datos);
      return puede ? porLaHoja(datos, () => descargar(fichero)) : descargar(fichero);
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ [fichero.type]: fichero })]);
    } catch (err) {
      return descargar(fichero);
    }
    if (window.vtToast) window.vtToast('Imagen copiada. Pégala en el grupo de WhatsApp.', 5000);
    return true;
  }

  function descargar(fichero) {
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(fichero);
    enlace.download = fichero.name;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
    if (window.vtToast) window.vtToast('Imagen descargada. Adjúntala en el grupo de WhatsApp.', 5000);
    return true;
  }

  // `etiqueta` la usan las pantallas para el boton: en escritorio no abre
  // WhatsApp, copia, y decir lo contrario seria prometer lo que no hace.
  const etiqueta = (prefijo) => (esMovil()
    ? (prefijo ? prefijo + ' y compartir en WhatsApp' : 'Compartir por WhatsApp')
    : (prefijo ? prefijo + ' y copiar para WhatsApp' : 'Copiar para WhatsApp'));

  // El boton de compartir solo, sin nada que guardar. El que va debajo del
  // de esperar plaza en las tres pantallas de partidos (vtPartido.botonEspera).
  const boton = (id) => `<button type="button" class="vt-btn vt-btn--whatsapp vt-btn--ancho" data-accion="compartir" data-id="${id}">
      <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">share</span>${etiqueta()}</button>`;

  window.vtCompartirPartido = { texto, compartir, compartirImagen, tipoDeImagen, esMovil, etiqueta, boton, copiar };
})();
