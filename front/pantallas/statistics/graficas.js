// La pestana «Graficas» de /statistics: imagenes que suben los
// administradores (las graficas de la temporada que se mandaban por WhatsApp)
// y que todo el grupo abre a pantalla completa con el visor del tablon.
//
// Leer es de cualquiera con sesion; subir y borrar, de administradores, y lo
// comprueba el servidor (api/tablon.js, acciones *Grafica), no esta pagina.
// Detalle: ai_context/graficas_de_estadisticas.md
(function () {
  // Tope del servidor: IMAGEN_MAXIMA en api/_tablon.js. Si cambia alli,
  // cambia aqui.
  const SUBIDA_MAXIMA = 1400000;
  const FORMATOS = ['image/jpeg', 'image/png', 'image/webp'];
  // Si el fichero no cabe tal cual, se vuelve a codificar probando en orden
  // [formato, lado mas largo, calidad]. WEBP primero porque deja el texto de
  // una grafica mas limpio que el JPEG; Safari no lo sabe escribir y devuelve
  // PNG, que suele no caber y pasa al JPEG.
  const INTENTOS = [
    ['image/webp', 2000, 0.9], ['image/jpeg', 2000, 0.9],
    ['image/jpeg', 1600, 0.8], ['image/jpeg', 1280, 0.7]
  ];

  let cargadas = false;
  let cargando = false;
  let soyAdmin = false;

  // front/comun/vt-dom.js
  const el = vtDom.nodo;

  function fecha(cuando) {
    return new Date(cuando).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  // ---- La lista ----

  // Cada imagen se pide por su id cuando se acerca a la pantalla: en la lista
  // no vienen, que serian megas de base64.
  const observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      observador.unobserve(e.target);
      cargarImagen(e.target);
    }
  }, { rootMargin: '300px' });

  async function cargarImagen(img) {
    try {
      const { imagen } = await vtApi.pedir(`/api/tablon?action=grafica&id=${img.dataset.grafica}`);
      img.src = imagen;
    } catch {
      img.closest('.grafica').remove();
    }
  }

  async function borrar(g) {
    if (!await vtDialogo.confirmar({ titulo: `¿Borrar la gráfica subida el ${fecha(g.cuando)}?`, texto: 'No se puede deshacer.', aceptar: 'Borrar', peligro: true })) return;
    try {
      await vtApi.pedir('/api/tablon?action=borrarGrafica', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: g.id })
      });
      window.vtToast('Gráfica borrada');
    } catch (e) {
      vtDialogo.avisar(e.message);
    }
    await cargar();
  }

  function pintarGrafica(g) {
    const caja = el('figure', 'grafica');
    const img = el('img', 'grafica__img');
    img.alt = `Gráfica subida el ${fecha(g.cuando)}`;
    img.dataset.grafica = String(g.id);
    vtVisor.enlazar(img, 'Ver la gráfica a pantalla completa');
    caja.appendChild(img);
    const pie = el('figcaption', 'grafica__pie');
    pie.appendChild(el('span', null, g.autor ? `${fecha(g.cuando)} · ${g.autor}` : fecha(g.cuando)));
    if (soyAdmin) {
      const quitar = el('button', 'vt-btn vt-btn--danger vt-btn--sm', 'Borrar');
      quitar.type = 'button';
      quitar.addEventListener('click', () => borrar(g));
      pie.appendChild(quitar);
    }
    caja.appendChild(pie);
    return caja;
  }

  async function cargar() {
    const lista = document.getElementById('graficasLista');
    try {
      const { graficas } = await vtApi.pedir('/api/tablon?action=graficas');
      cargadas = true;
      lista.textContent = '';
      if (!graficas.length) {
        lista.appendChild(el('p', 'vt-vacio', 'Todavía no hay gráficas.'));
        return;
      }
      graficas.forEach((g) => lista.appendChild(pintarGrafica(g)));
      lista.querySelectorAll('.grafica__img').forEach((img) => observador.observe(img));
    } catch (e) {
      cargadas = false;
      const estado = vtDom.el('div', { class: 'vt-estado' },
        vtDom.el('p', { class: 'vt-mt-0', role: 'status', texto: e.message }),
        vtDom.el('button', { type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm', texto: 'Reintentar', onclick: mostrar }));
      lista.replaceChildren(estado);
    }
  }

  // ---- Subir (administradores) ----

  function leerComoDataUrl(fichero) {
    return new Promise((listo, fallo) => {
      const lector = new FileReader();
      lector.onerror = () => fallo(new Error(`No se pudo leer ${fichero.name}.`));
      lector.onload = () => listo(lector.result);
      lector.readAsDataURL(fichero);
    });
  }

  function decodificar(url, nombre) {
    return new Promise((listo, fallo) => {
      const img = new Image();
      img.onerror = () => fallo(new Error(`${nombre} no es una imagen.`));
      img.onload = () => listo(img);
      img.src = url;
    });
  }

  function recodificar(img, [formato, lado, calidad]) {
    const escala = Math.min(1, lado / Math.max(img.width, img.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.width * escala);
    lienzo.height = Math.round(img.height * escala);
    lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL(formato, calidad);
  }

  // Una grafica es texto pequeno: si el fichero ya cabe, va tal cual y sin
  // perder nada. Solo si no cabe se vuelve a codificar.
  async function preparar(fichero) {
    const original = await leerComoDataUrl(fichero);
    if (FORMATOS.includes(fichero.type) && original.length <= SUBIDA_MAXIMA) return original;
    const img = await decodificar(original, fichero.name);
    for (const intento of INTENTOS) {
      const url = recodificar(img, intento);
      if (url.length <= SUBIDA_MAXIMA) return url;
    }
    throw new Error(`${fichero.name} pesa demasiado incluso reducida.`);
  }

  // La lista sale con la ultima subida arriba, asi que el lote se sube al
  // reves: la primera elegida queda la primera.
  async function subir() {
    const entrada = document.getElementById('graficasFichero');
    const estado = document.getElementById('graficasEstado');
    const ficheros = [...entrada.files].reverse();
    entrada.value = '';
    if (!ficheros.length) return;
    let hechas = 0;
    try {
      for (const fichero of ficheros) {
        estado.textContent = `Subiendo ${hechas + 1} de ${ficheros.length}…`;
        const imagen = await preparar(fichero);
        await vtApi.pedir('/api/tablon?action=subirGrafica', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imagen })
        });
        hechas++;
      }
      estado.textContent = '';
      window.vtToast(hechas === 1 ? 'Gráfica subida' : `${hechas} gráficas subidas`);
    } catch (e) {
      estado.textContent = hechas ? `Subidas ${hechas} de ${ficheros.length}. ${e.message}` : e.message;
    }
    await cargar();
  }

  // La primera vez que se abre la pestana: quien no la abre no se descarga
  // nada.
  async function mostrar() {
    if (cargadas || cargando) return;
    cargando = true;
    // auth-client.js va con defer: window.vtMe no existe hasta
    // DOMContentLoaded, y con ?vista=graficas se llega aqui antes.
    try {
      if (document.readyState === 'loading') {
        await new Promise((listo) => document.addEventListener('DOMContentLoaded', listo, { once: true }));
      }
      const me = await window.vtMe;
      soyAdmin = Boolean(me && me.role === 'admin');
      document.getElementById('graficasAdmin').hidden = !soyAdmin;
      await cargar();
    } finally {
      cargando = false;
    }
  }

  const fichero = document.getElementById('graficasFichero');
  document.getElementById('graficasElegir').addEventListener('click', () => fichero.click());
  fichero.addEventListener('change', subir);
  window.vtGraficas = { mostrar };

  // /statistics?vista=graficas abre directamente la pestana: es el enlace
  // que se puede pasar por WhatsApp.
  if (new URLSearchParams(location.search).get('vista') === 'graficas') {
    document.querySelector('.view-btn[data-view="graficas"]').click();
  }
})();
