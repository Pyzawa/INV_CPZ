import { ErrorApi, crearToken, manejar, rolSegunClave } from '../../lib/sesion.mjs';

export default manejar(async (req) => {
  const { clave } = await req.json();
  const rol = rolSegunClave(clave || '');
  if (!rol) {
    await new Promise((r) => setTimeout(r, 800)); // frena intentos seguidos
    throw new ErrorApi(401, 'La clave no es correcta.');
  }
  return { rol, token: crearToken(rol) };
});

export const config = {
  path: '/api/sesion',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
