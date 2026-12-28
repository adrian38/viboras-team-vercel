// Lo que pinta /rating.
//
// Hasta el 2026-11-01 estas lineas vivian dentro de rating.html. Salen
// aqui sin tocar una coma; el <script> de la pagina las carga en el mismo
// sitio y sin defer, para que el orden de ejecucion no cambie.

// ============================================================================
// GLICKO ENGINE
// ============================================================================

// El motor vive en /front/vt-glicko.js, uno solo para las tres paginas que lo
// usan. Se traen sus nombres a este ambito para que el resto del fichero
// siga leyendose igual que cuando el motor estaba pegado aqui.
const {
  Q,
  C_DAILY,
  INITIAL_RATING,
  INITIAL_RD,
  MIN_RD,
  MAX_RD,
  GlickoPlayer,
  g,
  expected,
  decayAllPlayersOneDay,
  getPlayerOrCreate,
  getTeamState,
  getEffectiveObservationR,
  getEffectiveObservationRd,
  clamp,
  getReliabilityWeight,
  updatePeriod
} = window.vtGlicko;

// El bucle de dias tambien vive en /front/vt-glicko.js: era el mismo en las dos
// paginas salvo tres lineas, que ahora son dos ganchos y un parametro.
const calculateEngineRatings = window.vtGlicko.calcularRatings;
const {
  getDateBoundsFromMatches,
  filterMatchesForCutoff,
  loadNames
} = window.vtRatingDatos;

// ============================================================================
// DATA FETCHING & UI RENDER
// ============================================================================

let cachedEntries = [];

// Leer los partidos del API tambien vive en /front/vt-glicko.js.
const fetchMatches = window.vtGlicko.leerPartidos;

function configureDateInput(matches) {
  const input = document.getElementById('ratingDate');
  if (!input) return;
  const bounds = getDateBoundsFromMatches(matches);
  input.min = bounds.min;
  input.max = bounds.max;
  // La fecha y los demás filtros, de la URL si los trae (vt-estado-url.js):
  // «Atrás» desde /players o /rating-info vuelve con ellos puestos.
  const fecha = vtEstadoUrl.leer('fecha');
  input.value = fecha && fecha >= bounds.min && fecha <= bounds.max ? fecha : bounds.max;
  window.vtControles?.actualizar(input);
  document.getElementById('toggleInactive').checked = vtEstadoUrl.leer('inactivos') === '1';
  document.getElementById('toggleShowRD').checked = vtEstadoUrl.leer('rd') === '1';
  const fiabilidad = document.getElementById('minReliability');
  const pedida = vtEstadoUrl.leer('fiabilidad');
  if (pedida && [...fiabilidad.options].some((o) => o.value === pedida)) {
    fiabilidad.value = pedida;
    window.vtControles?.actualizar(fiabilidad);
  }
}

function computeRatings(entries, includeInactive = false, minReliability = 'any') {
  const registered = (!includeInactive && window._registeredNames && window._registeredNames.size > 0) ? window._registeredNames : null;

  let filtered = registered
    ? entries.filter(e => registered.has(e.name))
    : entries;

  if (minReliability !== 'any') {
    filtered = filtered.filter(e => {
      const rd = Number(e.rd);
      if (!Number.isFinite(rd)) return false;

      if (minReliability === 'very_low') return rd < 350;
      if (minReliability === 'low') return rd < 250;
      if (minReliability === 'medium') return rd < 190;
      if (minReliability === 'high') return rd < 140;
      return true;
    });
  }

  filtered.sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base', numeric: true });
  });

  const out = [];
  for (let i = 0; i < filtered.length; i++) {
    const e = filtered[i];
    let rank;
    if (i === 0) rank = 1;
    else if (filtered[i].rating === filtered[i - 1].rating) rank = out[i - 1].rank;
    else rank = i + 1;
    out.push({ rank, rating: e.rating, name: e.name, rd: e.rd });
  }
  return out;
}

// getFiabilidadConfig y TIER_DEFINITIONS viven en /front/vt-categorias.js, que
// los publica como globales: los usan esta tabla, rating-export.js y la
// tarjeta de /cuenta (ai_context/categorias_de_rating.md).

function renderTable(rows) {
  if (!rows || rows.length === 0) {
    document.getElementById('ratingContainer').innerHTML = '<p class="vt-vacio">No hay jugadores que coincidan con los filtros.</p>';
    return;
  }

  function formatRating(num) {
    if (num === undefined || num === null || !Number.isFinite(num)) return '-';
    return num.toFixed(2).replace('.', ',');
  }

  const html = [];

  for (const tier of TIER_DEFINITIONS) {
    const tierRows = rows.filter(r => r.rating > tier.min && r.rating <= tier.max);
    if (tierRows.length === 0) continue;

    html.push(`
      <div class="tier-section tier-${tier.key}">
        <div class="tier-title">
          <span class="vt-sec-title">${tier.title}</span>
          <span class="tier-subtitle">${tier.rangeText}</span>
        </div>
        <table class="vt-table" aria-label="Rating ${tier.title}">
          <thead>
            <tr>
              <th class="rank-col">Pos</th>
              <th>Jugador</th>
              <th class="rating-col">Rating</th>
              <th class="fiabilidad-col">Fiabilidad</th>
            </tr>
          </thead>
          <tbody>
    `);

    for (const r of tierRows) {
      const { bars, tone, label } = getFiabilidadConfig(r.rd);
      const ratingFormatted = formatRating(r.rating);

      let segmentsHtml = '';
      for (let i = 1; i <= 5; i++) {
        const activeClass = i <= bars ? ` progress-segment--${tone}` : '';
        segmentsHtml += `<span class="progress-segment${activeClass}"></span>`;
      }

      const progressHtml = `
        <div class="progress-segmented" role="img" aria-label="${label}" title="${label}">
          ${segmentsHtml}
        </div>
      `;

      const showRD = (document.getElementById('toggleShowRD') && document.getElementById('toggleShowRD').checked) ? true : false;
      let reliabilityHtml;
      if (showRD) {
        const rdVal = (r.rd === undefined || r.rd === null || !Number.isFinite(Number(r.rd))) ? '-' : Number(Number(r.rd)).toFixed(2).replace('.', ',');
        reliabilityHtml = `<div class="reliability-number">${rdVal}</div>`;
      } else {
        reliabilityHtml = progressHtml;
      }

      const playerLink = `/players?player=${encodeURIComponent(r.name)}&volver=${encodeURIComponent(vtEstadoUrl.aqui())}`;

      html.push(`<tr>
        <td class="rank-col">${r.rank}</td>
        <td class="name-col"><a href="${playerLink}">${escapeHtml(r.name)}</a></td>
        <td class="rating-col vt-cifra">${ratingFormatted}</td>
        <td class="fiabilidad-col">${reliabilityHtml}</td>
      </tr>`);
    }

    html.push(`
          </tbody>
        </table>
      </div>
    `);
  }

  document.getElementById('ratingContainer').innerHTML = html.join('');
}

function handleFilterChange() {
  const showInactive = document.getElementById('toggleInactive').checked;
  const minReliability = document.getElementById('minReliability').value;
  const dateSel = document.getElementById('ratingDate');
  const selected = dateSel ? dateSel.value : 'latest';
  vtEstadoUrl.poner({
    fecha: dateSel && selected !== dateSel.max ? selected : null,
    inactivos: showInactive ? '1' : null,
    fiabilidad: minReliability === 'any' ? null : minReliability,
    rd: document.getElementById('toggleShowRD').checked ? '1' : null
  });

  const names = window._allNames || [];
  const allMatches = window._allMatches || [];
  const matchesForDate = filterMatchesForCutoff(allMatches, selected);

  cachedEntries = calculateEngineRatings(names, matchesForDate, selected);

  const ranked = computeRatings(cachedEntries, showInactive, minReliability);
  renderTable(ranked);
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

async function init() {
  const cargado = await Promise.all([
    loadNames(),
    fetchMatches(), window.vtNivel.listo, window.vtInicial.listo
  ]).catch((e) => { console.error('Could not load ratings', e); return null; });
  if (!cargado) {
    vtCargando.fallo(document.getElementById('ratingContainer'), 'No se pudo cargar el rating.', init);
    return;
  }
  const [names, matches] = cargado;

  window._registeredNames = new Set((names || []).map(n => String(n).trim()).filter(Boolean));
  window._allNames = names || [];
  window._allMatches = matches || [];

  configureDateInput(window._allMatches);

  handleFilterChange();
}

vtCargando.arranque(init, 'Calculando el rating');
