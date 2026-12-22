import { leerFactura } from '../../lib/factura.mjs';
import { planilla } from '../../lib/planilla.mjs';
import { ErrorApi, exigirRol, manejar } from '../../lib/sesion.mjs';

export default manejar(async (req) => {
  exigirRol(req, ['registro', 'admin']);
  const { imagen } = await req.json();
  if (typeof imagen !== 'string' || !imagen) throw new ErrorApi(400, 'No llegó la foto.');
  if (imagen.length > 5_500_000) throw new ErrorApi(413, 'La foto pesa demasiado.');
  // Las funciones de Netlify se cortan a los 60 s: 15 para el catálogo y 40 para la lectura.
  const { materias } = await planilla('catalogo', {}, 15_000);
  return leerFactura(imagen, materias);
});

export const config = {
  path: '/api/leer-factura',
  rateLimit: { windowLimit: 15, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
