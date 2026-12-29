// La pantalla de carga que comparten las paginas que piden datos al API o
// calculan antes de tener algo que ensenar. La pinta esta en theme.css.
//
// REGLA (Adrian, 2026-12-29): todo lo que espera al servidor ensena que esta
// cargando. No hay que acordarse en cada boton: vtApi y vtPartido.llamar pasan
// por `peticion`, que pone el velo mientras dura la llamada. Solo se libra lo
// que nadie ha pedido (una foto que llega al deslizar), con `velo: false`. Lo
// vigila tools/cargando.mjs.
//
// Para lo que no es una llamada suelta, dos usos, y la diferencia importa:
//
//   vtCargando.arranque(cargar, 'Calculando el rating')
//     La carga con la que nace la pagina. El velo esta puesto desde el primer
//     momento y la pagina no se ve hasta que termina: primero el cargado, y
//     con todo pintado, la pagina. Sin retardo ninguno, porque aqui no hay
//     nada que parpadee: lo que habria debajo esta tapado igualmente.
//
//   vtCargando.mientras(refrescar, 'Actualizando')
//     Una carga posterior, con la pagina ya delante: pulsar «Actualizar»,
//     cambiar de mes. Aqui el velo SI espera 250 ms antes de aparecer, porque
//     tapar lo que ya se esta leyendo para 80 ms es peor que no hacer nada.
//
// Va SIN defer en las trece paginas que lo usan, igual que splash.js, y por
// la misma razon: tiene que correr antes de que se pinte nada. Al cargarse
// tapa la pagina (clase `vt-cargando-pagina` en el <html>), y si al final
// nadie llama a `arranque` la destapa sola, para que incluirlo no pueda
// dejar una pagina en blanco.
//
// Tres cosas mas que no son adorno:
//
//   - Cuenta las llamadas. Dos cargas a la vez no se tapan la una a la otra:
//     el velo se va cuando termina la ultima.
//   - Una vez visible, se queda 400 ms como minimo. Si no, lo que tarda
//     260 ms da un fogonazo que se lee peor que no poner nada.
//   - No bloquea el teclado ni roba el foco, y si la carga falla, quien la
//     llamo ensena su propio error con la pagina ya a la vista.
window.vtCargando = (function () {
  var ESPERA = 250;
  var MINIMO = 400;
  var RESCATE = 2000;

  var pendientes = 0;
  var capa = null;
  var temporizador = null;
  var desde = 0;
  var tapada = false;
  var reclamada = false;

  function raiz() {
    return document.documentElement;
  }

  function tapar() {
    if (tapada) return;
    tapada = true;
    raiz().classList.add('vt-cargando-pagina');
  }

  function destapar() {
    if (!tapada) return;
    tapada = false;
    raiz().classList.remove('vt-cargando-pagina');
  }

  function montar(texto) {
    capa = document.createElement('div');
    capa.className = 'vt-cargando';
    capa.setAttribute('role', 'status');
    capa.setAttribute('aria-live', 'polite');
    var rueda = document.createElement('div');
    rueda.className = 'vt-cargando__rueda';
    var letra = document.createElement('div');
    letra.className = 'vt-cargando__texto';
    letra.textContent = texto || 'Cargando';
    capa.appendChild(rueda);
    capa.appendChild(letra);
    document.body.appendChild(capa);
    // Dos cuadros: el primero monta el velo transparente y el segundo lanza
    // la transicion. En el mismo cuadro el navegador no la ve.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (capa) capa.classList.add('vt-cargando--visible');
      });
    });
    desde = Date.now();
  }

  // El velo se monta en el <body>, que en el <head> todavia no existe.
  function montarCuandoSePueda(texto) {
    if (document.body) montar(texto);
    else document.addEventListener('DOMContentLoaded', function () { montar(texto); });
  }

  function quitar() {
    destapar();
    if (!capa) return;
    var fuera = capa;
    capa = null;
    fuera.classList.remove('vt-cargando--visible');
    setTimeout(function () { fuera.remove(); }, 200);
  }

  function mostrar(texto) {
    pendientes += 1;
    if (pendientes > 1 || temporizador || capa) return;
    temporizador = setTimeout(function () {
      temporizador = null;
      if (pendientes > 0) montarCuandoSePueda(texto);
    }, ESPERA);
  }

  // Siempre en otra vuelta, y mirando de nuevo si queda algo pendiente: una
  // accion son varias llamadas seguidas (apuntar, pedir el partido, recargar) y
  // entre una y otra el contador pasa por cero. Quitandolo ahi, el velo
  // parpadeaba, o no salia nunca porque cada llamada estrenaba sus 250 ms.
  function ocultar() {
    pendientes = Math.max(0, pendientes - 1);
    if (pendientes > 0) return;
    var falta = capa ? Math.max(0, MINIMO - (Date.now() - desde)) : 0;
    setTimeout(quitarSiNadieEspera, falta);
  }

  function quitarSiNadieEspera() {
    if (pendientes > 0) return;
    clearTimeout(temporizador);
    temporizador = null;
    quitar();
  }

  // Envuelve una promesa: el velo se va tanto si sale bien como si falla.
  function mientras(tarea, texto) {
    mostrar(texto);
    return Promise.resolve().then(tarea).finally(ocultar);
  }

  // Una llamada al API, con las opciones de su `fetch`. `velo: false` la deja
  // sin velo (solo lo que nadie ha pedido); `velo: 'texto'` cambia el texto.
  // Lo que se guarda deja ademas su marca, que es lo que mira `alVolver`.
  function peticion(opciones, tarea) {
    var o = opciones || {};
    var guarda = Boolean(o.method) && o.method !== 'GET';
    var hecha = o.velo === false ? Promise.resolve().then(tarea)
      : mientras(tarea, o.velo || (guarda ? 'Un momento' : 'Cargando'));
    return guarda ? hecha.finally(marcarCambio) : hecha;
  }

  // Irse a otra pantalla despues de guardar, con el velo puesto hasta que
  // llegue: sin esto se volvia a ver el formulario ya enviado. Con
  // `reemplazar`, ese formulario no se queda en el historial. Si la pantalla
  // nueva no llega, el velo se va solo.
  function ir(url, reemplazar) {
    mostrar('Cargando');
    setTimeout(ocultar, 10000);
    if (reemplazar) location.replace(url);
    else location.href = url;
  }

  // Volver con el gesto o el boton del movil no carga la pantalla: el navegador
  // la saca de su memoria tal como estaba, con los datos de antes. Se pide otra
  // vez, tapada. La excepcion es un formulario a medio escribir cuando no se ha
  // guardado nada desde entonces: recargar lo borraria.
  var MARCA = 'vt-ultimo-cambio';
  var marcaAlIrse = null;
  var escribiendo = false;

  function marca() {
    try { return sessionStorage.getItem(MARCA); } catch (e) { return null; }
  }

  function marcarCambio() {
    try { sessionStorage.setItem(MARCA, String(Date.now())); } catch (e) { /* sin memoria de sesion */ }
  }

  function alVolver(ev) {
    if (!ev.persisted) return;
    if (escribiendo && marca() === marcaAlIrse) return;
    tapar();
    location.reload();
  }

  document.addEventListener('input', function (ev) {
    if (ev.target.closest && ev.target.closest('form')) escribiendo = true;
  });
  window.addEventListener('pagehide', function () { marcaAlIrse = marca(); });
  window.addEventListener('pageshow', alVolver);

  // La carga de arranque: el velo ya esta, solo hay que ponerle su texto y
  // esperar. Si la pagina llama a esto dos veces, la segunda es una carga
  // normal; solo la primera manda sobre la pagina tapada.
  function arranque(tarea, texto) {
    if (reclamada) return mientras(tarea, texto);
    reclamada = true;
    pendientes += 1;
    montarCuandoSePueda(texto);
    return Promise.resolve().then(tarea).finally(ocultar);
  }

  // Lo que se pinta donde iba el contenido cuando la carga falla: el motivo y
  // «Reintentar», que vuelve a llamar a `cargar`. El mismo en todas las
  // pantallas (catalogo_de_componentes.md); la app instalada no tiene boton de
  // recargar, asi que «recarga la pagina» no era una salida.
  //
  // `error` es un texto, un Error de vtApi o la respuesta de vtPartido.llamar.
  // Si el servidor contesto que no (4xx: no existe, no es tuyo), pedir lo
  // mismo daria lo mismo: sale el motivo solo.
  function fallo(caja, error, cargar) {
    var texto = typeof error === 'string' ? error : error.message || error.mensaje;
    var status = Number(error.status) || 0;
    var fila = document.createElement('div');
    fila.className = 'vt-fallo';
    var motivo = document.createElement('p');
    motivo.className = 'vt-estado';
    motivo.setAttribute('role', 'status');
    motivo.textContent = texto;
    fila.appendChild(motivo);
    if (cargar && !(status >= 400 && status < 500)) {
      var boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'vt-btn vt-btn--ghost vt-btn--sm';
      boton.textContent = 'Reintentar';
      boton.addEventListener('click', function () {
        boton.disabled = true;
        mientras(function () { return cargar(); }, 'Cargando').finally(function () { boton.disabled = false; });
      });
      fila.appendChild(boton);
    }
    caja.replaceChildren(fila);
  }

  // Lo mismo para un formulario que necesita datos antes de poder usarse (la
  // lista de jugadores, el partido que se edita): si `cargar` lanza, el
  // formulario se esconde y en su sitio sale el fallo; al reintentar con
  // exito, vuelve. A medio cargar no se deja: guardaria otra cosa.
  function formulario(form, cargar) {
    var caja = null;
    function intentar() {
      return Promise.resolve().then(cargar).then(function () {
        form.hidden = false;
        if (caja) caja.hidden = true;
      }, function (error) {
        if (!caja) {
          caja = document.createElement('div');
          if (!form.closest('.vt-card')) caja.className = 'vt-card';
          form.before(caja);
        }
        form.hidden = true;
        caja.hidden = false;
        fallo(caja, error, intentar);
      });
    }
    return intentar();
  }

  tapar();
  // Red de seguridad: si la pagina incluye el fichero y no llama a `arranque`
  // —o se rompe antes de llegar—, la pagina se destapa sola. Nunca se queda
  // en blanco por culpa de esto.
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () { if (!reclamada) destapar(); }, RESCATE);
  });

  // Una foto que se pide aparte de su ficha. `pedirla` devuelve la direccion;
  // si falla, en su sitio sale el motivo con «Reintentar».
  function imagen(img, pedirla, texto) {
    var caja = null;
    function intentar() {
      return Promise.resolve().then(pedirla).then(function (src) {
        img.src = src;
        img.hidden = false;
        if (caja) caja.hidden = true;
      }, function () {
        if (!caja) {
          caja = document.createElement('div');
          img.after(caja);
        }
        img.hidden = true;
        caja.hidden = false;
        fallo(caja, texto, intentar);
      });
    }
    return intentar();
  }

  return { mostrar: mostrar, ocultar: ocultar, mientras: mientras, peticion: peticion, ir: ir, arranque: arranque, fallo: fallo, formulario: formulario, imagen: imagen };
})();
