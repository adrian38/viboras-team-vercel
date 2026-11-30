import fs from 'node:fs';
import vm from 'node:vm';

const sandbox = { window: {}, fetch: () => Promise.resolve({ ok: true, json: () => ({ names: [] }) }) };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('front/comun/vt-rating-datos.js', 'utf8'), sandbox);

const today = new Date().toISOString().split('T')[0];
const bounds = sandbox.window.vtRatingDatos.getDateBoundsFromMatches([{ date: '2026-09-10' }]);
if (bounds.min !== '2026-09-10' || bounds.max !== today) {
  throw new Error(`Limites incorrectos: ${JSON.stringify(bounds)}`);
}
console.log(JSON.stringify(bounds));
