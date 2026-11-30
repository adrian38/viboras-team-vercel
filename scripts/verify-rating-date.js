function getDateBoundsFromMatches(matches, isoToday) {
  const dates = Array.from(new Set((matches || []).map(m => m && m.date).filter(Boolean)))
    .filter(date => date <= isoToday)
    .sort();
  return { min: dates[0] || isoToday, max: isoToday };
}

const bounds = getDateBoundsFromMatches([{ date: '2026-09-10' }], '2026-09-12');
if (bounds.min !== '2026-09-10' || bounds.max !== '2026-09-12') {
  throw new Error(`Limites incorrectos: ${JSON.stringify(bounds)}`);
}
console.log(JSON.stringify(bounds));
