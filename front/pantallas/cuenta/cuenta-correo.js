// Lo que en /cuenta va por correo: pedir el enlace para restablecer la
// contrasena, usarlo, y confirmar el correo con el enlace del alta.
//
// Fichero aparte para no engordar el JavaScript de cuenta.html
// (ai_context/tamano_del_codigo_y_trinquete.md). Usa sus funciones globales
// $, mostrarAviso, limpiarAviso y conBoton: este script es defer y corre
// cuando el de la pagina ya las ha definido.
//
// Detalle: ai_context/cuentas_y_sesiones.md
(function () {
  var parametros = new URLSearchParams(location.search);
  var tokenRestablecer = parametros.get('restablecer');
  var tokenVerificar = parametros.get('verificar');

  // El token no se queda en la barra ni en el historial: quien coja el movil
  // despues no debe poder volver a abrirlo.
  if (tokenRestablecer || tokenVerificar) {
    history.replaceState(null, '', location.pathname);
  }

  // vtApi.pedir: tambien un fallo de red llega como Error con su mensaje.
  async function llamarCorreo(action, datos) {
    try {
      return await vtApi.pedir('/api/correo?action=' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos)
      }, 'No se pudo completar. Mira la conexión y vuelve a intentarlo.');
    } catch (error) {
      // conBoton ensena e.texto, igual que con los errores de llamar().
      error.texto = error.message;
      throw error;
    }
  }

  // Solo uno de los cuatro formularios a la vista.
  function soloFormulario(id) {
    ['formEntrar', 'formAlta', 'formOlvido', 'formRestablecer'].forEach(function (f) {
      $(f).hidden = f !== id;
    });
    document.querySelector('.pestanas').hidden = id === 'formOlvido' || id === 'formRestablecer';
  }

  $('btnOlvido').onclick = function () {
    limpiarAviso();
    $('olvidoCorreo').value = $('entrarCorreo').value;
    soloFormulario('formOlvido');
    $('olvidoCorreo').focus();
  };

  $('btnOlvidoVolver').onclick = function () {
    limpiarAviso();
    soloFormulario('formEntrar');
  };

  $('formOlvido').onsubmit = function (ev) {
    ev.preventDefault();
    conBoton($('btnOlvidoEnviar'), 'Enviando…', async function () {
      limpiarAviso();
      var json = await llamarCorreo('requestReset', { email: $('olvidoCorreo').value });
      mostrarAviso(json.message, true);
    });
  };

  $('formRestablecer').onsubmit = function (ev) {
    ev.preventDefault();
    conBoton($('btnRestablecer'), 'Guardando…', async function () {
      limpiarAviso();
      var json = await llamarCorreo('resetPassword', {
        token: tokenRestablecer,
        password: $('restablecerPassword').value
      }).catch(function (e) {
        // Enlace gastado o caducado: el mensaje dice «Pide otro», y aqui se pide.
        // Una clave corta la para antes el formulario (minlength).
        if (e.status === 400) { $('formRestablecer').reset(); soloFormulario('formOlvido'); }
        throw e;
      });
      tokenRestablecer = null;
      $('formRestablecer').reset();
      soloFormulario('formEntrar');
      mostrarAviso(json.message, true);
    });
  };

  // Despues de pintarSesion, que decide que panel se ve: el enlace de
  // restablecer manda aunque hubiera una sesion abierta en este navegador.
  function alCargar() {
    if (tokenRestablecer) {
      $('panelSesion').hidden = true;
      $('panelAcceso').hidden = false;
      soloFormulario('formRestablecer');
      $('restablecerPassword').focus();
    }
    if (tokenVerificar) {
      llamarCorreo('verifyEmail', { token: tokenVerificar })
        .then(function (json) { mostrarAviso(json.message, true); })
        .catch(function (e) { mostrarAviso(e.message); });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    window.vtMe.then(alCargar);
  });
})();
