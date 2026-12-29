// Avisos push en el movil: lo que sale en la pestana Avisos, con la app cerrada.
//
// Lo carga auth-client.js solo cuando hay sesion, asi que las 18 paginas lo
// tienen sin tocar sus <head>. Hace tres cosas:
//   - Mientras no esten activos, pregunta al abrir. Solo deja de recordarlo
//     si la cuenta lo pide expresamente; queda siempre la pestana Avisos.
//   - Si ya los acepto, vuelve a mandar la suscripcion al servidor en cada
//     carga (puede haber cerrado sesion, o el navegador haberla renovado).
//   - window.vtPush: lo usan la lista de avisos (auth-client.js) y cerrar sesion
//     (cuenta.html).
//
// El permiso se pide SIEMPRE desde un clic: iOS lo exige, y Chrome bloquea a
// las webs que lo piden al cargar. En iPhone, ademas, solo hay push con la app
// instalada en la pantalla de inicio. Detalle: ai_context/avisos_push.md
(function () {
  var soporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var instalada = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

  function api(action, cuerpo) {
    var opciones = cuerpo
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }
      : { headers: { accept: 'application/json' } };
    return fetch('/api/push?action=' + action, opciones)
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  // La clave publica VAPID llega en base64url; pushManager la quiere en bytes.
  function bytes(base64url) {
    var b64 = (base64url + '==='.slice((base64url.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(b64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  // Null si el servidor no tiene claves: entonces no se ofrece nada. Undefined
  // si no contesto: hasta el 2026-12-28 un corte de red salia como «faltan las
  // claves en Vercel».
  function pedirClave() {
    return api('clave').then(function (j) { return j ? j.clave || null : undefined; });
  }
  var clave = pedirClave();

  // 'activo', 'pendiente' (se puede pedir), 'bloqueado' (dijo que no en el
  // navegador), 'instalar' (iPhone sin instalar), 'sinClaves' (el servidor no
  // tiene VAPID: solo se lo dice a los administradores), 'sinRespuesta' (no se
  // pudo preguntar) o null.
  function estadoInicial(k) {
    if (k === null) return 'sinClaves';
    if (!soporta) return esIOS && !instalada ? 'instalar' : 'noSoportado';
    if (k === undefined) return 'sinRespuesta';
    if (Notification.permission === 'denied') return 'bloqueado';
    return Notification.permission === 'granted' ? 'comprobando' : 'pendiente';
  }
  var estado = clave.then(estadoInicial);

  // Con el permiso dado, si este dispositivo esta registrado y verificado.
  function comprobar() {
    return suscribir(false).then(function (j) {
      return j && j.ok ? (j.verificado ? 'activo' : 'sinProbar') : 'fallo';
    });
  }

  function volverAPreguntar() {
    clave = pedirClave();
    estado = clave.then(estadoInicial).then(function (e) { return e === 'comprobando' ? comprobar() : e; });
    return estado;
  }

  // La suscripcion que ya tiene el navegador puede estar firmada con otra
  // clave VAPID (el servidor cambio de par, o la creo otro despliegue): el
  // servicio de push rechaza cada aviso con un 403 y aqui no se ve nada.
  // Reusarla sin mirar dejaria el movil mudo para siempre.
  function mismaClave(s, clavePublica) {
    var actual = (s.options || {}).applicationServerKey;
    // Safari instalado puede ocultarla. Ausencia no demuestra que sea otra:
    // la prueba del servidor renovara si Apple responde VapidPkHashMismatch.
    if (!actual) return true;
    var mia = bytes(clavePublica);
    var suya = new Uint8Array(actual);
    if (mia.length !== suya.length) return false;
    for (var i = 0; i < mia.length; i++) if (mia[i] !== suya[i]) return false;
    return true;
  }

  // Darse de baja antes de rehacerla: el navegador no deja tener dos.
  function renovar(reg, s, clavePublica, forzar) {
    if (!forzar && s && mismaClave(s, clavePublica)) return Promise.resolve(s);
    var endpointAnterior = s && s.endpoint;
    return (s ? s.unsubscribe().catch(function () { return null; }) : Promise.resolve(null))
      .then(function () {
        return endpointAnterior ? api('baja', { endpoint: endpointAnterior }) : null;
      })
      .then(function () {
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clavePublica) });
      });
  }

  // De una en una. Al conceder el permiso lo piden a la vez el boton y el
  // `onchange` del permiso (refrescarPermiso), y salian dos suscripciones: la
  // segunda anula la primera. Si la prueba iba a la anulada, FCM contestaba
  // 201 y no llegaba nada. Detalle: ai_context/avisos_push.md
  // El limite es para que una que no conteste nunca no bloquee «Reintentar».
  var suscribiendo = null;
  function suscribir(forzar) {
    if (suscribiendo && !forzar) return suscribiendo;
    var esta = Promise.resolve(suscribiendo).then(function () {
      return Promise.race([
        hacerSuscripcion(forzar),
        new Promise(function (ok) { setTimeout(function () { ok(null); }, 30000); })
      ]);
    });
    suscribiendo = esta;
    esta.then(function () { if (suscribiendo === esta) suscribiendo = null; });
    return esta;
  }

  function hacerSuscripcion(forzar) {
    return Promise.all([navigator.serviceWorker.ready, clave]).then(function (r) {
      var reg = r[0];
      return reg.pushManager.getSubscription().then(function (s) {
        return renovar(reg, s, r[1], Boolean(forzar));
      });
    }).then(function (s) {
      return api('suscribir', s.toJSON());
    }).catch(function (err) {
      console.warn('No se pudieron activar los avisos:', err);
      return null;
    });
  }

  // Mientras se activa, del cambio de permiso ya se ocupa esto y
  // refrescarPermiso no hace nada.
  var activando = 0;
  function activar(forzar, actualizar) {
    activando++;
    var fin = function () { activando--; };
    var hecho = pedirPermisoYProbar(forzar, actualizar);
    hecho.then(fin, fin);
    return hecho;
  }

  // Chrome y Edge pueden preguntar en modo discreto: solo una campana en la
  // barra de direcciones. Sin decirlo parecia que la app se quedaba colgada;
  // al recargar cuenta como ignorada, y tras varias el navegador bloquea la web.
  function pedirPermiso(actualizar) {
    if (Notification.permission === 'default') actualizar(ESPERANDO_PERMISO);
    return Notification.requestPermission().then(function () {
      // El permiso de verdad, no la respuesta: si se concede desde el candado
      // con la pregunta abierta, Edge contesta 'default' con el permiso dado.
      var p = Notification.permission;
      if (p === 'granted') actualizar('Registrando este dispositivo…');
      return p;
    });
  }

  function pedirPermisoYProbar(forzar, actualizar) {
    return pedirPermiso(actualizar || function () {}).then(function (p) {
      if (p !== 'granted') {
        estado = Promise.resolve(p === 'denied' ? 'bloqueado' : 'pendiente');
        return false;
      }
      estado = Promise.resolve('comprobando');
      return suscribir(forzar).then(function (j) {
        if (!j || !j.ok) {
          estado = Promise.resolve('fallo');
          return false;
        }
        if (j.verificado) {
          estado = Promise.resolve('activo');
          return true;
        }
        estado = Promise.resolve('sinProbar');
        return mandarPrueba(actualizar || function () {}, false).then(function (prueba) {
          var ok = pruebaMostrada(prueba);
          estado = Promise.resolve(ok ? 'activo' : 'falloEntrega');
          return ok;
        });
      });
    });
  }

  // Cerrar sesion: este dispositivo deja de recibir los avisos de esa cuenta.
  function baja() {
    if (!soporta) return Promise.resolve();
    return navigator.serviceWorker.getRegistration()
      .then(function (reg) { return reg && reg.pushManager.getSubscription(); })
      .then(function (s) {
        if (!s) return null;
        return api('baja', { endpoint: s.endpoint }).then(function () { return s.unsubscribe(); });
      })
      .catch(function () { return null; });
  }

  // 'activo' tambien se dice: sin esa linea, avisos activos y un servidor sin
  // claves dejaban la lista igual y no se distinguian.
  var TEXTOS = {
    activo: 'Avisos activados en este dispositivo.',
    comprobando: 'Comprobando avisos en este dispositivo…',
    fallo: 'El permiso está activo, pero no se pudo registrar este dispositivo. Reintentar.',
    sinProbar: 'El dispositivo está registrado, pero falta comprobar que recibe avisos. Probar ahora.',
    falloEntrega: 'El servicio aceptó la prueba, pero este dispositivo no confirmó que la mostrara. Revisar y reintentar.',
    pendiente: 'Activar avisos en este dispositivo',
    instalar: 'Para recibir avisos en el iPhone, instala la app: Compartir → «Añadir a pantalla de inicio».',
    noSoportado: 'Este navegador no admite avisos push. Los avisos siguen disponibles en la pestaña Avisos.',
    bloqueado: 'Los avisos están bloqueados en este navegador. Actívalos en sus ajustes para esta web.',
    sinRespuesta: 'No se pudo comprobar si este dispositivo tiene los avisos activados. Reintentar.',
    sinClaves: 'Avisos al móvil sin configurar: faltan VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY en Vercel.'
  };

  // Lo que se dice cuando el intento acaba sin permiso: una linea, porque no
  // hay nada mas que la web pueda hacer. El boton se queda vivo, que el
  // permiso puede cambiar en los ajustes sin salir de la pantalla.
  // En un ordenador no hay «ajustes del móvil»: se permite en el navegador.
  var esMovil = esIOS || /Android|Mobi/i.test(navigator.userAgent);
  var SIGUE_BLOQUEADO = esMovil
    ? 'Sigue bloqueado. Permítelo en los ajustes de notificaciones del móvil y vuelve a pulsar.'
    : instalada
      ? 'Sigue bloqueado. Permite las notificaciones de esta web en los ajustes del navegador y vuelve a pulsar.'
      : 'Sigue bloqueado. Pulsa el candado de la barra de direcciones, permite las notificaciones y vuelve a pulsar.';
  var ESPERANDO_PERMISO = esMovil || instalada
    ? 'Pulsa «Permitir» en la pregunta del navegador.'
    : 'Pulsa «Permitir» en la pregunta del navegador. Si no la ves, pulsa la campana de la barra de direcciones.';
  var SIN_RESPUESTA = 'La pregunta del navegador se cerró sin contestar. Vuelve a pulsar y elige «Permitir».';

  function siguePermisoDenegado() {
    return soporta && Notification.permission === 'denied';
  }

  function nombreServicio(host) {
    return String(host || '?').split('.').slice(-3).join('.');
  }

  function estadoDispositivo(d) {
    var nombre = nombreServicio(d.servicio);
    if (d.pulsado) return nombre + ': pulsado';
    if (d.mostrado) return nombre + ': mostrado por el navegador';
    if (d.recibido) return nombre + ': recibido por el navegador';
    if (d.estado >= 200 && d.estado < 300) return nombre + ': aceptado por el servicio (' + d.estado + ')';
    return nombre + ': rechazado (' + (d.estado || 'sin respuesta') + ')';
  }

  function resumenPrueba(j) {
    if (!j || !j.ok) return j && j.error === 'sin_claves' ? 'El servidor no tiene claves.' : 'No se pudo probar.';
    var dispositivos = j.dispositivos || [];
    if (!dispositivos.length) return 'Ningún dispositivo suscrito.';
    return dispositivos.map(estadoDispositivo).join(' · ');
  }

  function pruebaMostrada(j) {
    return Boolean(j && j.dispositivos && j.dispositivos.some(function (d) { return d.mostrado; }));
  }

  function pruebaPendiente(j) {
    return Boolean(j && j.dispositivos && j.dispositivos.some(function (d) {
      return d.estado >= 200 && d.estado < 300 && !d.mostrado;
    }));
  }

  function seguirPrueba(testId, actualizar, intentos) {
    return api('estado&id=' + encodeURIComponent(testId)).then(function (j) {
      actualizar(resumenPrueba(j));
      if (pruebaPendiente(j) && intentos < 25) {
        return new Promise(function (resolve) { setTimeout(resolve, 2000); })
          .then(function () { return seguirPrueba(testId, actualizar, intentos + 1); });
      }
      return j;
    });
  }

  function pruebaCaducada(j) {
    var d = j && j.dispositivos && j.dispositivos[0];
    var error = String(d && d.error || '');
    return d && (d.estado === 404 || d.estado === 410 ||
      /VapidPkHashMismatch|VAPID credentials/i.test(error));
  }

  function prepararPrueba(forzar) {
    return suscribir(forzar).then(function (j) {
      if (!j || !j.ok) return null;
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription();
      });
    });
  }

  function mandarPrueba(actualizar, reparado) {
    return prepararPrueba(reparado).then(function (s) {
      if (!s) return null;
      return api('probar', { endpoint: s.endpoint });
    }).then(function (j) {
      if (!reparado && pruebaCaducada(j)) {
        actualizar('Renovando la suscripción caducada…');
        return mandarPrueba(actualizar, true);
      }
      actualizar(resumenPrueba(j));
      if (j && j.ok && j.testId) return seguirPrueba(j.testId, actualizar, 0);
      return j;
    });
  }

  // «Probar», arriba a la derecha de la tarjeta, al lado de «Limpiar». Lo que
  // cuenta la prueba va a `actualizar`, que escribe en la linea de estado de
  // la lista: antes lo escribia en su propia etiqueta y el boton se quedaba
  // con el resumen puesto, sin forma de volver a pulsarlo a sabiendas.
  function botonProbar(actualizar) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'vt-btn vt-btn--sm vt-btn--quiet vt-avisos__accion vt-avisos__accion--probar';
    b.textContent = 'Probar';
    b.title = 'Manda un aviso de prueba a este dispositivo';
    b.addEventListener('click', function () {
      b.disabled = true;
      actualizar('Mandando aviso de prueba…');
      mandarPrueba(actualizar, false).then(function (j) {
        estado = Promise.resolve(pruebaMostrada(j) ? 'activo' : 'falloEntrega');
        b.disabled = false;
        b.title = 'Pulsa para repetir la prueba';
      });
    });
    return b;
  }

  // El bloque de arriba de la lista de avisos. Se repinta entero cada vez: la
  // lista se borra entera al rellenarse. Sin claves en el servidor no
  // salia nada, igual que con todo bien, y no habia forma de saberlo
  // (2026-10-18): ahora se lo dice a quien puede arreglarlo.
  function pintarEnLista(panel) {
    Promise.all([estado, window.vtMe]).then(function (r) {
      var e = r[0];
      Array.prototype.forEach.call(panel.querySelectorAll('.vt-avisos__push'), function (v) { v.remove(); });
      // «Probar» no vive en la lista: esta en la cabecera de la tarjeta, que
      // es hermana de la lista, no suya.
      var acciones = panel.parentNode && panel.parentNode.querySelector('.vt-avisos__acciones');
      var probar = acciones && acciones.querySelector('.vt-avisos__accion--probar');
      if (probar) probar.remove();
      if (e === 'sinClaves' && !(r[1] && r[1].role === 'admin')) return;
      if (!TEXTOS[e]) return;
      var interactivo = e === 'pendiente' || e === 'fallo' || e === 'sinProbar' ||
        e === 'falloEntrega' || e === 'bloqueado' || e === 'sinRespuesta';
      var el = document.createElement(interactivo ? 'button' : 'div');
      el.className = 'vt-avisos__item vt-avisos__push';
      el.textContent = TEXTOS[e];
      if (interactivo) {
        el.type = 'button';
        el.addEventListener('click', function () {
          if (e === 'sinRespuesta') {
            el.textContent = TEXTOS.comprobando;
            volverAPreguntar().then(function () { pintarEnLista(panel); });
            return;
          }
          activar(e === 'fallo' || e === 'falloEntrega', function (texto) {
            el.textContent = texto;
          }).then(function (ok) {
            // Repintar borraria la respuesta y dejaria la fila como estaba,
            // que es lo que hacia parecer que pulsarla no hacia nada.
            if (!ok && siguePermisoDenegado()) el.textContent = SIGUE_BLOQUEADO;
            else pintarEnLista(panel);
          });
        });
      }
      panel.insertBefore(el, panel.firstChild);
      // A la izquierda de «Limpiar», que auth-client.js ya habra anadido.
      if (e === 'activo' && acciones) {
        acciones.insertBefore(botonProbar(function (texto) { el.textContent = texto; }), acciones.firstChild);
      }
    });
  }

  // El permiso se concede fuera de la web, en los ajustes del sistema, y al
  // volver a la app no hay recarga: `estado` se calcula una sola vez al abrir,
  // asi que la tarjeta seguia diciendo «bloqueados» con el permiso ya
  // concedido. Le paso el 2026-11-02 al movil de Adrian: el permiso estaba
  // dado y la pantalla decia que no.
  function refrescarPermiso() {
    if (!soporta || activando) return Promise.resolve();
    return estado.then(function (e) {
      if (activando) return;
      if (e === 'sinClaves' || e === 'noSoportado' || e === 'instalar' || e === 'sinRespuesta') return;
      var p = Notification.permission;
      if (p === 'denied') {
        if (e !== 'bloqueado') { estado = Promise.resolve('bloqueado'); repintarTarjeta(); }
        return;
      }
      if (p === 'default') {
        if (e !== 'pendiente') { estado = Promise.resolve('pendiente'); repintarTarjeta(); }
        return;
      }
      // Concedido. Solo se actua viniendo de no tenerlo: en los demas estados
      // ya hay una suscripcion hecha y repetirla en cada vuelta a la pantalla
      // mandaria una prueba detras de otra.
      if (e !== 'bloqueado' && e !== 'pendiente') return;
      estado = Promise.resolve('comprobando');
      repintarTarjeta();
      return comprobar().then(function (siguiente) {
        estado = Promise.resolve(siguiente);
        repintarTarjeta();
      });
    });
  }

  function repintarTarjeta() {
    var p = document.querySelector('#vtAvisos .vt-avisos__estado');
    if (p) pintarEnLista(p);
  }

  if (soporta) {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'notifications' })
        .then(function (st) { st.onchange = function () { refrescarPermiso(); }; })
        .catch(function () { /* Safari viejo no lo consulta */ });
    }
    // La red de seguridad: volver de los ajustes del sistema a la app pasa
    // siempre por aqui, aunque el navegador no avise del cambio de permiso.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refrescarPermiso();
    });
  }

  window.vtPush = { activar: activar, baja: baja, pintarEnLista: pintarEnLista };

  var panel = document.querySelector('#vtAvisos .vt-avisos__estado');
  if (panel) pintarEnLista(panel);

  window.vtMe.then(function (user) {
    if (!user) return;
    estado.then(function (e) {
      if (e === 'comprobando') {
        comprobar().then(function (siguiente) {
          estado = Promise.resolve(siguiente);
          if (panel) pintarEnLista(panel);
          if (siguiente === 'sinProbar' || siguiente === 'fallo') preguntarAlAbrir(user, siguiente);
        });
      }
      else if (e === 'pendiente' || e === 'instalar' || e === 'sinProbar' || e === 'bloqueado') preguntarAlAbrir(user, e);
    });
  });

  // --- La pregunta al abrir mientras no esten activos -------------------

  function noRecordar(user) {
    try { return localStorage.getItem('vt-push-no-recordar-v3:' + user.email) === '1'; } catch (e) { return false; }
  }

  function guardarNoRecordar(user) {
    try { localStorage.setItem('vt-push-no-recordar-v3:' + user.email, '1'); } catch (e) { /* sin almacenamiento */ }
  }

  function preguntadoEnEstaApertura(user) {
    try { return sessionStorage.getItem('vt-push-preguntado:' + user.email) === '1'; } catch (e) { return false; }
  }

  function marcarEstaApertura(user) {
    try { sessionStorage.setItem('vt-push-preguntado:' + user.email, '1'); } catch (e) { /* sin almacenamiento */ }
  }

  // En estas se esta entrando o dandose de alta: no es el momento.
  function paginaDeEntrada() {
    return /^\/(cuenta|inscripcion|group-normativa)(\.html)?$/.test(location.pathname);
  }

  // Despues de la pantalla de bienvenida (splash.js), que tapa la pagina.
  function trasSplash(hacer) {
    var raiz = document.documentElement;
    if (!raiz.classList.contains('vt-splash')) return hacer();
    var obs = new MutationObserver(function () {
      if (raiz.classList.contains('vt-splash')) return;
      obs.disconnect();
      hacer();
    });
    obs.observe(raiz, { attributes: true, attributeFilter: ['class'] });
  }

  function preguntarAlAbrir(user, e) {
    if (noRecordar(user) || preguntadoEnEstaApertura(user) || paginaDeEntrada()) return;
    marcarEstaApertura(user);
    trasSplash(function () { mostrarDialogo(user, e); });
  }

  // Sin permiso, denegado o sin contestar, los botones vuelven a quedar vivos:
  // puede concederse en los ajustes sin cerrar esto, y entonces «Activar
  // avisos» ya funciona. En los demas casos el intento termina y sólo queda
  // cerrar.
  function finDelIntento(cuadro, botones, sinPermiso) {
    if (!cuadro.fila.isConnected) return;
    if (sinPermiso) {
      botones.forEach(function (b) { b.disabled = false; });
      botones[botones.length - 1].focus();
      return;
    }
    var cerrar = window.vtDialogo.boton('vt-btn', 'Cerrar', cuadro.cerrar);
    cuadro.fila.replaceChildren(cerrar);
    cerrar.focus();
  }

  function textoDeInvitacion(e) {
    return e === 'instalar'
      ? 'Para recibir avisos en el iPhone, primero instala la app: pulsa Compartir y luego «Añadir a pantalla de inicio». Ábrela desde el icono para activar los avisos.'
      : e === 'bloqueado'
        ? 'Los avisos están bloqueados en este dispositivo. Actívalos en los ajustes de notificaciones del navegador o del teléfono; también verás el estado y las instrucciones en la pestaña Avisos.'
      : e === 'sinProbar'
        ? 'El permiso ya está concedido. Enviaremos una prueba y sólo daremos los avisos por activados cuando este dispositivo confirme que la mostró.'
        : 'Te llegará un aviso con lo mismo que la pestaña Avisos: partidos para valorar, resultados que alguien ha editado… Después enviaremos una prueba para confirmar que funciona.';
  }

  async function probarEnDialogo(cuadro, botones, recordarDecision) {
    recordarDecision();
    botones.forEach(function (b) { b.disabled = true; });
    var ok = await activar(false, function (mensaje) { cuadro.mensaje.textContent = mensaje; }).catch(function () {
      estado = Promise.resolve('fallo');
      return false;
    });
    var denegado = siguePermisoDenegado();
    var sinContestar = Notification.permission === 'default';
    cuadro.mensaje.textContent = ok
      ? 'Listo. Este dispositivo recibió y mostró el aviso de prueba.'
      : denegado
        ? SIGUE_BLOQUEADO
        : sinContestar
          ? SIN_RESPUESTA
          : 'No pudimos confirmar la entrega. Revisa los permisos de notificación y que el sistema permita al navegador trabajar en segundo plano; después vuelve a intentarlo desde la pestaña Avisos.';
    finDelIntento(cuadro, botones, denegado || sinContestar);
    repintarTarjeta();
  }

  function mostrarDialogo(user, e) {
    var dialogo = window.vtDialogo;
    var opcion = document.createElement('label');
    opcion.className = 'vt-casilla vt-mt-md';
    var noVolver = document.createElement('input');
    noVolver.type = 'checkbox';
    opcion.appendChild(noVolver);
    opcion.appendChild(document.createTextNode('No volver a recordármelo en este dispositivo'));
    var recordarDecision = function () { if (noVolver.checked) guardarNoRecordar(user); };
    var instalar = e === 'instalar';
    var cerrar = function () { cuadro.cerrar(); };
    var botones = [dialogo.boton(instalar ? 'vt-btn' : 'vt-btn vt-btn--quiet', instalar ? 'Entendido' : 'Ahora no', cerrar)];
    if (!instalar) {
      botones.push(dialogo.boton('vt-btn', e === 'sinProbar' ? 'Comprobar avisos' : 'Activar avisos', function () {
        probarEnDialogo(cuadro, botones, recordarDecision);
      }));
    }
    var cuadro = dialogo.montar({
      titulo: '¿Te avisamos en el móvil?', texto: textoDeInvitacion(e), contenido: [opcion],
      botones: botones, alCerrar: recordarDecision, estadoVivo: true
    });
  }
})();
