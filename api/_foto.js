// La foto de cada jugador, la de todo circulo de iniciales de la aplicacion.
// La sube cada uno desde /cuenta y solo la suya; la ve quien tenga sesion.
// Detalle: ai_context/fotos_de_jugador.md
//
// Va como data URL en la base, igual que las fotos del tablon: el proyecto no
// tiene almacenamiento de ficheros ([[tablon_de_avisos]]). En tabla propia y
// no en `players`, para que ningun SELECT de jugadores arrastre el base64.
import { sql } from './_sql.js';

// La pagina recorta a cuadrado y reduce a 384 px antes de subir; una foto
// normal sale por unos 40 000 caracteres. Este tope es la red, no el limite
// que se ve. Si cambia, cambia tambien SUBIDA_MAXIMA en front/comun/vt-foto.js.
export const FOTO_MAXIMA = 300000;

let listo = null;

async function crearTabla() {
  await sql`
    CREATE TABLE IF NOT EXISTS player_photos (
      player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      imagen TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
}

export function ensureFotoSchema() {
  if (!listo) listo = crearTabla().catch((err) => { listo = null; throw err; });
  return listo;
}

// La version de la foto, que la pagina pone en la URL (&v=) para que el
// navegador la guarde sin volver a pedirla y la cambie cuando cambia. null
// cuando el jugador no tiene foto: entonces el circulo lleva sus iniciales.
export function versionDeFoto(fecha) {
  return fecha ? new Date(fecha).getTime() : null;
}

// Las mismas filas, cada una con la version de la foto de su jugador en
// `foto` (null si no tiene). `campo` es donde lleva el id del jugador.
export async function conFotos(filas, campo = 'id') {
  const ids = [...new Set(filas.map((f) => f[campo]).filter(Boolean))];
  if (!ids.length) return filas;
  await ensureFotoSchema();
  const { rows } = await sql`SELECT player_id, updated_at FROM player_photos WHERE player_id = ANY(${ids}::int[])`;
  const versiones = new Map(rows.map((r) => [r.player_id, versionDeFoto(r.updated_at)]));
  return filas.map((f) => ({ ...f, foto: versiones.get(f[campo]) || null }));
}

export const fotoDe = async (id) => (await conFotos([{ id }]))[0].foto || null;

// El data URL si vale, null si es «quitarla» y undefined si no sirve.
function fotoValida(foto) {
  if (foto === '' || foto === null) return null;
  const texto = String(foto ?? '');
  if (texto.length > FOTO_MAXIMA) return undefined;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(texto) ? texto : undefined;
}

// POST action=foto { foto: dataURL | '' }. Sobre la ficha de uno mismo y
// ninguna otra: el id sale de la sesion.
export async function guardarFoto(res, user, body) {
  const foto = fotoValida(body?.foto);
  if (foto === undefined) {
    res.status(400).json({ ok: false, error: 'bad_image', message: 'La foto no vale: tiene que ser JPG, PNG o WEBP y pesar menos.' });
    return;
  }
  if (!user.player_id) {
    res.status(409).json({ ok: false, error: 'no_player', message: 'Tu cuenta todavía no tiene jugador asignado.' });
    return;
  }
  await ensureFotoSchema();
  if (foto === null) {
    await sql`DELETE FROM player_photos WHERE player_id = ${user.player_id}`;
    res.status(200).json({ ok: true, foto: null });
    return;
  }
  const { rows } = await sql`
    INSERT INTO player_photos (player_id, imagen, updated_at)
    VALUES (${user.player_id}, ${foto}, now())
    ON CONFLICT (player_id) DO UPDATE SET imagen = EXCLUDED.imagen, updated_at = now()
    RETURNING updated_at`;
  res.status(200).json({ ok: true, foto: versionDeFoto(rows[0].updated_at) });
}

// GET action=foto&id=N: la imagen en bytes, para un <img src>. La cookie de
// sesion viaja sola porque es el mismo origen. Con &v= la URL cambia cada vez
// que cambia la foto, asi que se puede guardar un año sin preguntar.
export async function servirFoto(req, res) {
  const id = Number(req.query?.id);
  await ensureFotoSchema();
  const { rows } = Number.isInteger(id) && id > 0
    ? await sql`SELECT imagen FROM player_photos WHERE player_id = ${id}`
    : { rows: [] };
  const partes = rows.length ? /^data:(image\/[a-z]+);base64,(.*)$/.exec(rows[0].imagen) : null;
  if (!partes) {
    res.setHeader('cache-control', 'no-store');
    res.status(404).json({ ok: false, error: 'not_found' });
    return;
  }
  res.setHeader('content-type', partes[1]);
  res.setHeader('cache-control', req.query?.v ? 'private, max-age=31536000, immutable' : 'private, no-cache');
  res.statusCode = 200;
  res.end(Buffer.from(partes[2], 'base64'));
}
