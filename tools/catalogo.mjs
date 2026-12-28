// Comprueba que ai_context/catalogo_de_componentes.md dice lo que hay.
//
//   node tools/catalogo.mjs
//
// El catalogo es lo primero que se lee antes de tocar algo que se vea. Una
// pieza que no esta en el no da ningun error: simplemente nadie sabe que
// existe, y la pantalla siguiente vuelve a pintar la suya. Asi se juntaron
// seis aspectos distintos para «elige una de estas opciones».
//
// Comprueba, en los dos sentidos:
//
//   1. Cada pieza .vt-* de front/comun/*.css esta nombrada en el catalogo.
//   2. Cada variante (.vt-pieza--variante) sale en una linea de su pieza.
//   3. Cada fichero de front/comun/ esta nombrado.
//   4. Ninguna clase .vt-* nace en el <style> de una pagina: nacen en comun/.
//   5. Lo que el catalogo nombra —clases, vtPieza.metodo, pantallas de
//      ejemplo— existe.
//
// Lo que NO ve: si la descripcion es cierta, si la pantalla de ejemplo sigue
// usando esa pieza, un control pintado en una pagina sin el prefijo vt-, ni
// las clases sin prefijo de vt-perfil, vt-resultados y vt-torneo. Los
// elementos (.vt-pieza__parte) tampoco se exigen: los explica su pieza.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CATALOGO = 'ai_context/catalogo_de_componentes.md';
const COMUN = 'front/comun';
const PANTALLAS = 'front/pantallas';

// Estados que pone y quita el propio script, o piezas de una pagina que ya
// explica otra nota. Nadie las elige, asi que no llevan fila. Una pieza que
// se pueda usar en una pantalla no va aqui: va al catalogo.
const INTERNAS = {
  'vt-cargando-pagina': 'la pone vt-cargando.js en <html> mientras tapa la pagina',
  'vt-cargando--visible': 'el velo ya mostrado, vt-cargando.js',
  'vt-toast--visible': 'el toast ya mostrado, pwa.js',
  'vt-combo--abierto': 'la lista desplegada, vt-combo.js',
  'vt-combo__opcion--activa': 'la opcion con el foco, vt-combo.js',
  'vt-combo__opcion--elegida': 'la opcion elegida, vt-combo.js',
  'vt-dialogo__botones--columna': 'la pide vtDialogo.montar con `columna`',
  'vt-visor--controles': 'la pide vtVisor.abrir con `controles`',
  'vt-partido__plazas--rejilla': 'la elige vtPartido.cuerpo',
  'vt-nav__item--destacado': 'la pestana central, copiada con la barra',
  'vt-splash--lista': 'fase de la bienvenida, splash.js',
  'vt-splash__capa--animando': 'fase de la bienvenida, splash.js',
  'vt-splash__capa--fuera': 'fase de la bienvenida, splash.js'
};

// Clases de una pagina que solo le ponen ancho o margen a una pieza comun. Son
// sitio, no aspecto, y ya llevaban el prefijo cuando nacio esta guarda. No se
// anade ninguna: lo nuevo que sea de la pagina va sin `vt-`.
const SITIO = ['vt-dia-jugador', 'vt-partido__incorporar', 'vt-jugador-grafica'];

const lee = (ruta) => readFileSync(ruta, 'utf8');
const sinComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const clasesDe = (texto) => new Set([...texto.matchAll(/\.(vt-[a-z][\w-]*)/g)].map((m) => m[1]));
// El catalogo escribe `.vt-nav` o `<nav class="vt-nav">`: valen las dos.
const clasesDelCatalogo = (texto) => new Set([...clasesDe(texto),
  ...[...texto.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith('vt-'))]);
const pieza = (clase) => clase.split(/__|--/)[0];

// `.vt-mt-0/xs/sm` son tres clases escritas de una vez.
const desplegar = (texto) => texto.replace(/(\.vt-[a-z]+-)(\w+(?:\/\w+)+)/g,
  (_, raiz, finales) => finales.split('/').map((f) => raiz + f).join(' '));

const ficheros = readdirSync(COMUN);
const css = clasesDe(ficheros.filter((f) => f.endsWith('.css')).map((f) => sinComentarios(lee(join(COMUN, f)))).join('\n'));
const enPaginas = new Set();
const scripts = ficheros.filter((f) => f.endsWith('.js')).map((f) => lee(join(COMUN, f)));
const catalogo = desplegar(lee(CATALOGO));
const enComun = scripts.join('\n');
const enScripts = (clase) => new RegExp(clase + '(?![\\w-])').test(enComun);
const lineas = catalogo.split('\n');
const nombradas = clasesDelCatalogo(catalogo);

function piezasSinFila() {
  const conFila = new Set([...nombradas].map(pieza));
  return [...new Set([...css].map(pieza))]
    .filter((p) => !conFila.has(p) && !INTERNAS[p])
    .map((p) => `.${p}: esta en ${COMUN} y no en el catalogo`);
}

// La fila puede escribir la variante entera o abreviada (`--sm`), pero en una
// linea que hable de su pieza: `--sm` existe en mas de una.
function variantesSinNombrar() {
  return [...css].filter((c) => c.includes('--') && !INTERNAS[c]).filter((clase) => {
    const variante = new RegExp('--' + clase.split('--')[1] + '(?![\\w-])');
    return !lineas.some((l) => [...clasesDelCatalogo(l)].some((c) => pieza(c) === pieza(clase)) && variante.test(l));
  }).map((c) => `.${c}: variante sin nombrar en la fila de .${pieza(c)}`);
}

function ficherosSinNombrar() {
  return ficheros.filter((f) => !new RegExp('(?<![\\w-])' + f.replace('.', '\\.')).test(catalogo))
    .map((f) => `${COMUN}/${f}: no esta en el catalogo`);
}

function nacidasEnUnaPagina() {
  const problemas = [];
  for (const pagina of readdirSync(PANTALLAS)) {
    const dir = join(PANTALLAS, pagina);
    const estilos = readdirSync(dir).map((f) => {
      if (f.endsWith('.css')) return lee(join(dir, f));
      if (!f.endsWith('.html')) return '';
      return [...lee(join(dir, f)).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
    }).join('\n');
    for (const clase of clasesDe(sinComentarios(estilos))) {
      enPaginas.add(clase);
      if (!css.has(clase) && !enScripts(clase) && !SITIO.includes(clase)) problemas.push(`${pagina}: .${clase} nace en la pagina; las vt- nacen en ${COMUN}`);
    }
  }
  return problemas;
}

function nombradasQueNoExisten() {
  const problemas = [];
  for (const clase of nombradas) {
    // `.vt-combo__*` nombra a la familia entera.
    const existe = clase.endsWith('__') ? [...css].some((c) => c.startsWith(clase)) : css.has(clase);
    // Un gancho sin estilo propio (.vt-fecha-campo) vive en el script.
    if (!existe && !enScripts(clase)) problemas.push(`.${clase}: el catalogo la nombra y no existe`);
  }
  for (const [, global, metodo] of catalogo.matchAll(/\b(vt[A-Z][A-Za-z]+)\.([a-zA-Z]+)/g)) {
    const suyo = scripts.find((t) => new RegExp(`(?:window|global)\\.${global} *=`).test(t));
    if (!suyo || !new RegExp(`\\b${metodo}\\b`).test(suyo)) problemas.push(`${global}.${metodo}: el catalogo lo nombra y no existe`);
  }
  for (const [, pagina] of catalogo.matchAll(/`\/([a-z][a-z-]*)`/g)) {
    if (!existsSync(join(PANTALLAS, pagina))) problemas.push(`/${pagina}: el catalogo la pone de ejemplo y no existe`);
  }
  return [...new Set(problemas)];
}

// Una excepcion que ya no excusa nada esconderia la siguiente con su nombre.
const caducadas = () => [...Object.keys(INTERNAS).filter((c) => !css.has(c)), ...SITIO.filter((c) => !enPaginas.has(c))]
  .map((c) => `.${c}: esta perdonada y ya no existe; quitala de tools/catalogo.mjs`);

const problemas = [
  ...piezasSinFila(), ...variantesSinNombrar(), ...ficherosSinNombrar(),
  ...nacidasEnUnaPagina(), ...nombradasQueNoExisten(), ...caducadas()
];

if (problemas.length) {
  console.error(`El catalogo y el codigo no coinciden (${problemas.length}):`);
  for (const p of problemas) console.error(`  - ${p}`);
  console.error(`Se arregla en ${CATALOGO}, con para que sirve la pieza y para que no.`);
  process.exit(1);
}

const piezas = new Set([...css].map(pieza)).size;
console.log(`catalogo: ${piezas} piezas y ${ficheros.length} ficheros comunes, todos con su sitio.`);
