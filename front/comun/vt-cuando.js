// Un instante de la base, dicho en hora de Madrid sea cual sea la del movil.
// Hasta el 2026-12-28 /tablon y /buzon tenian cada una su copia, con la hora
// del dispositivo: fuera de la peninsula, un aviso salia a otra hora.
//
//   vtCuando.diaYHora(cuando)  «28/12/2026, 19:30»
//   vtCuando.dia(cuando)       «28/12/2026»
(function publicarCuando(global) {
  const DIA = { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' };
  const dia = (cuando) => new Date(cuando).toLocaleDateString('es-ES', DIA);
  const diaYHora = (cuando) => new Date(cuando).toLocaleString('es-ES', { ...DIA, hour: '2-digit', minute: '2-digit' });

  global.vtCuando = Object.freeze({ dia, diaYHora });
})(window);
