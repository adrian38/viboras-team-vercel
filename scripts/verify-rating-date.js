import fs from 'node:fs';
import vm from 'node:vm';

const sandbox = { window: {}, fetch: () => Promise.resolve({ ok: true, json: () => ({ names: [] }) }) };
vm.createContext(sandbox);
for (const f of ['vt-glicko.js', 'vt-rating-datos.js']) vm.runInContext(fs.readFileSync(`front/comun/${f}`, 'utf8'), sandbox);

// El dia de Madrid, no el UTC ni el del equipo.
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const bounds = sandbox.window.vtRatingDatos.getDateBoundsFromMatches([{ date: '2026-09-10' }]);
if (bounds.min !== '2026-09-10' || bounds.max !== today) {
  throw new Error(`Limites incorrectos: ${JSON.stringify(bounds)}`);
}
console.log(JSON.stringify(bounds));
