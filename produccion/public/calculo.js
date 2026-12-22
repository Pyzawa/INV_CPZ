// Cálculos y validaciones de una producción. Los usan el navegador y el servidor. Todo en kg.

export const redondear = (n) => Math.round(n * 1000) / 1000;

export function numero(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = typeof valor === 'number' ? valor : Number(String(valor).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

export function hoyEnChile(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(ahora);
}

const esSi = (v) => v === true || v === 'TRUE' || v === 'VERDADERO';

export function calcular(registro, materia) {
  const recibido = numero(registro.peso_recibido) || 0;
  const descongelado = numero(registro.peso_descongelado);
  const merma = numero(registro.merma) || 0;
  const envases = numero(registro.envases) || 0;
  const bruto = (registro.formatos || []).reduce((s, f) => s + (numero(f.peso) || 0), 0);
  const procesado = redondear(bruto - envases);
  const base = descongelado || recibido;
  // Hummus, manjar, arroz cocido: el producto lleva agua u otros ingredientes y puede pesar más que la materia prima.
  const agregaPeso = esSi(materia?.agrega_peso);
  const rendimiento = recibido > 0 && procesado > 0 ? procesado / recibido : null;
  const esperado = numero(materia?.rendimiento_esperado);
  const tolerancia = numero(materia?.tolerancia) ?? 0.05;

  let estado = 'sin_datos';
  if (rendimiento !== null) {
    if (!agregaPeso && procesado + merma > base * 1.02) estado = 'sobra';
    else if (!esperado) estado = 'sin_referencia';
    else if (rendimiento < esperado - tolerancia) estado = 'bajo';
    else if (rendimiento > esperado + tolerancia) estado = 'alto';
    else estado = 'normal';
  }
  return {
    procesado,
    perdida_descongelado: descongelado ? redondear(recibido - descongelado) : null,
    sin_explicar: agregaPeso ? null : redondear(base - merma - procesado),
    rendimiento,
    esperado: esperado || null,
    estado,
  };
}

// Devuelve { errores: { campo: mensaje } }. Un registro con errores no se guarda.
export function validar(registro, materia, hoy = hoyEnChile()) {
  const e = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(registro.fecha || '')) e.fecha = 'Elige la fecha de producción.';
  else if (registro.fecha > hoy) e.fecha = 'La fecha no puede ser futura.';
  if (!registro.responsable) e.responsable = 'Elige quién hizo la producción.';
  if (!materia) e.materia_id = 'Elige la materia prima.';

  const recibido = numero(registro.peso_recibido);
  if (!(recibido > 0)) e.peso_recibido = 'Escribe el peso recibido en kg.';
  for (const campo of ['peso_factura', 'peso_descongelado', 'merma', 'envases']) {
    const n = numero(registro[campo]);
    if (n !== null && !(n >= 0)) e[campo] = 'Escribe un número válido en kg.';
  }
  const merma = numero(registro.merma);
  if (recibido > 0 && merma > recibido) e.merma = 'La merma supera el peso recibido. ¿La escribiste en gramos?';
  const descongelado = numero(registro.peso_descongelado);
  if (recibido > 0 && descongelado > recibido * 1.02) e.peso_descongelado = 'No puede pesar más que lo recibido.';

  const usados = (registro.formatos || []).filter((f) => [f.unidades, f.porciones, f.peso].some((v) => numero(v)));
  if (!usados.length) e.formatos = 'Registra al menos un formato con su peso.';
  for (const f of registro.formatos || []) {
    const [u, p, kg] = [f.unidades, f.porciones, f.peso].map(numero);
    const clave = `formato:${f.formato_id}`;
    if ([u, p, kg].some((n) => n !== null && !(n >= 0))) e[clave] = 'Hay un número que no es válido.';
    else if ((u || p) && !kg) e[clave] = 'Falta el peso en kg.';
    else if (recibido > 0 && kg > recibido * (esSi(materia?.agrega_peso) ? 10 : 1.1)) e[clave] = 'Pesa más que lo recibido. ¿Lo escribiste en gramos?';
  }
  return e;
}
