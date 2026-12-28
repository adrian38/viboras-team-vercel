// Un instante de la base, dicho en hora de Madrid sea cual sea la del movil.
// Hasta el 2026-12-28 /tablon y /buzon tenian cada una su copia, con la hora
// del dispositivo: fuera de la peninsula, un aviso salia a otra hora.
//
//   vtCuando.diaYHora(cuando)  «28/12/2026, 19:30»
//   vtCuando.dia(cuando)       «28/12/2026»
//   vtCuando.isoDe(fecha)      «2026-12-28» desde «28/12/2026», para ordenar;
//                              '' si no es una fecha
(function publicarCuando(global) {
  const DIA = { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' };
  const dia = (cuando) => new Date(cuando).toLocaleDateString('es-ES', DIA);
  const diaYHora = (cuando) => new Date(cuando).toLocaleString('es-ES', { ...DIA, hour: '2-digit', minute: '2-digit' });
  const isoDe = (fecha) => {
    const p = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(fecha || ''));
    if (p) return `${p[3]}-${p[2].padStart(2, '0')}-${p[1].padStart(2, '0')}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : '';
  };

  global.vtCuando = Object.freeze({ dia, diaYHora, isoDe });
})(window);
