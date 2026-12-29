// Quien eres, para las paginas que lo preguntan.
//
// Vive en un fichero propio y no en linea dentro de index.html a proposito:
// tools/code-size-baseline.json tiene index.html clavado en 813 lineas de
// JavaScript y el trinquete solo deja encoger, asi que una sola linea en
// linea alli rompe `npm run check`. Un <script src> no se mide.
//
// La cookie es HttpOnly, asi que el navegador no puede leerla: la unica forma
// de saber quien eres es preguntarselo al API. Se pregunta UNA vez por carga y
// se reparte la promesa; con Neon en Frankfurt y arranques en frio, cada
// pregunta de mas se nota.
//
// Detalle: ai_context/cuentas_y_sesiones.md
(function () {
  // La contrasena que el alta recuerda (cuenta.html, guardarContrasena) caduca
  // a los 30 minutos; aqui se borra caducada en cualquier pagina, no solo si
  // se vuelve a /cuenta.
  try {
    var c = JSON.parse(localStorage.getItem('vt-alta-contrasena') || 'null');
    if (c && !(c.hasta > Date.now())) localStorage.removeItem('vt-alta-contrasena');
  } catch (e) { /* sin almacenamiento no hay nada que borrar */ }

  window.vtMe = fetch('/api/auth?action=me', { headers: { accept: 'application/json' } })
    .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then(function (j) { return (j && j.user) || null; })
    // Sin red, o con el servidor caido, no se sabe quien eres. No es lo mismo
    // que no tener sesion, que contesta 200 y {user: null}: hasta el
    // 2026-12-28 se confundian y /cuenta pedia entrar a quien ya estaba dentro.
    .catch(function () { window.vtMeFallo = true; return null; });

  // Pone tu nombre en un <select> de jugadores. Se llama DESPUES de rellenarlo:
  // loadNames() es asincrona y hace sel.innerHTML = '', asi que cualquier valor
  // puesto antes se pierde.
  //
  // Si tu jugador esta dado de baja no sale en la lista, y asignar un valor que
  // no existe deja el <select> en cadena vacia sin dar error: el envio fallaria
  // despues con "missing data" y nadie sabria por que. Por eso se comprueba.
  window.vtPreseleccionarJugador = function (select) {
    return window.vtMe.then(function (user) {
      if (!user || !user.playerName) return false;
      var el = typeof select === 'string' ? document.getElementById(select) : select;
      if (!el) return false;
      var existe = Array.prototype.some.call(el.options, function (o) {
        return o.value === user.playerName;
      });
      if (!existe) return false;
      el.value = user.playerName;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    });
  };

  // Sin sesion no se ve nada: desde el 2026-10-16 la app entera esta detras de
  // /cuenta.
  //
  // Esto es comodidad, NO seguridad. El HTML es estatico y cualquiera puede
  // descargarlo; lo que de verdad cierra la app es que read.js, write.js y
  // league-admin.js responden 401 sin cookie, asi que la pagina llegaria vacia
  // de todos modos. Esto solo evita que alguien se quede mirando tablas en
  // blanco sin saber por que.
  function exigirEntrar(user) {
    if (user) return;
    var donde = location.pathname;
    if (donde === '/cuenta' || donde === '/cuenta.html') return;
    // La normativa se lee ANTES de registrarse: el alta pide aceptarla. No
    // carga datos del API, asi que no ensena nada del grupo.
    if (donde === '/group-normativa' || donde === '/group-normativa.html') return;
    // El formulario de inscripcion tambien: se rellena antes de tener cuenta.
    if (donde === '/inscripcion' || donde === '/inscripcion.html') return;
    // El enlace para invitados de un amistoso: se apunta quien no tiene cuenta.
    if (donde === '/amistoso') return;
    // Con `fallo=1`, /cuenta vuelve a preguntar y, si hay sesion, trae de vuelta.
    location.replace('/cuenta?volver=' + encodeURIComponent(donde + location.search) + (window.vtMeFallo ? '&fallo=1' : ''));
  }

  // Tus avisos: solo en las paginas que tengan #vtAvisos (hoy /tablon), y solo
  // con sesion. Todo con textContent: los avisos llevan nombres que escribio
  // quien se registro.
  function enlaceDeAviso(enlace) {
    var destino = new URL(enlace || '/cuenta', location.origin);
    if (destino.origin !== location.origin) return destino.href;
    var esPestana = Array.from(document.querySelectorAll('.vt-nav__item')).some(function (a) {
      return a.pathname === destino.pathname;
    });
    if (!esPestana && destino.pathname !== location.pathname) destino.searchParams.set('volver', location.pathname);
    return destino.href;
  }

  function filaDeAviso(it) {
    var a = document.createElement('a');
    a.className = 'vt-avisos__item';
    a.href = enlaceDeAviso(it.enlace);
    a.textContent = it.texto;
    if (it.id && it.marcarVisto !== false) {
      a.addEventListener('click', function () {
        navigator.sendBeacon('/api/avisos?action=visto&id=' + encodeURIComponent(it.id));
      });
    }
    return a;
  }

  function pintarGrupo(panel, items, seccion, titulo) {
    if (!items.length) return;
    var grupo = document.createElement('section');
    grupo.className = 'vt-avisos__grupo vt-avisos__grupo--' + seccion;
    var cabecera = document.createElement('h5');
    cabecera.className = 'vt-avisos__titulo';
    cabecera.textContent = titulo;
    grupo.appendChild(cabecera);
    items.forEach(function (it) { grupo.appendChild(filaDeAviso(it)); });
    panel.appendChild(grupo);
  }

  function pintarAvisos(caja, items, recargar) {
    var panel = caja.querySelector('.vt-avisos__lista');
    caja.hidden = false;
    panel.textContent = '';
    if (!items.length) {
      var vacio = document.createElement('div');
      vacio.className = 'vt-vacio';
      vacio.textContent = 'No tienes avisos.';
      panel.appendChild(vacio);
    }
    var otros = items.filter(function (it) { return !it.seccion || it.seccion === 'otros'; });
    pintarGrupo(panel, items.filter(function (it) { return it.seccion === 'ahora'; }), 'ahora', 'Ahora');
    pintarGrupo(panel, items.filter(function (it) { return it.seccion === 'pendientes'; }), 'pendientes', 'Pendientes');
    pintarGrupo(panel, otros, 'otros', 'Otros avisos');
    // «Limpiar», arriba a la derecha de la tarjeta. Se repinta entera cada
    // vez, asi que primero se quita el de la vuelta anterior.
    var acciones = caja.querySelector('.vt-avisos__acciones');
    if (acciones) {
      var viejo = acciones.querySelector('.vt-avisos__accion--limpiar');
      if (viejo) viejo.remove();
      if (otros.length) acciones.appendChild(botonLimpiar(recargar));
    }
  }

  // El badge del icono de la app instalada (Badging API). Dice exactamente lo
  // mismo que la pestana Avisos: el icono de la pantalla de inicio no puede
  // contar una cosa y la barra de abajo otra.
  //
  // Donde no existe —Firefox, y Safari fuera de la app instalada— no se hace
  // nada y queda el numero de la pestana. El navegador tambien puede negarse
  // si la app no esta instalada: eso no es un error.
  function pintarBadgeDelIcono(cuantos) {
    if (!navigator.setAppBadge) return;
    var hecho = cuantos > 0 ? navigator.setAppBadge(cuantos) : navigator.clearAppBadge();
    if (hecho && hecho.catch) hecho.catch(function () { /* el sistema no lo admite */ });
  }

  // El numero de la pestana «Avisos» de la barra de abajo, en las veinte
  // paginas, y el badge del icono de la app. Cuentan lo mismo que la lista de
  // /tablon, que es a donde lleva esa pestana: el numero y su destino son la
  // misma cosa.
  // El numero de una pestana de la barra. Se busca POR SU `href` y no con
  // `querySelector('.vt-nav__num')` a secas, que cogia el primero del
  // documento: desde que hay dos pestanas con numero, el de «Partidos»
  // habria ido a parar a «Avisos».
  function pintarNumeroDe(ruta, cuantos, etiqueta) {
    var num = document.querySelector('.vt-nav__item[href="' + ruta + '"] .vt-nav__num');
    if (!num) return;
    num.textContent = cuantos > 9 ? '9+' : String(cuantos);
    num.hidden = cuantos === 0;
    // El «1» suelto no lo lee un lector de pantalla: la pestana lo dice.
    var item = num.parentNode.parentNode;
    if (cuantos) item.setAttribute('aria-label', etiqueta(cuantos));
    else item.removeAttribute('aria-label');
  }

  // El badge del icono de la app sigue contando SOLO avisos: es el mismo dato
  // que ensena /tablon, y un contador paralelo seria un numero que no se
  // puede contrastar contra nada.
  function pintarNumero(items, partidosSemana) {
    pintarBadgeDelIcono(items.length);
    pintarNumeroDe('/tablon', items.length, function (n) { return 'Avisos, ' + n; });
    // Lo que cuenta la pestana «Partidos»: partidos en los que tienes plaza,
    // aun no jugados, de ahora al domingo. Lo calcula el servidor
    // (api/_partidos-lista.js); aqui no se cuenta nada.
    pintarNumeroDe('/partidos', partidosSemana || 0, function (n) {
      return 'Partidos, ' + n + ' esta semana';
    });
  }

  // El servidor decide qué avisos informativos se pueden descartar.
  function botonLimpiar(recargar) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'vt-btn vt-btn--sm vt-btn--quiet vt-avisos__accion vt-avisos__accion--limpiar';
    b.textContent = 'Limpiar otros';
    b.addEventListener('click', function () {
      b.disabled = true;
      window.vtCargando.mientras(function () {
        return fetch('/api/auth?action=clearNotifications', { method: 'POST', headers: { accept: 'application/json' } })
          .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return recargar(); });
      }, 'Un momento')
        .catch(function () {
          if (window.vtDialogo) window.vtDialogo.avisar('No se pudieron limpiar los avisos. Inténtalo otra vez.');
        })
        .then(function () { b.disabled = false; });
    });
    return b;
  }

  // Los avisos push solo tienen sentido con sesion. Se carga desde aqui para
  // no tocar el <head> de las 18 paginas.
  function cargarPush(user) {
    if (!user) return;
    function cargarAvisos() {
      var avisos = document.createElement('script');
      avisos.src = '/front/comun/avisos-push.js';
      document.head.appendChild(avisos);
    }
    if (window.vtDialogo) return cargarAvisos();
    var dialogo = document.createElement('script');
    dialogo.src = '/front/comun/vt-dialogo.js';
    dialogo.addEventListener('load', cargarAvisos, { once: true });
    document.head.appendChild(dialogo);
  }

  // Una sola peticion para las dos cosas: la lista, donde haya un #vtAvisos, y
  // el numero de la pestana, que esta en las veinte paginas. Si falla no se
  // toca nada de lo pintado: ni el numero ni la lista. «No tienes avisos»
  // solo se dice si el servidor lo ha dicho; sin lista aun, sale el fallo con
  // «Reintentar».
  var cargaAvisos = 0;
  var relojAvisos;
  var huellaAvisos;

  function actualizarBandeja(caja, items, actualizarEn, recargar) {
    var huella = JSON.stringify(items);
    if (huella !== huellaAvisos) {
      pintarAvisos(caja, items, recargar);
      huellaAvisos = huella;
    }
    if (document.visibilityState !== 'visible') return;
    // Ocupar una plaza puede no enviar push a quien estaba en espera.
    var vigilarEstado = items.some(function (it) {
      return it.actualizarEn || it.seccion === 'ahora' || it.seccion === 'pendientes';
    });
    if (!actualizarEn && !vigilarEstado) return;
    var espera = actualizarEn ? Math.max(1000, actualizarEn - Date.now()) : 60000;
    relojAvisos = setTimeout(recargar, vigilarEstado ? Math.min(espera, 60000) : espera);
  }

  function cargarAvisos(user) {
    if (!user) return;
    var carga = ++cargaAvisos;
    clearTimeout(relojAvisos);
    var caja = document.getElementById('vtAvisos');
    var recargar = function () { return cargarAvisos(user); };
    return fetch('/api/auth?action=notifications', { headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (j) {
        if (carga !== cargaAvisos) return;
        if (!j) {
          if (!caja || huellaAvisos !== undefined) return;
          caja.hidden = false;
          window.vtCargando.fallo(caja.querySelector('.vt-avisos__lista'), 'No se pudieron cargar tus avisos.', recargar);
          return;
        }
        var items = j.items || [];
        if (caja) actualizarBandeja(caja, items, j.actualizarEn, recargar);
        pintarNumero(items, j.partidosSemana);
      });
  }

  // Si llega un push mientras una pagina esta abierta, el service worker
  // despierta fuera de esta ventana. Su mensaje obliga a releer la lista
  // completa: asi se actualizan a la vez /tablon, el numero de la pestana y
  // el badge en los sistemas que lo admiten. Al volver a primer plano se hace
  // lo mismo por si Android congelo la pagina antes de entregar el mensaje.
  function escucharCambiosDeAvisos(user) {
    if (!user) return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', function (event) {
        if (event.data && event.data.type === 'vt-avisos-actualizados') cargarAvisos(user);
      });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') cargarAvisos(user);
      else clearTimeout(relojAvisos);
    });
  }

  window.vtMe.then(function (user) {
    exigirEntrar(user);
    // Sin sesion no hay avisos de nadie: al cerrar sesion el icono se limpia.
    if (!user && !window.vtMeFallo) pintarBadgeDelIcono(0);
    cargarAvisos(user);
    escucharCambiosDeAvisos(user);
    cargarPush(user);
  });
})();
