// La pista del partido, en /partido: como va cada hora y el formulario para
// pedirla.
//
// La reserva la hace la app de reservas (la aplicacion hermana). Aqui se apunta
// la peticion y se ve lo que ella contesta. Lo ve quien juega; pedirla, solo
// quien tiene acceso a esa app y alguna cuenta de Bilbao Kirolak alli, que es
// lo que dice `puedoPedir`. Pueden ser dos del mismo partido: cada hora dice
// quien se encarga, y antes de abrir el formulario se vuelve a preguntar.
//
// Las opciones son las del formulario de aquella app, con sus mismos nombres.
//
// Detalle: ai_context/reservar_pista_desde_un_partido.md
(function () {
  const { el } = window.vtDom;
  const $ = (id) => document.getElementById(id);
  const DOS_DIAS = 48 * 3600000;

  let partido = null;
  let datos = null;
  // De la pantalla: recargar el partido entero y ensenar un rechazo.
  let pantalla = { recargar: async () => {}, nota: () => {} };

  const hora = (franja) => window.vtPartido.hora(franja);
  const diaYHora = (cuando) => new Date(cuando).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  const enviar = (accion, cuerpo) => window.vtApi.pedir(`/api/write?action=${accion}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)
  });

  // ---------------------------------------------------------- como va cada hora

  const TITULOS = {
    pedida: 'Pista pedida', programada: 'Pista programada', intentando: 'Reservando la pista',
    dudosa: 'Pista sin confirmar', fallida: 'No se pudo reservar la pista'
  };

  function titulo(r) {
    if (r.anulando) return 'Anulando la reserva';
    if (r.estado === 'reservada') return `Pista ${r.pista} reservada`;
    return TITULOS[r.estado];
  }

  const quienDice = (r) => (r.mia ? 'te encargas tú' : `se encarga ${r.quien || 'otro jugador'}`);

  const aNombre = (r) => (r.mia ? 'a tu nombre' : `a nombre de ${r.quien}`);

  function detalle(r) {
    // Pagada para lo que el partido era antes: con su dia, que ya no es este.
    if (!r.cuadra) return `Es la del ${diaYHora(r.franja)}, de antes de cambiar el partido, ${aNombre(r)}`;
    const cuando = hora(r.franja);
    if (r.estado === 'reservada') return `${cuando} · ${aNombre(r)}`;
    if (r.estado === 'fallida') return `${cuando}${r.motivo ? ` · ${r.motivo}` : ''}`;
    if (r.estado === 'dudosa') return `${cuando} · ${r.mia ? 'míralo en Bilbao Kirolak antes de pedir otra' : `lo tiene que mirar ${r.quien} en Bilbao Kirolak`}`;
    const abre = +new Date(r.franja) - DOS_DIAS;
    const cuandoAbre = r.estado === 'programada' && abre > Date.now() ? ` · se abre el ${diaYHora(abre)}` : '';
    return `${cuando} · ${quienDice(r)}${cuandoAbre}`;
  }

  function fila(r) {
    return el('div', { class: `vt-panel vt-panel--estado${r.estado === 'reservada' && r.cuadra ? ' vt-panel--completo' : ''}` },
      el('div', { class: 'vt-grow' },
        el('div', { texto: titulo(r) }),
        el('div', { class: 'vt-small', texto: detalle(r) }),
        r.sinRespuesta && el('div', { class: 'vt-small', texto: 'La app de reservas no contesta ahora mismo.' })),
      r.puedoAnular && el('button', { type: 'button', class: 'vt-btn vt-btn--danger vt-btn--sm', texto: 'Anular',
        'aria-label': `Anular la pista de las ${hora(r.franja)}`, onclick: (e) => anular(r, e.currentTarget) }));
  }

  function pintar() {
    const filas = (datos?.reservas || []).map(fila);
    $('pista').replaceChildren(...filas);
    $('pista').hidden = !filas.length;
    if (!datos?.puedoPedir) cerrar();
  }

  // Lo llama la pantalla cada vez que recarga el partido. Si falla, el partido
  // se ve igual y el motivo sale en el sitio de la pista.
  async function cargar(actual, deLaPantalla) {
    partido = actual;
    pantalla = deLaPantalla;
    datos = null;
    if (!partido.estoyDentro || !partido.admiteCambios || partido.sede === 'otro') { pintar(); return; }
    try {
      datos = await window.vtApi.pedir(`/api/read?action=getReservaPista&partido=${partido.id}`, undefined, 'No se pudo ver cómo va la pista.');
      pintar();
    } catch (err) {
      cerrar();
      $('pista').hidden = false;
      window.vtCargando.fallo($('pista'), err, () => pantalla.recargar());
    }
  }

  async function anular(r, boton) {
    if (!await window.vtDialogo.confirmar({
      titulo: '¿Anulas la reserva?',
      texto: r.estado === 'pedida' ? `La pista de las ${hora(r.franja)} quedará sin nadie que la reserve.`
        : `La pista de las ${hora(r.franja)} quedará sin nadie que la reserve. Si te llega un Bizum mientras se anula, no lo aceptes.`,
      aceptar: 'Anular', cancelar: 'Volver', peligro: true
    })) return;
    // Hasta que la pantalla recargue: con el servidor frio tarda unos segundos.
    boton.disabled = true;
    boton.textContent = 'Anulando…';
    try {
      const { anulada } = await enviar('anularPista', { id: r.id });
      await pantalla.recargar();
      window.vtToast(anulada ? 'Reserva anulada' : 'Anulando la reserva');
    } catch (err) {
      await pantalla.recargar();
      pantalla.nota(err.message, true);
    }
  }

  // --------------------------------------------------------------- el formulario

  const form = $('reserva');
  const libres = () => datos.horas.filter((h) => h.libre);
  const cuentasLibres = () => datos.cuentas.filter((c) => !c.ocupadaHasta);
  const franjaElegida = () => form.elements.franja.value;

  function cerrar() { form.hidden = true; }

  function decir(texto) {
    $('reservaErrorTexto').textContent = texto || '';
    $('reservaError').hidden = !texto;
  }

  // La hora, solo si el partido es de dos. La que ya lleva otro se ve, apagada,
  // y debajo dice quien.
  function ponerHoras(antes) {
    const primera = libres().find((h) => h.franja === antes) || libres()[0];
    $('reservaHoras').replaceChildren(...datos.horas.flatMap((h, i) => {
      const id = `reservaHora${i}`;
      return [
        el('input', { type: 'radio', name: 'franja', id, value: h.franja, disabled: !h.libre, checked: h === primera }),
        el('label', { class: 'vt-segmentos__opcion', for: id, disabled: !h.libre, texto: `${i ? '2.ª' : '1.ª'} · ${hora(h.franja)}` })
      ];
    }));
    $('reservaCampoHora').hidden = datos.horas.length < 2;
    const tomada = datos.horas.length > 1 && datos.reservas.find((r) => r.cuadra && r.estado !== 'fallida');
    $('reservaTomada').textContent = tomada ? `De la de las ${hora(tomada.franja)} ${tomada.mia ? 'ya te encargas tú' : `ya se encarga ${tomada.quien}`}.` : '';
    $('reservaTomada').hidden = !tomada;
  }

  function ponerCuentas(antes) {
    const opciones = datos.cuentas.map((c) => el('option', { value: c.id, disabled: Boolean(c.ocupadaHasta),
      texto: c.ocupadaHasta ? `${c.nombre} · con pista hasta el ${diaYHora(c.ocupadaHasta)}` : c.nombre }));
    form.elements.cuenta.replaceChildren(...opciones);
    form.elements.cuenta.value = (cuentasLibres().find((c) => String(c.id) === antes) || cuentasLibres()[0]).id;
    $('reservaCampoCuenta').hidden = datos.cuentas.length < 2;
  }

  const pistas = () => Array.from({ length: datos.pistas }, (_, i) => i + 1);
  const ocupadas = () => datos.horas.find((h) => h.franja === franjaElegida())?.ocupadas || [];
  const opcionPista = (n) => {
    const ajena = ocupadas().includes(n);
    return el('option', { value: n, disabled: ajena, texto: ajena ? `Pista ${n} · para otro partido` : `Pista ${n}` });
  };

  // Las de la hora elegida: la que ya es para otro partido se ve, apagada.
  function ponerPistas(puesta) {
    form.elements.pista.replaceChildren(el('option', { value: '', texto: 'Elige' }), ...pistas().map(opcionPista));
    form.elements.pista.value = ocupadas().includes(Number(puesta)) ? '' : puesta;
    ponerSegunda();
  }

  // Si la otra hora ya tiene pista, sale puesta la misma: se juega seguido.
  function pistaDeLaOtra() {
    const otra = datos.reservas.find((r) => r.cuadra && r.estado !== 'fallida');
    return otra ? otra.pista || otra.pistaPedida : '';
  }

  function ponerSegunda() {
    const campo = form.elements.segundaPista;
    const antes = campo.value;
    campo.replaceChildren(el('option', { value: '', texto: 'La siguiente libre' }),
      ...pistas().filter((n) => String(n) !== form.elements.pista.value).map(opcionPista));
    campo.value = ocupadas().includes(Number(antes)) ? '' : antes;
    if (campo.selectedIndex < 0) campo.value = '';
  }

  // Lo que va a pasar, antes de confirmar: cuando se reserva, con que cuenta y
  // cuantos Bizums llegan. Lo de los Bizums es lo que dice aquella app.
  function explicar() {
    const abre = +new Date(franjaElegida()) - DOS_DIAS;
    const cuenta = datos.cuentas.length === 1 ? ` con la cuenta «${datos.cuentas[0].nombre}»` : '';
    const frases = [abre > Date.now()
      ? `Se reserva${cuenta} en cuanto se abra, el ${diaYHora(abre)}.`
      : `Ya está abierta: se reserva ahora mismo${cuenta}.`];
    const { otraLibre, festivo } = form.elements;
    if (otraLibre.checked && !festivo.checked) {
      frases.push('Irá a por dos pistas a la vez y te llegarán dos Bizums, cada uno con 4 minutos para aceptarlo. Acepta primero el que llegue antes; si se pagan los dos, Bilbao Kirolak devuelve el segundo.');
    } else {
      frases.push('Te llegará un Bizum al móvil que tienes en la app de reservas, con 4 minutos para aceptarlo.');
      if (otraLibre.checked) frases.push('Si esa pista se pierde, irá a por la siguiente con otro Bizum, como mucho tres.');
    }
    $('reservaExplica').textContent = frases.join(' ');
  }

  function alCambiar() {
    const { otraLibre, festivo } = form.elements;
    $('reservaFestivo').hidden = !otraLibre.checked;
    $('reservaCampoSegunda').hidden = !otraLibre.checked;
    if (!otraLibre.checked) festivo.checked = false;
    ponerPistas(form.elements.pista.value);
    explicar();
  }

  // Se vuelve a preguntar antes de abrirlo: otro del partido puede haberla
  // pedido con esta pantalla delante. Si ya no queda ninguna hora, no se abre y
  // la tarjeta dice quien se encarga.
  async function abrir() {
    if (!await pantalla.recargar()) return;
    if (!datos?.puedoPedir) { pantalla.nota('Ahora mismo no queda ninguna hora que puedas reservar.', true); return; }
    if (!cuentasLibres().length) {
      const [c] = datos.cuentas;
      pantalla.nota(datos.cuentas.length === 1
        ? `«${c.nombre}» ya tiene una pista pendiente hasta el ${diaYHora(c.ocupadaHasta)}, y Bilbao Kirolak sólo deja una por cuenta.`
        : 'Todas tus cuentas tienen ya una pista pendiente, y Bilbao Kirolak sólo deja una por cuenta.', true);
      return;
    }
    form.reset();
    decir('');
    ponerHoras();
    ponerCuentas();
    ponerPistas(pistaDeLaOtra());
    alCambiar();
    form.hidden = false;
    $('reservaTitulo').focus();
    form.scrollIntoView({ block: 'nearest' });
  }

  const loPuesto = () => {
    const { cuenta, pista, otraLibre, festivo, segundaPista } = form.elements;
    return {
      partidoId: partido.id, franja: franjaElegida(), cuentaId: Number(cuenta.value), pista: Number(pista.value),
      otraLibre: otraLibre.checked, festivo: festivo.checked, segundaPista: Number(segundaPista.value) || null
    };
  };

  // En un partido de dos horas, la otra necesita otra cuenta. Si la tiene, se
  // le ofrece con las mismas opciones; si no, queda para otro de los cuatro.
  async function ofrecerLaOtra(peticion) {
    const otra = datos?.puedoPedir && libres()[0];
    const cuentas = otra ? cuentasLibres() : [];
    if (!cuentas.length) return;
    if (otra.ocupadas.includes(peticion.pista)) {
      pantalla.nota(`La de las ${hora(otra.franja)} sigue sin nadie que la reserve, pero la pista ${peticion.pista} ya es para otro partido a esa hora. Pídela con «Reservar pista» y elige otra.`);
      return;
    }
    const cuentaId = await window.vtDialogo.elegir({
      titulo: '¿Reservas también la otra hora?',
      texto: `La de las ${hora(otra.franja)} sigue sin nadie que la reserve. Se pide con las mismas opciones y otra de tus cuentas.`,
      opciones: cuentas.map((c) => ({ texto: `Con «${c.nombre}»`, valor: c.id }))
    });
    if (cuentaId) await pedir({ ...peticion, franja: otra.franja, cuentaId });
  }

  async function pedir(peticion) {
    await enviar('pedirPista', peticion);
    await pantalla.recargar();
    window.vtToast('Pista pedida. Se lo decimos a los demás.');
  }

  form.addEventListener('change', alCambiar);
  $('reservaCancelar').addEventListener('click', cerrar);
  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    decir('');
    const peticion = loPuesto();
    $('reservaEnviar').disabled = true;
    try {
      await pedir(peticion);
      cerrar();
    } catch (err) {
      // Un 409 es que algo cambio mientras lo rellenaba: se ponen las horas y
      // las cuentas de ahora, y el motivo se queda.
      if (err.status === 409) await ponerAlDia();
      if (form.hidden) pantalla.nota(err.message, true); else decir(err.message);
      return;
    } finally {
      $('reservaEnviar').disabled = false;
    }
    await ofrecerLaOtra(peticion).catch((err) => pantalla.nota(err.message, true));
  });

  async function ponerAlDia() {
    const [franja, cuenta] = [franjaElegida(), form.elements.cuenta.value];
    await pantalla.recargar();
    if (!datos?.puedoPedir || !cuentasLibres().length) { cerrar(); return; }
    ponerHoras(franja);
    ponerCuentas(cuenta);
    alCambiar();
  }

  // Se vuelve del banco, de aceptar el Bizum: la pista puede haber cambiado.
  document.addEventListener('visibilitychange', () => {
    const enCurso = (datos?.reservas || []).some((r) => ['pedida', 'programada', 'intentando'].includes(r.estado));
    if (!document.hidden && enCurso && form.hidden) pantalla.recargar();
  });

  window.vtReservaPista = { cargar, abrir, cerrar, puedoPedir: () => Boolean(datos?.puedoPedir) };
})();
