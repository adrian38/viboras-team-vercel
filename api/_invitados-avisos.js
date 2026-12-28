// Un invitado que deja un amistoso sin empezar, por «Quitar a alguien» o
// porque un administrador borro su ficha: lo saben los que juegan y, si
// estaba completo, quien esperaba plaza. Un aviso que falla no tumba lo hecho.
import { crearAviso } from './_avisos.js';
import { partidoDice } from './_partidos-avisos.js';
import { avisarPlazaLibre } from './_partidos-editar.js';
import { jugadoresDe, enEsperaDe } from './_amistosos.js';

// `estaba`: cuantas plazas habia ocupadas antes de salir el.
export async function avisarInvitadoFuera(partido, nombre, user, estaba) {
  try {
    const quien = user.player_name || 'Alguien';
    const otros = (await jugadoresDe(partido.id)).filter((id) => id !== user.player_id);
    await crearAviso(otros, `${quien} ha quitado a ${nombre} (invitado) del partido del ${partidoDice(partido)}.`, `/partido?id=${partido.id}`);
    if (estaba === 4) await avisarPlazaLibre(partido, await enEsperaDe(partido.id));
  } catch (err) {
    console.error('Aviso de invitado fuera', err);
  }
}
