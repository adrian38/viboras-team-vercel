// Consultas a Postgres sin librerias: el protocolo de Postgres a mano, sobre
// los modulos `net`, `tls` y `crypto` que Node trae de serie. Asi la carpeta
// se puede copiar a otro ordenador y funcionar con Node a secas, sin
// `npm install`. Hasta el 2026-12-10 hablaba el HTTP de Neon; Supabase no
// tiene ese endpoint, pero si el protocolo normal.
//
// Todas las consultas van en una sola transaccion abierta con
// `BEGIN READ ONLY`: Postgres rechaza por su cuenta cualquier escritura,
// venga de donde venga. No es confianza en que el SQL de aqui sea un SELECT.
//
// La conexion va siempre cifrada (TLS); sin cifrado, no se conecta. El
// certificado no se verifica: Supabase firma con su propia CA, que no esta en
// el almacen de Node.
//
// Detalle: ai_context/exportar_encuestas_desde_el_escritorio.md
import net from 'node:net';
import tls from 'node:tls';
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

function datosDe(conexion) {
  let url;
  try {
    url = new URL(conexion.trim());
  } catch {
    throw new Error('La cadena de conexion no parece una URL de Postgres.');
  }
  if (!/^postgres(ql)?:$/.test(url.protocol) || !url.hostname) {
    throw new Error('La cadena de conexion no parece una URL de Postgres.');
  }
  return {
    host: url.hostname,
    puerto: Number(url.port) || 5432,
    usuario: decodeURIComponent(url.username),
    clave: decodeURIComponent(url.password),
    base: decodeURIComponent(url.pathname.slice(1)) || 'postgres'
  };
}

// Un mensaje del protocolo: tipo (un byte, o ninguno en el de arranque),
// longitud de cuatro bytes que se cuenta a si misma, y el cuerpo.
function mensaje(tipo, cuerpo) {
  const largo = Buffer.alloc(4);
  largo.writeInt32BE(cuerpo.length + 4);
  return Buffer.concat([tipo ? Buffer.from(tipo) : Buffer.alloc(0), largo, cuerpo]);
}

const cadena = (texto) => Buffer.from(`${texto}\0`, 'utf8');

// Lee los mensajes que llegan por el socket, troceados como lleguen.
function lector(socket) {
  let pendiente = Buffer.alloc(0);
  const cola = [];
  let esperando = null;
  let fallo = null;
  const entregar = () => {
    while (esperando && (cola.length || fallo)) {
      const { resolver, rechazar } = esperando;
      esperando = null;
      if (cola.length) resolver(cola.shift()); else rechazar(fallo);
    }
  };
  socket.on('data', (trozo) => {
    pendiente = Buffer.concat([pendiente, trozo]);
    while (pendiente.length >= 5 && pendiente.length >= 1 + pendiente.readInt32BE(1)) {
      const fin = 1 + pendiente.readInt32BE(1);
      cola.push({ tipo: String.fromCharCode(pendiente[0]), cuerpo: pendiente.subarray(5, fin) });
      pendiente = pendiente.subarray(fin);
    }
    entregar();
  });
  const cerrar = (error) => { fallo = fallo || error; entregar(); };
  socket.on('error', cerrar);
  socket.on('close', () => cerrar(new Error('La base cerro la conexion.')));
  return () => new Promise((resolver, rechazar) => { esperando = { resolver, rechazar }; entregar(); });
}

function errorDeLaBase(cuerpo) {
  const campos = {};
  let i = 0;
  while (i < cuerpo.length && cuerpo[i] !== 0) {
    const fin = cuerpo.indexOf(0, i + 1);
    campos[String.fromCharCode(cuerpo[i])] = cuerpo.toString('utf8', i + 1, fin);
    i = fin + 1;
  }
  return new Error(`La base respondio: ${campos.M || 'error sin mensaje'}`);
}

// Pide TLS antes que nada; si el servidor no lo ofrece, no se sigue.
function abrirCifrado({ host, puerto }) {
  return new Promise((resolver, rechazar) => {
    const crudo = net.connect(puerto, host);
    crudo.once('error', rechazar);
    crudo.once('connect', () => {
      const peticion = Buffer.alloc(8);
      peticion.writeInt32BE(8);
      peticion.writeInt32BE(80877103, 4);
      crudo.write(peticion);
    });
    crudo.once('data', (respuesta) => {
      if (respuesta[0] !== 0x53) { crudo.destroy(); rechazar(new Error('La base no acepta conexiones cifradas.')); return; }
      const seguro = tls.connect({ socket: crudo, servername: host, rejectUnauthorized: false });
      seguro.once('secureConnect', () => resolver(seguro));
      seguro.once('error', rechazar);
    });
  });
}

const hmac = (clave, texto) => createHmac('sha256', clave).update(texto).digest();

// SCRAM-SHA-256 (RFC 5802/7677), la autenticacion de Supabase.
async function scram(socket, leer, clave) {
  const nonce = randomBytes(18).toString('base64');
  const primeroCliente = `n=*,r=${nonce}`;
  const inicial = Buffer.from(`n,,${primeroCliente}`);
  const largo = Buffer.alloc(4);
  largo.writeInt32BE(inicial.length);
  socket.write(mensaje('p', Buffer.concat([cadena('SCRAM-SHA-256'), largo, inicial])));
  const reto = await esperarAutenticacion(leer, 11);
  const primeroServidor = reto.toString('utf8');
  const partes = Object.fromEntries(primeroServidor.split(',').map((p) => [p[0], p.slice(2)]));
  if (!partes.r || !partes.r.startsWith(nonce)) throw new Error('La base respondio un reto SCRAM invalido.');
  const salada = pbkdf2Sync(clave.normalize('NFKC'), Buffer.from(partes.s, 'base64'), Number(partes.i), 32, 'sha256');
  const claveCliente = hmac(salada, 'Client Key');
  const finalSinPrueba = `c=biws,r=${partes.r}`;
  const autenticacion = `${primeroCliente},${primeroServidor},${finalSinPrueba}`;
  const firma = hmac(createHash('sha256').update(claveCliente).digest(), autenticacion);
  const prueba = Buffer.from(claveCliente.map((b, i) => b ^ firma[i])).toString('base64');
  socket.write(mensaje('p', Buffer.from(`${finalSinPrueba},p=${prueba}`)));
  const final = (await esperarAutenticacion(leer, 12)).toString('utf8');
  const esperada = hmac(hmac(salada, 'Server Key'), autenticacion).toString('base64');
  if (final !== `v=${esperada}`) throw new Error('La firma de la base no cuadra: no sigo.');
}

async function esperarAutenticacion(leer, codigo) {
  const m = await leer();
  if (m.tipo === 'E') throw errorDeLaBase(m.cuerpo);
  if (m.tipo !== 'R' || m.cuerpo.readInt32BE(0) !== codigo) throw new Error('La base respondio algo inesperado al autenticar.');
  return m.cuerpo.subarray(4);
}

async function autenticar(socket, leer, datos) {
  const m = await leer();
  if (m.tipo === 'E') throw errorDeLaBase(m.cuerpo);
  const codigo = m.tipo === 'R' ? m.cuerpo.readInt32BE(0) : -1;
  if (codigo === 10) await scram(socket, leer, datos.clave);
  else if (codigo === 5) {
    const interior = createHash('md5').update(datos.clave + datos.usuario).digest('hex');
    const sal = m.cuerpo.subarray(4, 8);
    const hash = createHash('md5').update(Buffer.concat([Buffer.from(interior), sal])).digest('hex');
    socket.write(mensaje('p', cadena(`md5${hash}`)));
  } else if (codigo === 3) socket.write(mensaje('p', cadena(datos.clave)));
  else if (codigo !== 0) throw new Error('La base pide una autenticacion que no se soporta.');
  if (codigo !== 0) await esperarAutenticacion(leer, 0);
  for (let s = await leer(); s.tipo !== 'Z'; s = await leer()) {
    if (s.tipo === 'E') throw errorDeLaBase(s.cuerpo);
  }
}

async function conectar(conexion) {
  const datos = datosDe(conexion);
  const socket = await abrirCifrado(datos);
  const leer = lector(socket);
  const cuerpo = Buffer.alloc(4);
  cuerpo.writeInt32BE(196608);
  const parametros = ['user', datos.usuario, 'database', datos.base, 'application_name', 'exportar-encuestas'];
  socket.write(mensaje('', Buffer.concat([cuerpo, ...parametros.map(cadena), Buffer.from([0])])));
  await autenticar(socket, leer, datos);
  return { socket, leer };
}

// RowDescription: nombre y tipo (OID) de cada columna.
function columnas(cuerpo) {
  const campos = [];
  let i = 2;
  for (let n = 0; n < cuerpo.readInt16BE(0); n += 1) {
    const fin = cuerpo.indexOf(0, i);
    campos.push({ name: cuerpo.toString('utf8', i, fin), dataTypeID: cuerpo.readInt32BE(fin + 7) });
    i = fin + 19;
  }
  return campos;
}

// DataRow: cada valor llega como texto, o como nulo.
function fila(cuerpo, campos) {
  const objeto = {};
  let i = 2;
  for (const campo of campos) {
    const largo = cuerpo.readInt32BE(i);
    objeto[campo.name] = largo < 0 ? null : cuerpo.toString('utf8', i + 4, i + 4 + largo);
    i += 4 + Math.max(largo, 0);
  }
  return objeto;
}

async function leerResultados(leer) {
  const resultados = [];
  let actual = { filas: [], campos: [] };
  let error = null;
  for (let m = await leer(); m.tipo !== 'Z'; m = await leer()) {
    if (m.tipo === 'T') actual.campos = columnas(m.cuerpo);
    else if (m.tipo === 'D') actual.filas.push(fila(m.cuerpo, actual.campos));
    else if (m.tipo === 'C' || m.tipo === 'I') { resultados.push(actual); actual = { filas: [], campos: [] }; }
    else if (m.tipo === 'E') error = error || errorDeLaBase(m.cuerpo);
  }
  if (error) throw error;
  return resultados;
}

// Devuelve, por consulta y en el mismo orden, sus filas y sus columnas con el
// tipo que declara la base (`dataTypeID`), que es lo que distingue un numero
// de un texto: el protocolo manda todos los valores como texto.
export async function consultarSoloLectura(conexion, consultas) {
  const { socket, leer } = await conectar(conexion);
  try {
    const lote = ['BEGIN READ ONLY', ...consultas.map((q) => q.trim().replace(/;\s*$/, '')), 'COMMIT'].join(';\n');
    socket.write(mensaje('Q', cadena(lote)));
    const resultados = await leerResultados(leer);
    if (resultados.length !== consultas.length + 2) throw new Error('La base devolvio un numero de resultados inesperado.');
    return resultados.slice(1, -1);
  } finally {
    socket.end(mensaje('X', Buffer.alloc(0)));
  }
}

// Se pregunta a Postgres, no se da por hecho: si la transaccion no esta en
// solo lectura, el script para antes de leer nada.
export async function comprobarSoloLectura(conexion) {
  const [base, lectura] = await consultarSoloLectura(conexion, [
    'SELECT current_database() AS base',
    'SHOW transaction_read_only'
  ]);
  if (lectura.filas[0].transaction_read_only !== 'on') {
    throw new Error('La conexion no quedo en solo lectura; no sigo.');
  }
  return base.filas[0].base;
}
