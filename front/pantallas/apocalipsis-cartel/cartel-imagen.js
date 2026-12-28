// El cartel de /apocalipsis-cartel convertido en una imagen, para mandarlo.
//
// El cartel es HTML, y ningun navegador convierte un trozo de pagina en foto.
// La via corta (meterlo en un SVG con foreignObject) no es de fiar en Safari, y
// aqui no hay donde probarlo. Asi que se copia fuera de la vista a un ancho fijo,
// el navegador lo coloca, y aqui se repinta en un <canvas> cada caja y cada
// linea de texto donde el navegador las ha puesto. Los colores, las letras y
// los tamanos salen de los estilos ya calculados: un cambio de tamano o de
// color en el index.html llega solo a la imagen.
//
// Lo que NO sale solo, porque se dibuja a mano: la mascara del fondo
// (.cartel::before y ::after) y la raya que une las cajas. Si cambian alli,
// cambian aqui. Tampoco lo haria un tipo de adorno nuevo.
//
// Detalle: ai_context/torneo_apocalipsis.md
(function () {
  // Con 20 jugadores el cartel mide 1,35 veces su ancho: a 1200 son unos 1600
  // de alto, lo que WhatsApp deja pasar sin encoger.
  const ANCHO = 1200;
  const FONDO = '/front/pantallas/apocalipsis-cartel/fondo.webp';
  const RAYA = { largo: 0.014, grueso: 0.003 }; // 1.4cqw x .3cqw
  const px = (valor) => parseFloat(valor) || 0;

  function cargarFondo() {
    return new Promise((bien, mal) => {
      const img = new Image();
      img.onload = () => bien(img);
      img.onerror = () => mal(new Error('No se pudo cargar el fondo del cartel.'));
      img.src = FONDO;
    });
  }

  // El fondo entra dos veces a su ancho: arriba (el logo) y abajo (la nieve),
  // cada una fundida hacia el centro.
  function pintarFondo(ctx, img, alto, liso) {
    ctx.fillStyle = liso;
    ctx.fillRect(0, 0, ANCHO, alto);
    const h = Math.round(ANCHO * img.naturalHeight / img.naturalWidth);
    const capa = (y, desde, hasta, entera, nada) => {
      const lienzo = document.createElement('canvas');
      lienzo.width = ANCHO;
      lienzo.height = h;
      const c = lienzo.getContext('2d');
      c.drawImage(img, 0, 0, ANCHO, h);
      const mascara = c.createLinearGradient(0, desde, 0, hasta);
      mascara.addColorStop(entera, 'rgba(0,0,0,1)');
      mascara.addColorStop(nada, 'rgba(0,0,0,0)');
      c.globalCompositeOperation = 'destination-in';
      c.fillStyle = mascara;
      c.fillRect(0, 0, ANCHO, h);
      ctx.drawImage(lienzo, 0, y);
    };
    capa(0, 0, h, 0.5, 0.85);
    capa(alto - h, h, 0, 0.35, 0.55);
  }

  function trazar(ctx, r, radios) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(r.x, r.y, r.w, r.h, radios.map((v) => Math.max(0, Math.min(v, r.w / 2, r.h / 2))));
    else ctx.rect(r.x, r.y, r.w, r.h);
  }

  // El degradado de las medallas: circulo al 35% 30% hasta la esquina mas
  // lejana, que es lo que hace radial-gradient sin decirle tamano.
  function relleno(ctx, r, estilo) {
    const colores = estilo.backgroundImage.startsWith('radial-gradient') && estilo.backgroundImage.match(/rgba?\([^)]+\)/g);
    if (!colores) return estilo.backgroundColor;
    const x = r.x + r.w * 0.35;
    const y = r.y + r.h * 0.3;
    const degradado = ctx.createRadialGradient(x, y, 0, x, y, Math.hypot(r.w * 0.65, r.h * 0.7));
    colores.forEach((color, i) => degradado.addColorStop(i / (colores.length - 1), color));
    return degradado;
  }

  function ponerSombra(ctx, sombra) {
    const color = sombra.match(/rgba?\([^)]+\)/);
    ctx.shadowColor = color ? color[0] : 'rgba(0,0,0,0)';
    ctx.shadowBlur = px((sombra.match(/-?[\d.]+px/g) || [])[2]);
  }

  function pintarCaja(ctx, r, estilo) {
    const transparente = /^rgba\(.*, 0\)$/.test(estilo.backgroundColor) && estilo.backgroundImage === 'none';
    const radios = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((e) => {
      const v = estilo[`border${e}Radius`];
      return v.includes('%') ? r.w * px(v) / 100 : px(v);
    });
    const arriba = px(estilo.borderTopWidth);
    const entero = arriba > 0 && px(estilo.borderLeftWidth) > 0;
    let dentro = r;
    ctx.save();
    if (estilo.boxShadow !== 'none') ponerSombra(ctx, estilo.boxShadow);
    if (entero) {
      trazar(ctx, r, radios);
      ctx.fillStyle = estilo.borderTopColor;
      ctx.fill();
      ctx.shadowColor = 'rgba(0,0,0,0)';
      dentro = { x: r.x + arriba, y: r.y + arriba, w: r.w - 2 * arriba, h: r.h - 2 * arriba };
    }
    if (!transparente) {
      trazar(ctx, dentro, entero ? radios.map((v) => v - arriba) : radios);
      ctx.fillStyle = relleno(ctx, dentro, estilo);
      ctx.fill();
    }
    ctx.restore();
    if (arriba && !entero) {
      ctx.fillStyle = estilo.borderTopColor;
      ctx.fillRect(r.x, r.y, r.w, arriba);
    }
  }

  function pintarRaya(ctx, nodo, r, color) {
    if (!nodo.classList.contains('cartel__caja')) return;
    const izquierda = nodo.closest('.cartel__col--izq');
    if (!izquierda && !nodo.closest('.cartel__col--der')) return;
    const largo = ANCHO * RAYA.largo;
    ctx.fillStyle = color;
    ctx.fillRect(izquierda ? r.x + r.w : r.x - largo, r.y + r.h / 2, largo, ANCHO * RAYA.grueso);
  }

  // Donde ha partido el navegador el texto: se mide letra a letra y se junta
  // lo que cae a la misma altura. Con espaciado entre letras, cada una va
  // sola en su sitio: Safari no sabe ponerlo en un canvas.
  function lineasDe(texto, sueltas) {
    const rango = document.createRange();
    const lineas = [];
    let i = 0;
    for (const letra of texto.data) {
      rango.setStart(texto, i);
      rango.setEnd(texto, i += letra.length);
      const r = rango.getBoundingClientRect();
      const ultima = lineas[lineas.length - 1];
      if (!r.width) continue;
      if (ultima && !sueltas && Math.abs(ultima.r.top - r.top) < r.height / 2) ultima.texto += letra;
      else lineas.push({ texto: letra, r });
    }
    return lineas;
  }

  // La pista que no cabe acaba en «…», como en la pagina (text-overflow).
  function recortar(ctx, linea, nodo, estilo, caja) {
    if (estilo.textOverflow !== 'ellipsis' || nodo.scrollWidth <= nodo.clientWidth) return linea;
    const hueco = nodo.clientWidth - px(estilo.paddingLeft) - px(estilo.paddingRight);
    let texto = linea.texto;
    while (texto && ctx.measureText(texto + '…').width > hueco) texto = texto.slice(0, -1);
    return { texto: texto + '…', r: { left: caja.left + px(estilo.paddingLeft), top: linea.r.top, height: linea.r.height } };
  }

  function pintarTexto(ctx, nodo, estilo, origen) {
    const mayusculas = estilo.textTransform === 'uppercase';
    const sombras = estilo.textShadow === 'none' ? [] : estilo.textShadow.split(/,(?![^(]*\))/);
    ctx.save();
    ctx.font = `${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`;
    ctx.fillStyle = estilo.color;
    for (const hijo of nodo.childNodes) {
      if (hijo.nodeType !== Node.TEXT_NODE) continue;
      for (const entera of lineasDe(hijo, px(estilo.letterSpacing) > 0)) {
        const linea = recortar(ctx, entera, nodo, estilo, nodo.getBoundingClientRect());
        const texto = mayusculas ? linea.texto.toLocaleUpperCase('es') : linea.texto;
        const m = ctx.measureText(texto);
        const letra = m.fontBoundingBoxAscent / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
        const x = linea.r.left - origen.left;
        const y = linea.r.top - origen.top + linea.r.height * letra;
        for (const sombra of sombras) {
          ponerSombra(ctx, sombra);
          ctx.fillText(texto, x, y);
        }
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.fillText(texto, x, y);
      }
    }
    ctx.restore();
  }

  function pintarPiezas(ctx, copia, origen) {
    for (const nodo of copia.querySelectorAll('*')) {
      const estilo = getComputedStyle(nodo);
      const b = nodo.getBoundingClientRect();
      // A pixel entero, como hace el navegador: con decimales queda una raya
      // clara entre dos cajas que se tocan.
      const x = Math.round(b.left - origen.left);
      const y = Math.round(b.top - origen.top);
      const r = { x, y, w: Math.round(b.right - origen.left) - x, h: Math.round(b.bottom - origen.top) - y };
      pintarCaja(ctx, r, estilo);
      pintarRaya(ctx, nodo, r, estilo.borderTopColor);
      pintarTexto(ctx, nodo, estilo, origen);
    }
  }

  // Un File con el cartel. `tipo`: image/jpeg para mandarlo, image/png para el
  // portapapeles, que no admite otra cosa.
  async function archivo(cartel, nombre, tipo) {
    const [fondo] = await Promise.all([cargarFondo(), document.fonts.ready]);
    const copia = cartel.cloneNode(true);
    copia.classList.add('cartel--copia');
    copia.style.width = `${ANCHO}px`;
    copia.setAttribute('aria-hidden', 'true');
    document.body.append(copia);
    const lienzo = document.createElement('canvas');
    try {
      const origen = copia.getBoundingClientRect();
      lienzo.width = ANCHO;
      lienzo.height = Math.round(origen.height);
      const ctx = lienzo.getContext('2d');
      pintarFondo(ctx, fondo, lienzo.height, getComputedStyle(copia).backgroundColor);
      pintarPiezas(ctx, copia, origen);
    } finally {
      copia.remove();
    }
    const blob = await new Promise((bien) => lienzo.toBlob(bien, tipo, 0.92));
    if (!blob) throw new Error('No se pudo preparar la imagen del cartel.');
    return new File([blob], `${nombre}.${tipo === 'image/png' ? 'png' : 'jpg'}`, { type: tipo });
  }

  window.cartelImagen = { archivo };
})();
