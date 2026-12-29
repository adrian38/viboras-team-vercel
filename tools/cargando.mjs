// Todo lo que espera al servidor ensena que esta cargando. Esta guarda lo
// defiende.
//
//   node tools/cargando.mjs
//
// El velo lo ponen `vtApi` y `vtPartido.llamar`, que pasan por
// `vtCargando.peticion`. Un `fetch` suelto se lo salta sin dar ningun error: el
// boton se pulsa, no pasa nada durante dos segundos y se lee como roto.
//
// Comprueba:
//
//   1. Que ningun fichero de front/ llame a `fetch` fuera de los de SUELTOS.
//   2. Que `velo: false` solo este en los de SIN_VELO.
//   3. Que toda pagina que carga vt-api.js o vt-partido-tarjeta.js cargue
//      tambien vt-cargando.js, sin el cual las llamadas fallan.
//
// Lo que NO ve: una espera que no es una llamada (preparar una imagen), ni si
// un fetch de SUELTOS sigue mereciendo estar ahi.
//
// Detalle: ai_context/pantalla_de_carga.md
import { readFileSync, readdirSync } from 'node:fs';

// Cuantos `fetch` tiene cada uno y por que no pasan por `peticion`.
const SUELTOS = {
  'front/comun/vt-api.js': [2, 'es la pieza: los envuelve en peticion'],
  'front/comun/vt-partido-tarjeta.js': [1, 'es la pieza: lo envuelve en peticion'],
  'front/comun/auth-client.js': [3, 'la sesion y la bandeja se piden solas; «Limpiar» lleva mientras'],
  'front/comun/avisos-push.js': [1, 'cuenta su estado en su linea o en su dialogo'],
  'front/comun/vt-glicko.js': [1, 'lo carga tambien el servidor; va dentro del arranque'],
  'front/comun/nivel-votos.js': [1, 'lo carga tambien el servidor; va dentro del arranque'],
  'front/comun/rating-inicial.js': [1, 'lo carga tambien el servidor; va dentro del arranque'],
  'front/comun/vt-rating-datos.js': [1, 'va dentro del arranque de /rating y /rating-test']
};

const SIN_VELO = {
  'front/pantallas/tablon/tablon.js': 'la foto llega al deslizar',
  'front/pantallas/statistics/graficas.js': 'la grafica llega al deslizar',
  'front/pantallas/buzon/buzon.js': 'marcar como leidos, que nadie ha pedido'
};

function recorrer(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = `${dir}/${e.name}`;
    if (e.isDirectory()) return recorrer(ruta);
    return /\.(js|html)$/.test(e.name) ? [ruta] : [];
  });
}

const sinComentarios = (t) => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const fallos = [];
const ficheros = recorrer('front');

for (const ruta of ficheros) {
  const texto = sinComentarios(readFileSync(ruta, 'utf8'));
  const hay = (texto.match(/\bfetch\(/g) || []).length;
  const [puede] = SUELTOS[ruta] || [0];
  if (hay !== puede) fallos.push(`${ruta}: ${hay} fetch y se esperaban ${puede}. Usa vtApi, que pone el velo.`);
  if (/velo:\s*false/.test(texto) && !SIN_VELO[ruta]) {
    fallos.push(`${ruta}: «velo: false» sin apuntar en SIN_VELO con su motivo.`);
  }
  if (ruta.endsWith('.html') && /vt-api\.js|vt-partido-tarjeta\.js/.test(texto) && !texto.includes('vt-cargando.js')) {
    fallos.push(`${ruta}: llama al API y no carga vt-cargando.js.`);
  }
}

if (fallos.length) {
  console.error(`Esperas sin «cargando»:\n  ${fallos.join('\n  ')}`);
  process.exit(1);
}
console.log(`Cargando: ${ficheros.length} ficheros, ninguna llamada al API sin su velo.`);
