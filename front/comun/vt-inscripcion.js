// El borrador de Inscripción y el API de alta aceptan los mismos valores.
export const OPCIONES = {
  bkTest: ['si', 'no'],
  bkLevel: ['iniciacion', 'intermedio', 'avanzado', 'entreno'],
  league: ['si', 'no'],
  tournaments: ['si', 'no'],
  rankingPerWeek: ['ninguno', '1-2', '3-4', '+4'],
  availability: [
    'mananas', 'tardes', 'turnos', 'findes',
    'mananas-findes', 'tardes-findes', 'turnos-findes'
  ]
};

const PREGUNTAS = {
  bkTest: 'si hiciste la prueba de nivel en BK',
  bkLevel: 'tu nivel de Bilbao Kirolak',
  league: 'si te interesa jugar liga',
  tournaments: 'si te interesa jugar torneos',
  rankingPerWeek: 'cuántos partidos de ranking jugarías a la semana',
  availability: 'tu disponibilidad'
};

const fallo = (message, campo) => ({ error: 'bad_form', message, campo });

export function validarInscripcion(datos) {
  if (!datos || typeof datos !== 'object') return fallo('Rellena el formulario de inscripción antes de crear la cuenta.');
  const fullName = String(datos.fullName || '').trim().replace(/\s+/g, ' ');
  if (fullName.length < 3 || fullName.length > 100 || /[<>"'`&]/.test(fullName)) {
    return fallo('Escribe tu nombre y apellidos.', 'fullName');
  }
  const phone = String(datos.phone || '').trim();
  const digitos = phone.replace(/\D/g, '');
  if (!/^\+?[\d\s.-]+$/.test(phone) || digitos.length < 9 || digitos.length > 15) {
    return fallo('Escribe un teléfono válido para el grupo de WhatsApp.', 'phone');
  }
  const form = { fullName, phone };
  for (const [campo, validas] of Object.entries(OPCIONES)) {
    const valor = String(datos[campo] || '');
    if (!validas.includes(valor)) return fallo(`Falta ${PREGUNTAS[campo]}.`, campo);
    form[campo] = valor;
  }
  return { form };
}
