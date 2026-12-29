// La tarjeta de un partido previsto y las llamadas que la mueven.
//
// Vive en comun/ porque la pintan cuatro pantallas: /partidos, /partido,
// /partidos-abiertos y la vista previa de /partido-nuevo. Duplicarla seria
// garantizar que diverjan, que es la leccion de ai_context/
// motor_de_rating_duplicado.md.
//
// Todo lo que se pinta sale del partido que devolvio el servidor. No hay ni
// un dato de relleno: una plaza sin jugador se ensena como hueco, y lo que
// no viene en la respuesta no aparece.
(function () {
  const MESES_OPC = { timeZone: 'Europe/Madrid' };

  const escapar = (t) => String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const hora = (iso) => new Date(iso).toLocaleTimeString('es-ES', { ...MESES_OPC, hour: '2-digit', minute: '2-digit' });

  // «SÁB 5 DIC · 19:00 – 21:00». Un amistoso subido a mano solo tiene su
  // dia: la hora y el sitio no se apuntaron (`aMano`, fase 5).
  function cuando(partido) {
    const dia = new Date(partido.empieza).toLocaleDateString('es-ES', { ...MESES_OPC, weekday: 'short', day: 'numeric', month: 'short' });
    if (partido.aMano) return `${dia.replace(',', '')} · subido a mano`;
    const fin = new Date(new Date(partido.empieza).getTime() + partido.duracion * 60000);
    return `${dia.replace(',', '')} · ${hora(partido.empieza)} – ${hora(fin)}`;
  }

  // Con la hora en un tramo que no se parte: a 375 px la raya se quedaba en
  // una linea y la hora de acabar en la siguiente.
  function cuandoHtml(partido) {
    const [dia, resto] = cuando(partido).split(' · ');
    return `${escapar(dia)} · <span class="vt-partido__hora">${escapar(resto)}</span>`;
  }

  // El circulo de quien ocupa la plaza: su foto, o sus iniciales si no tiene.
  // Un invitado nunca la tiene, y la pagina /amistoso no recibe la de nadie.
  const fichaHtml = (p) => window.vtFoto.html(p.nombre, p.playerId || p.id, p.foto, 'vt-plaza__ficha');

  // El lado de pista de cada puesto, SOLO en la rejilla 2x2. Es una etiqueta
  // de la posicion en el dibujo, no un dato del jugador: el servidor da al
  // que entra un hueco de su lado si queda, y si no el mas bajo. Por eso dice
  // «Drive» y no «juega al drive», y por eso no sale en la lista estrecha,
  // donde sin la rejilla delante no se entenderia como una posicion.
  const LADOS = { 1: 'Drive', 2: 'Revés', 3: 'Drive', 4: 'Revés' };

  const ladoHtml = (plaza, o) => (o.rejilla && !o.sinLado
    ? `<span class="vt-plaza__lado">${LADOS[plaza.puesto] || ''}</span>` : '');

  // El nivel del apuntado: la categoria que guardo el ultimo recalculo. Si no
  // viene, no se pinta nada; no hay valor de relleno para «no se sabe». El de
  // un invitado es el que dijo el al apuntarse (`nivelDicho`, o `nivel` en la
  // pagina /amistoso).
  const nivelDe = (plaza) => plaza.categoria || plaza.nivelDicho || plaza.nivel || '';
  const nivelHtml = (plaza, o) => (o.rejilla && nivelDe(plaza)
    ? `<span class="vt-plaza__nivel">${escapar(nivelDe(plaza))}</span>` : '');

  // Una plaza la ocupa un socio o un invitado de amistoso (`invitadoId` en
  // las pantallas de socio, `invitado` y `ocupada` en /amistoso).
  const ocupada = (plaza) => Boolean(plaza.playerId || plaza.invitadoId || plaza.ocupada);
  const esInvitado = (plaza) => Boolean(plaza.invitadoId || plaza.invitado);

  // Quien va «sin guardar» en este hueco: yo al apuntarme (`propuestaEn`,
  // con mi nombre), o los elegidos en «Apuntar a alguien» (`propuestas`,
  // [{ puesto, id, nombre, foto }]). Null si nadie.
  function propuestoEn(plaza, o) {
    if (ocupada(plaza)) return null;
    if (o.propuestas) {
      return o.propuestas.find((x) => x.puesto === plaza.puesto) || null;
    }
    return o.propuestaEn === plaza.puesto ? { id: o.miId, nombre: o.yoSoy, foto: o.miFoto } : null;
  }

  function plazaHtml(plaza, partido, opciones) {
    const quien = propuestoEn(plaza, opciones);
    const lado = ladoHtml(plaza, opciones);
    if (quien) {
      return `<div class="vt-plaza vt-plaza--propuesta">${lado}
        ${fichaHtml(quien)}
        <span class="vt-plaza__nombre">${escapar(quien.nombre)}</span>
        <span class="vt-plaza__pie">Sin guardar</span></div>`;
    }
    // El icono va DENTRO de la ficha y no en la misma etiqueta: la ficha
    // impone la fuente del titular, que le ganaria a la de los iconos y
    // pintaria la palabra «add» dentro del circulo.
    // Un hueco al que puedo moverme es un boton, no un div: se pulsa, y con
    // el teclado tambien. Solo lo pide /partido y solo cuando ya estoy
    // dentro —moverse es cambiar de sitio, no entrar—, asi que las otras
    // pantallas siguen pintando el hueco quieto de siempre.
    if (!ocupada(plaza)) {
      if (opciones.puedoMoverme) {
        return `<button type="button" class="vt-plaza vt-plaza--libre vt-plaza--mover"
          data-accion="moverme" data-puesto="${plaza.puesto}">${lado}
          <span class="vt-inicial vt-plaza__ficha"><span class="ms notranslate" translate="no" aria-hidden="true">sync_alt</span></span>
          <span class="vt-plaza__nombre">Libre</span>
          <span class="vt-plaza__pie">Ponerme aquí</span></button>`;
      }
      return `<div class="vt-plaza vt-plaza--libre">${lado}
        <span class="vt-inicial vt-plaza__ficha"><span class="ms notranslate" translate="no" aria-hidden="true">add</span></span>
        <span class="vt-plaza__nombre">Libre</span>
        <span class="vt-plaza__pie">&nbsp;</span></div>`;
    }
    const organiza = plaza.organiza || (Boolean(plaza.playerId) && plaza.playerId === partido.creadorId);
    const yo = plaza.soyYo || (opciones.miId && plaza.playerId === opciones.miId);
    const clases = ['vt-plaza', organiza ? 'vt-plaza--organiza' : '', yo ? 'vt-plaza--yo' : ''].filter(Boolean).join(' ');
    const pie = organiza ? 'Organiza' : (yo ? 'Tú' : (esInvitado(plaza) ? 'Invitado' : '&nbsp;'));
    return `<div class="${clases}">${lado}
      ${fichaHtml(plaza)}
      <span class="vt-plaza__nombre">${escapar(plaza.nombre)}</span>
      ${nivelHtml(plaza, opciones)}
      <span class="vt-plaza__pie">${pie}</span></div>`;
  }

  // El icono de cada tipo, el mismo en la tarjeta y en el formulario.
  const iconoDeTipo = (tipo) => (tipo === 'amistoso' ? 'group' : 'emoji_events');

  function chipHtml(partido) {
    if (partido.cancelado) return `<span class="vt-chip">${partido.empate ? 'Empate' : 'Cancelado'}</span>`;
    if (partido.cerrado) return partido.resultado ? '<span class="vt-chip">Ya se jugó</span>' : '<span class="vt-chip">Cerrado</span>';
    if (partido.jugado) return '<span class="vt-chip">Ya se jugó</span>';
    if (!partido.admiteCambios) return '<span class="vt-chip">Horario en curso</span>';
    if (partido.libres <= 0) return '<span class="vt-chip vt-chip--gold">Completo</span>';
    return `<span class="vt-chip vt-chip--gold">${4 - partido.libres}/4</span>`;
  }

  // En la rejilla las cuatro plazas se pintan como dos parejas, con su
  // rotulo. «Equipo 1» son los puestos 1 y 2 y «Equipo 2» los 3 y 4, que es
  // el orden en el que el servidor llena los huecos. Es la lectura del
  // dibujo, no un emparejamiento decidido: apuntarse no elige pareja. En la
  // lista estrecha siguen siendo cuatro columnas seguidas, sin rotulos.
  //
  // La excepcion es un amistoso con su marcador apuntado (fase 4), que si
  // dice quien jugo con quien: se dibuja asi, y sin «Drive» ni «Revés»,
  // porque el lado de cada uno no se apunto.
  const EQUIPOS = [{ titulo: 'Equipo 1', puestos: [1, 2] }, { titulo: 'Equipo 2', puestos: [3, 4] }];
  const equiposDe = (partido) => (partido.resultado?.puestos
    ? partido.resultado.puestos.map((puestos, i) => ({ titulo: EQUIPOS[i].titulo, puestos }))
    : EQUIPOS);

  function plazasHtml(partido, o) {
    if (!o.rejilla) {
      return `<div class="vt-partido__plazas">`
        + partido.plazas.map((p) => plazaHtml(p, partido, o)).join('') + '</div>';
    }
    const conLado = partido.resultado?.puestos ? { ...o, sinLado: true } : o;
    return '<div class="vt-partido__equipos">' + equiposDe(partido).map((equipo) => {
      const dentro = equipo.puestos
        .map((n) => partido.plazas.find((p) => p.puesto === n))
        .filter(Boolean)
        .map((p) => plazaHtml(p, partido, conLado)).join('');
      return `<div class="vt-equipo">
        <p class="vt-equipo__titulo">${equipo.titulo}</p>
        <div class="vt-partido__plazas vt-partido__plazas--rejilla">${dentro}</div>
      </div>`;
    }).join('') + '</div>';
  }

  // Quien espera plaza (`esperando`, que el servidor solo da a quien juega o
  // lo organiza), y que irse no deja cojo el partido (Adrian, 2026-12-28).
  function esperandoHtml(partido) {
    const nombres = partido.esperando || [];
    if (!nombres.length) return '';
    const lista = new Intl.ListFormat('es').format(nombres);
    const puedes = partido.estoyDentro && partido.libres <= 0
      ? ` Si no puedes ir, bórrate sin problema: ${nombres.length > 1 ? 'les' : 'le'} avisaremos de que queda plaza.` : '';
    return `<p class="vt-partido__nota"><span class="vt-partido__condicion">`
      + `<span class="ms ms--sm notranslate" translate="no" aria-hidden="true">hourglass_empty</span>`
      + `<span>En lista de espera: ${escapar(lista)}.${puedes}</span></span></p>`;
  }

  // El cuerpo de la tarjeta sin las acciones: cada pantalla pone las suyas.
  // `opciones.rejilla` lo pinta en dos parejas de 2, que es como lo ensena
  // /partido.
  function cuerpo(partido, opciones) {
    const o = opciones || {};
    const donde = partido.sedePistas
      ? `${escapar(partido.sedeNombre)} <span class="vt-partido__pistas">· ${escapar(partido.sedePistas)}</span>`
      : escapar(partido.sedeNombre);
    const plazas = plazasHtml(partido, o);
    // El nivel se ensena SIEMPRE, tambien cuando es «todos»: es una
    // condicion del partido, y un hueco donde a veces hay algo y a veces no
    // se lee como que ese partido no tiene nivel, no como que admite a todos.
    // Delante, si es de ranking o amistoso: la otra condicion del partido.
    const nota = `<p class="vt-partido__nota">`
      + `<span class="vt-partido__condicion"><span class="ms ms--sm notranslate" translate="no" aria-hidden="true">${iconoDeTipo(partido.tipo)}</span>`
      + `${escapar(partido.tipoTexto)}</span>`
      + (partido.aMano ? '' : `<span class="vt-partido__condicion"><span class="ms ms--sm notranslate" translate="no" aria-hidden="true">military_tech</span>`
      + `${escapar(partido.nivelesTexto)}</span>`) + '</p>';
    return `<div class="vt-partido__cabeza">
        <div>
          <p class="vt-partido__cuando">${cuandoHtml(partido)}</p>
          ${partido.aMano ? '' : `<p class="vt-partido__donde"><span class="ms notranslate" translate="no" aria-hidden="true">location_on</span><span>${donde}</span></p>`}
        </div>
        ${chipHtml(partido)}
      </div>
      ${plazas}
      ${esperandoHtml(partido)}
      ${nota}`;
  }

  // Una llamada al API de partidos. Devuelve {ok, datos} o {ok:false,
  // mensaje}, con el mensaje que mando el servidor: los textos de error son
  // suyos y no se reescriben aqui, para que digan lo mismo en las cuatro
  // pantallas. Con el velo de «cargando» mientras dura, como vtApi.
  function llamar(accion, cuerpoJson) {
    const metodo = cuerpoJson ? 'POST' : 'GET';
    const opciones = { method: metodo, headers: { 'Content-Type': 'application/json' } };
    if (cuerpoJson) opciones.body = JSON.stringify(cuerpoJson);
    return window.vtCargando.peticion(opciones, () => llamarYa(accion, opciones));
  }

  async function llamarYa(accion, opciones) {
    let datos = null;
    let status = 0;
    try {
      const r = await fetch(`/api/partidos?action=${accion}`, opciones);
      status = r.status;
      // Un 500 puede llegar en HTML: eso no es «no hay conexión».
      datos = await r.json().catch(() => null);
      if (r.ok && datos && datos.movido) return irAlMovido(datos.movido);
      if (r.ok && datos && datos.ok) return { ok: true, datos };
    } catch {
      return { ok: false, mensaje: 'No hay conexión. Inténtalo otra vez.' };
    }
    return { ok: false, mensaje: (datos && datos.message) || 'No se ha podido.', error: datos && datos.error, status };
  }

  // El partido cambio de tipo y vive en otro id (`api/_mudanza.js`): la
  // pantalla se recarga en el nuevo. La promesa no se resuelve nunca, para
  // que quien llamo siga en «cargando» mientras el navegador se va.
  function irAlMovido(id) {
    const url = new URL(window.location.href);
    url.searchParams.set('id', String(id));
    window.location.replace(url);
    return new Promise(() => {});
  }

  // Completo y sin plaza mia: esperar a que quede una, o dejar de esperarla.
  // Es el mismo boton en /partido, /partidos y /partidos-abiertos, con el de
  // compartir debajo (`vtCompartirPartido.boton`), y la misma nota cuando ya
  // espero. Todo homogeneo (Adrian, 2026-12-03): hasta entonces cada pantalla
  // lo pintaba a su manera —enlace, fila de texto o boton—.
  const ESPERA_NOTA = 'Te avisamos si queda plaza. No estás apuntado. Los que juegan ven que estás en lista de espera.';

  function botonEspera(partido) {
    const [accion, icono, texto] = partido.enEspera
      ? ['no-esperarme', 'close', 'Salir de la lista de espera']
      : ['esperarme', 'hourglass_empty', 'Avísame si queda plaza'];
    return `<button type="button" class="vt-btn vt-btn--ghost vt-btn--ancho" data-accion="${accion}" data-id="${partido.id}">
      <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">${icono}</span>${texto}</button>`;
  }

  // La nota de una tarjeta de lista; /partido la pone en su propio #nota, que
  // es la misma pieza (.vt-nota-aviso con el icono info) y el mismo texto.
  const notaEspera = () => `<p class="vt-nota-aviso">
      <span class="ms notranslate" translate="no" aria-hidden="true">info</span><span>${ESPERA_NOTA}</span></p>`;

  const cajaError = (id) => `<p class="vt-nota-aviso vt-nota-aviso--error" data-error="${Number(id)}" role="alert" hidden>
    <span class="ms notranslate" translate="no" aria-hidden="true">error</span><span></span></p>`;

  function errorEn(lista, id, mensaje) {
    const caja = lista.querySelector(`[data-error="${Number(id)}"]`);
    if (!caja) { if (mensaje) window.vtDialogo.avisar(mensaje); return; }
    caja.lastElementChild.textContent = mensaje || '';
    caja.hidden = !mensaje;
  }

  // Recargar aunque el cambio falle: la plaza o el partido pueden haber
  // cambiado mientras se veía la tarjeta. El rechazo se muestra al final.
  async function cambiarEspera(accion, id, recargar, mostrarError) {
    const r = await llamar(accion, { id: Number(id) });
    await recargar();
    if (!r.ok) mostrarError(r.mensaje);
  }

  // Los botones `data-accion` de /partido, /partidos y /partidos-abiertos.
  // Mientras una accion espera al servidor, repetir el toque no la manda dos
  // veces (vtDom.unaVez). Compartir queda fuera: hay moviles en los que la
  // promesa de la hoja de compartir no acaba nunca, y el boton moriria.
  function escuchar(raiz, acciones, argumento) {
    raiz.addEventListener('click', (ev) => {
      const boton = ev.target.closest('[data-accion]');
      const fn = boton && acciones[boton.dataset.accion];
      if (!fn) return;
      if (boton.dataset.accion === 'compartir') fn(argumento(boton));
      else window.vtDom.unaVez(boton, () => fn(argumento(boton)));
    });
  }

  // A la pantalla del partido, que es donde se ve por parejas y se quita a
  // alguien. Sin esto solo se llegaba desde un aviso o el enlace de WhatsApp
  // (Adrian, 2026-12-28). Nacio en /partidos; desde el mismo dia lo lleva toda
  // tarjeta de una lista, tambien la de un partido en curso o ya jugado.
  const enlaceVer = (partido) => `<a class="vt-enlace-accion"
    href="/partido?id=${partido.id}&amp;volver=${encodeURIComponent(window.vtEstadoUrl.aqui())}">Ver partido</a>`;

  // «Editar» (y con el, quitar jugadores) y «Cancelar partido»: quien lo creo
  // y los administradores, que estan por encima (Adrian, 2026-11-30); la misma
  // regla que aplican `editar`, `sacar` y `cancelar` en el servidor. Hasta el
  // 2026-12-28 cada pantalla tenia los suyos y /partido, ninguno.
  const loGestiona = (partido, soyAdmin) => partido.admiteCambios && (partido.soyElCreador || soyAdmin);
  const enlaceEditar = (partido, soyAdmin) => (loGestiona(partido, soyAdmin) ? `<a class="vt-enlace-accion"
    href="/partido-nuevo?id=${partido.id}&amp;volver=${encodeURIComponent(window.vtEstadoUrl.aqui())}">Editar</a>` : '');
  const enlaceCancelar = (partido, soyAdmin) => (loGestiona(partido, soyAdmin)
    ? `<button type="button" class="vt-enlace-accion" data-accion="cancelar" data-id="${partido.id}">Cancelar partido</button>` : '');

  // Un amistoso, ademas, «Se jugó sin marcador» (fase 4): su marcador es
  // opcional, pero que se jugo no se da por hecho solo porque paso la hora.
  // `ver` es el enlace de arriba en una lista; en /partido no se pasa.
  function accionesTerminadas(partido, soyAdmin, ver = '') {
    if (!partido.jugado || partido.cancelado || partido.cerrado) return '';
    const puede = partido.soyElCreador || soyAdmin || partido.estoyDentro;
    const incompleto = partido.libres > 0;
    if (!puede && !incompleto) return ver && `<div class="vt-partido__menores">${ver}</div>`;
    const marcador = !incompleto ? `<div class="vt-partido__acciones">
      <button type="button" class="vt-btn" data-accion="resultado" data-id="${partido.id}">
        <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">scoreboard</span>Meter resultado
      </button></div>` : '';
    const quitar = puede ? `<button type="button" class="vt-enlace-accion" data-accion="cancelar" data-id="${partido.id}">
      ${incompleto ? 'Quitarlo de aquí' : 'No se jugó'}</button>` : '';
    const sinMarcador = puede && !incompleto && partido.tipo === 'amistoso'
      ? `<button type="button" class="vt-enlace-accion" data-accion="sin-marcador" data-id="${partido.id}">Se jugó sin marcador</button>` : '';
    const empate = puede && !incompleto
      ? `<button type="button" class="vt-enlace-accion" data-accion="empate" data-id="${partido.id}">Terminó en empate</button>` : '';
    return `${marcador}<div class="vt-partido__menores">
      ${incompleto ? '<span class="vt-small">Se quedó sin los cuatro.</span>' : ''}${ver}${sinMarcador}${empate}${quitar}</div>`;
  }

  // El de un amistoso se apunta en su propia pantalla, que abre el marcador
  // con `resultado=1`: no pasa por /submit-result, que escribe en `matches`.
  function urlResultado(partido, volver) {
    if (partido.tipo === 'amistoso') return '/partido?' + new URLSearchParams({ id: String(partido.id), resultado: '1', volver });
    return '/submit-result?' + new URLSearchParams({ previsto: String(partido.id), volver });
  }

  // Lo que se apunto al cerrar un amistoso, en una frase (fase 4).
  const resultadoTexto = (partido) => {
    const r = partido.resultado;
    if (!r) return '';
    return r.sinMarcador ? r.dice : `Resultado: ${r.dice}`;
  };

  async function confirmarSinMarcador(partido) {
    if (!await window.vtDialogo.confirmar({
      titulo: '¿Se jugó sin marcador?', texto: 'Queda apuntado que se jugó, sin resultado, y sale de «Jugados» también para los demás.',
      aceptar: 'Se jugó', cancelar: 'Volver'
    })) return null;
    return llamar('resultado-amistoso', { id: partido.id, sinMarcador: true });
  }

  // Por ahora hace lo mismo que «No se jugó»; el servidor anota que fue empate
  // para poder darle valor mas adelante (ai_context/deuda_empates.md).
  async function confirmarEmpate(partido) {
    if (!await window.vtDialogo.confirmar({
      titulo: '¿Terminó en empate?', texto: 'Por ahora un empate no puntúa ni sale en el Historial: lo quitamos de «Jugados», también para los demás apuntados.',
      aceptar: 'Terminó en empate', cancelar: 'Volver', peligro: true
    })) return null;
    return llamar('cancelar', { id: partido.id, empate: true });
  }
  // Lo que le pasa al partido si sale el socio `id`, o null si sigue igual:
  // organizara otro de los apuntados o, si no queda ningun socio, se cancelara
  // (`cancelarSiVacio`, organice quien organice). Un invitado no puede organizar
  // (Adrian, amistosos), asi que no cuenta como «otro». `yaFuera` son los que
  // /partido-nuevo ya ha apartado sin guardar.
  function alSalirTexto(partido, id, yaFuera = [], quien = 'Es quien organiza') {
    if (partido.plazas.some((p) => p.playerId && p.playerId !== id && !yaFuera.includes(p.playerId))) {
      return partido.creadorId === id ? `${quien}: organizará otro de los apuntados, elegido al azar. Se lo diremos.` : null;
    }
    return partido.plazas.some((p) => p.invitadoId && !p.playerId)
      ? 'Solo quedan invitados, y un invitado no puede organizar: el partido se cancelará.'
      : 'No queda nadie más apuntado, así que el partido se cancelará.';
  }
  const alIrmeTexto = (partido, miId) => alSalirTexto(partido, miId, [], 'Organizas tú');
  const confirmarBaja = (texto) => window.vtDialogo.confirmar({
    titulo: '¿Te borras de este partido?', texto, aceptar: 'Borrarme', cancelar: 'Volver', peligro: true
  });
  const confirmarQuitar = (nombre, texto) => window.vtDialogo.confirmar({
    titulo: `¿Quitas a ${nombre}?`, texto, aceptar: 'Quitar', cancelar: 'Volver', peligro: true
  });
  // Lo hecho al irse, con lo que paso por ello. Lo dice el servidor.
  function hechoDeBaja(datos) {
    if (datos.cancelado) return 'Te has borrado. Como no quedaba nadie que lo organizara, el partido se ha cancelado.';
    return datos.nuevoOrganizador ? `Te has borrado. Ahora organiza ${datos.nuevoOrganizador}.` : 'Te has borrado';
  }

  // Lo que dice la pantalla de uno que se quito.
  const canceladoTexto = (partido) => (partido.empate ? 'Este partido terminó en empate.' : 'Este partido se canceló.');
  // A un invitado no le llega ningun aviso: con el no vale «se lo diremos».
  function aQuienSeLoDecimos(partido) {
    const socios = partido.plazas.filter((p) => p.playerId).length - (partido.estoyDentro ? 1 : 0);
    const invitados = partido.plazas.some((p) => p.invitadoId && !p.playerId);
    return [socios > 0 ? 'Se lo diremos a los que estaban apuntados.' : '',
      invitados ? 'A los invitados no les llega ningún aviso: díselo tú.' : ''].filter(Boolean).join(' ');
  }
  async function confirmarCancelacion(partido) {
    let titulo = '¿Cancelas el partido?';
    let texto = aQuienSeLoDecimos(partido);
    if (partido.jugado) {
      titulo = partido.libres > 0 ? '¿Lo quitas?' : '¿No se jugó?';
      texto = partido.libres > 0 ? 'Desaparece también para los demás apuntados.'
        : 'Lo quitamos sin resultado, también para los demás apuntados.';
    }
    const aceptar = partido.jugado ? 'Quitarlo' : 'Cancelar partido';
    if (!await window.vtDialogo.confirmar({ titulo, texto, aceptar, cancelar: 'Volver', peligro: true })) return null;
    return llamar('cancelar', { id: partido.id });
  }

  window.vtPartido = { cuerpo, cuando, hora, escapar, llamar, iconoDeTipo,
    botonEspera, notaEspera, ESPERA_NOTA, cajaError, errorEn, cambiarEspera, escuchar, enlaceVer, enlaceEditar, enlaceCancelar, accionesTerminadas, urlResultado, confirmarCancelacion, confirmarSinMarcador, confirmarEmpate, canceladoTexto, resultadoTexto,
    alSalirTexto, alIrmeTexto, confirmarBaja, confirmarQuitar, hechoDeBaja };
})();
