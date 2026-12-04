(function publicarRatingDatos(global) {
  function getDateBoundsFromMatches(matches) {
    const isoToday = new Date().toISOString().split('T')[0];
    const dates = Array.from(new Set(
      (matches || []).map((m) => m && m.date).filter(Boolean)
    )).filter((date) => date <= isoToday).sort();
    return { min: dates[0] || isoToday, max: isoToday };
  }

  function filterMatchesForCutoff(allMatches, cutoffIso) {
    if (!allMatches) return [];
    let cutoff = cutoffIso;
    if (!cutoff) {
      const dates = allMatches.map((m) => m.date).filter(Boolean).sort();
      cutoff = dates.length ? dates[dates.length - 1] : new Date().toISOString().split('T')[0];
    }
    const threshold = '2026-09-01';
    return allMatches.filter((m) => {
      if (!m || !m.date || m.date > cutoff) return false;
      const type = String(m.event_type || '').toLowerCase();
      const eventId = m.event_id == null ? null : Number(m.event_id);
      if (cutoff >= threshold) {
        return ['ranked', 'grupo_liga', 'pozo', 'compas', 'doble_ko', 'apocalipsis'].includes(type)
          && eventId !== 23 && eventId !== 24;
      }
      if (type === 'legacy') return true;
      if (type === 'pozo') return eventId === 23 || eventId === 24;
      return ['ranked', 'grupo_liga', 'compas', 'doble_ko'].includes(type);
    });
  }

  function loadNames() {
    return fetch('/api/read?action=getNames')
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then((data) => (data && data.names) ? data.names : [])
      .catch(() => []);
  }

  global.vtRatingDatos = Object.freeze({
    getDateBoundsFromMatches,
    filterMatchesForCutoff,
    loadNames
  });
})(window);
