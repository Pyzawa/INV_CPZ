import { calcular, validar } from '../../public/calculo.js';
import { planilla } from '../../lib/planilla.mjs';
import { ErrorApi, exigirRol, manejar } from '../../lib/sesion.mjs';

const DE_REGISTRO = ['catalogo', 'guardar', 'subir_foto'];
const DE_ADMIN = ['listar', 'corregir', 'anular', 'guardar_catalogo'];

async function preparar(registro) {
  if (!registro?.uid) throw new ErrorApi(400, 'El registro no trae identificador.');
  const catalogo = await planilla('catalogo');
  const materia = catalogo.materias.find((m) => String(m.id) === String(registro.materia_id));
  const errores = validar(registro, materia);
  if (Object.keys(errores).length) throw new ErrorApi(422, 'Hay datos por corregir.', errores);
  const formatos = registro.formatos.map((f) => {
    const formato = catalogo.formatos.find((x) => String(x.id) === String(f.formato_id) && String(x.materia_id) === String(materia.id));
    if (!formato) throw new ErrorApi(422, 'Un formato no corresponde a la materia prima.');
    return { ...f, nombre: formato.nombre };
  });
  // El cálculo se rehace aquí: lo que mande el navegador no se da por bueno.
  return { ...registro, formatos, materia, calculo: calcular(registro, materia) };
}

export default manejar(async (req) => {
  const { accion, datos = {} } = await req.json();
  if (DE_REGISTRO.includes(accion)) exigirRol(req, ['registro', 'admin']);
  else if (DE_ADMIN.includes(accion)) exigirRol(req, ['admin']);
  else throw new ErrorApi(400, 'Acción desconocida.');

  if (accion === 'guardar' || accion === 'corregir') return planilla(accion, await preparar(datos));
  return planilla(accion, datos);
});

export const config = { path: '/api/datos' };
