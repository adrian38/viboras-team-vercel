// El horario de las pistas, para las paginas: de lunes a sabado de 8:00 a
// 21:00 y el domingo de 9:00 a 19:00 (Adrian, 2026-12-07 y 2026-12-12). Es
// la hora de uso: el partido entero tiene que caber dentro.
//
// Es la misma regla que api/_horario.js, que es quien la exige; esta copia
// existe porque las paginas son estaticas. Si cambia una, cambia la otra.
// Detalle: ai_context/horario_de_pistas.md
//
// La usan /partido-nuevo (horas de empezar), /apocalipsis-nuevo (empieza y
// acaba) y /day (las franjas de una hora).
(function () {
  const HORARIO = { diario: [8, 21], domingo: [9, 19] };
  const fechaMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
  const hoy = () => fechaMadrid.format(new Date());

  // Acepta AAAA-MM-DD, que es lo que da el calendario de la app.
  function horarioDelDia(fecha) {
    const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha || ''));
    if (!p) return null;
    const domingo = new Date(Date.UTC(Number(p[1]), Number(p[2]) - 1, Number(p[3]))).getUTCDay() === 0;
    const [abre, cierra] = domingo ? HORARIO.domingo : HORARIO.diario;
    return { abre: abre * 60, cierra: cierra * 60, domingo };
  }

  // «08:00», como piden los <select> de hora; `corta` da «8:00», como /day.
  function comoHora(min, corta) {
    const h = String(Math.floor(min / 60));
    return `${corta ? h : h.padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  }

  // Las horas en punto entre `desde` y `hasta` minutos despues de abrir y
  // antes de cerrar: horas(fecha, 0, 60) son las de empezar algo de una hora
  // como poco, horas(fecha, 60, 0) las de acabarlo.
  function horas(fecha, trasAbrir, antesDeCerrar, corta) {
    const h = horarioDelDia(fecha);
    if (!h) return [];
    const lista = [];
    for (let m = h.abre + trasAbrir; m <= h.cierra - antesDeCerrar; m += 60) lista.push(comoHora(m, corta));
    return lista;
  }

  function cabe(fecha, inicio, duracion) {
    const h = horarioDelDia(fecha);
    const p = /^(\d{1,2}):(\d{2})$/.exec(String(inicio || ''));
    if (!h || !p) return false;
    const ini = Number(p[1]) * 60 + Number(p[2]);
    return ini >= h.abre && ini + duracion <= h.cierra;
  }

  function dice(fecha) {
    const h = horarioDelDia(fecha);
    if (!h) return '';
    return `${h.domingo ? 'el domingo' : 'de lunes a sábado'}, de ${comoHora(h.abre, true)} a ${comoHora(h.cierra, true)}`;
  }

  window.vtHorario = { hoy, horarioDelDia, horas, cabe, dice };
})();
