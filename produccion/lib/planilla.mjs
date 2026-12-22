import { ErrorApi, variable } from './sesion.mjs';

// Única puerta a la Google Sheets: el Apps Script publicado, protegido por un secreto que solo conoce el servidor.
export async function planilla(accion, datos = {}, espera = 25_000) {
  let respuesta;
  try {
    respuesta = await fetch(variable('APPS_SCRIPT_URL'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secreto: variable('APPS_SCRIPT_SECRETO'), accion, datos }),
      signal: AbortSignal.timeout(espera),
    });
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    console.error('Apps Script', error);
    throw new ErrorApi(502, 'No se pudo conectar con la planilla. Intenta otra vez.');
  }
  const texto = await respuesta.text();
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    console.error('Apps Script respondió algo que no es JSON', respuesta.status, texto.slice(0, 200));
    throw new ErrorApi(502, 'La planilla no respondió bien. Revisa que el Apps Script esté publicado para "Cualquier usuario".');
  }
  if (!json.ok) throw new ErrorApi(json.estado || 502, json.error || 'La planilla rechazó la operación.');
  return json.datos;
}
