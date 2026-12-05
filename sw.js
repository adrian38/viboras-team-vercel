// Service worker de Viboras Team.
//
// Estrategia deliberadamente conservadora: red primero, cache solo como
// respaldo. En una app de resultados una cache agresiva es peor que no tener
// nada, porque ensenaria partidos viejos como si fueran los de hoy.
//
// Las llamadas a /api nunca pasan por aqui: los datos vienen siempre de la
// base de datos.
//
// Para forzar que todos los navegadores descarten lo cacheado, cambia CACHE.

const CACHE = 'viboras-v8';

// Lo minimo para que la app abra aunque no haya cobertura.
//
// theme.css entra aqui desde el tema oscuro: lo cargan las 16 paginas y sin
// el la portada abre sin estilos, texto negro sobre blanco.
const PRECACHE = [
  '/',
  '/index.html',
  '/front/comun/theme.css',
  '/image.png',
  '/logo_navidad.jpg',
  '/icon-192.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // Los videos (el splash) se piden por trozos: la respuesta es un 206 y la
  // cache no admite respuestas parciales. Directos a la red.
  if (req.headers.has('range')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        // Solo se guarda lo que ha ido bien, para no cachear un 500.
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => {
        if (hit) return hit;
        // Sin red y sin copia: si es una navegacion, al menos la portada.
        if (req.mode === 'navigate') return caches.match('/index.html');
        return Response.error();
      }))
  );
});

// Avisos push (api/_push.js). Llegan con la app cerrada; el texto es el mismo
// que el de la campanita. Detalle: ai_context/avisos_push.md
function confirmarPrueba(token, fase) {
  if (!token) return Promise.resolve();
  return fetch('/api/push?action=confirmar', {
    method: 'POST',
    // La API no exige la sesion de la app, pero Preview sí necesita la cookie
    // de Deployment Protection para dejar que la peticion llegue a la API.
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, fase })
  }).catch(() => null);
}

// El badge del icono con la app cerrada. Es el mismo numero que la pestana
// Avisos (auth-client.js, pintarNumero). En los avisos reales llega ya
// calculado dentro del push; asi no depende de una cookie de sesion cuando el
// navegador despierta el worker. Los push antiguos y el aviso de prueba usan
// la consulta como respaldo.
//
// La peticion lleva la cookie de sesion: mismo origen y SameSite=Lax. Sin red
// o sin soporte se deja el badge como estaba; el aviso se ve igual y al abrir
// la app el numero se corrige.
//
// `notifications` responde 200 con lista vacia tanto sin sesion como sin
// avisos, asi que las dos borran el badge. Es lo que corresponde en los dos
// casos: sin sesion la app redirige a /cuenta, que tampoco ensena ninguno, y
// un aviso de prueba no es un aviso de la campanita y no debe contar.
function pintarBadge(cantidad) {
  if (!self.navigator.setAppBadge) return Promise.resolve();
  if (Number.isInteger(cantidad) && cantidad >= 0) {
    return cantidad
      ? self.navigator.setAppBadge(cantidad)
      : self.navigator.clearAppBadge();
  }
  return fetch('/api/auth?action=notifications', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    cache: 'no-store'
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (!j || !Array.isArray(j.items)) return null;
      return j.items.length
        ? self.navigator.setAppBadge(j.items.length)
        : self.navigator.clearAppBadge();
    })
    .catch(() => null);
}

// Una ventana abierta no recibe por si sola el cambio que desperto al worker.
// Se le avisa para que vuelva a leer la lista canonica; `unread` sirve para el
// badge del sistema, pero la pagina necesita tambien el texto y los enlaces.
function avisarClientes(cantidad) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((ventanas) => {
      ventanas.forEach((ventana) => ventana.postMessage({
        type: 'vt-avisos-actualizados', unread: cantidad
      }));
    });
}

async function partidoCancelado(id) {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 2500);
  try {
    const res = await fetch('/api/partidos?action=uno&id=' + encodeURIComponent(id), {
      cache: 'no-store', credentials: 'same-origin', signal: control.signal
    });
    if (!res.ok) return false;
    return (await res.json()).partido?.cancelado === true;
  } catch {
    return false;
  } finally {
    clearTimeout(limite);
  }
}

async function mostrarAvisoPush(d) {
  // Si el recordatorio ya estaba en tránsito al cancelar, reutiliza la
  // notificación de cancelación cuando siga en la bandeja. Los navegadores
  // exigen mostrar un aviso visible al recibir un push.
  const anteriores = d.recordatorioPartidoId || d.partidoCanceladoId
    ? await self.registration.getNotifications({ tag: d.tag }).catch(() => [])
    : [];
  const anterior = anteriores.find(n => n.data?.cancelacion);
  const cancelado = d.recordatorioPartidoId && (anterior || await partidoCancelado(d.recordatorioPartidoId));
  const esCancelacion = Boolean(cancelado || d.partidoCanceladoId);
  const urgente = d.urgente !== false;
  // Con `tag`, un aviso que sustituye a otro de la bandeja entra en silencio
  // salvo `renotify`. `vibrate` solo lo usa Chrome en Android; en Android 8+
  // puede mandar el canal del sistema, y iOS y escritorio lo ignoran.
  const opciones = {
    body: cancelado ? (anterior?.body || 'El partido se ha cancelado.') : (d.body || ''),
    icon: '/icon-192.png',
    tag: d.tag || undefined,
    renotify: urgente && Boolean(d.tag) && !cancelado && !anterior,
    ...(urgente && !cancelado ? { vibrate: [200, 100, 200] } : {}),
    data: {
      url: cancelado ? `/partido?id=${d.recordatorioPartidoId}` : (d.url || '/'),
      receiptToken: d.receiptToken || null,
      cancelacion: esCancelacion
    }
  };
  const recibido = confirmarPrueba(d.receiptToken, 'recibido');
  const titulo = esCancelacion ? 'Partido cancelado' : (d.title || 'Víboras Team');
  const mostrado = self.registration.showNotification(titulo, opciones)
    .then(() => confirmarPrueba(d.receiptToken, 'mostrado'));
  const pendientes = cancelado ? undefined : d.unread;
  return Promise.all([
    recibido, mostrado, pintarBadge(pendientes), avisarClientes(pendientes)
  ]);
}

self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (e) {
    d = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(mostrarAvisoPush(d));
});

// Solo enlaces de la propia app: lo que venga de fuera abre la portada.
function destino(url) {
  const u = new URL(url || '/', self.location.origin);
  return u.origin === self.location.origin ? u.href : self.location.origin + '/';
}

// Si la app ya esta abierta se lleva alli; si no, se abre.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = destino(event.notification.data && event.notification.data.url);
  const receiptToken = event.notification.data && event.notification.data.receiptToken;
  const abrir = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => new URL(v.url).origin === self.location.origin);
      if (!abierta) return self.clients.openWindow(url);
      return abierta.focus()
        .then((v) => (v || abierta).navigate(url))
        .catch(() => self.clients.openWindow(url));
    });
  event.waitUntil(Promise.all([confirmarPrueba(receiptToken, 'pulsado'), abrir]));
});

// --- Reponer la suscripcion cuando el navegador la rota ------------------
//
// El navegador la renueva o la caduca por su cuenta y la vieja deja de
// servir: el servidor sigue mandando al endpoint de antes, el servicio
// contesta 410 y los avisos se acaban sin que nadie toque nada ni vea un
// error. Hasta el 2026-10-27 solo se reponia al abrir la app con sesion
// (avisos-push.js), asi que un movil que no se abria se quedaba mudo. El
// 25/10 le paso a la suscripcion del movil de Adrian.
// Detalle: ai_context/avisos_push.md
function clavePorBytes(base64url) {
  const b64 = (base64url + '==='.slice((base64url.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// La peticion lleva la cookie de sesion: el worker es del mismo origen y
// /api/push?action=suscribir la exige. Sin sesion, sin claves o sin red no
// hay nada que reponer, y callar es lo unico que se puede hacer aqui.
async function resuscribir() {
  const r = await fetch('/api/push?action=clave', { headers: { accept: 'application/json' }, cache: 'no-store' });
  if (!r.ok) return;
  const j = await r.json();
  if (!j || !j.clave) return;
  const s = await self.registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: clavePorBytes(j.clave)
  });
  await fetch('/api/push?action=suscribir', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(s.toJSON())
  });
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(resuscribir().catch(() => {}));
});
