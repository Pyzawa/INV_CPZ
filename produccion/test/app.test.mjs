import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { calcular, hoyEnChile, validar } from '../public/calculo.js';
import { limpiar } from '../lib/factura.mjs';
import { levantar } from './servidor-local.mjs';

const salmon = { id: 'salmon', rendimiento_esperado: 0.95, tolerancia: 0.05 };
const base = (extra) => ({
  uid: crypto.randomUUID(), fecha: '2026-12-01', responsable: 'Persona A', materia_id: 'salmon', peso_factura: '18,29', peso_recibido: '18,2', merma: '0,8',
  formatos: [{ formato_id: 'sal-200', unidades: '', porciones: '60', peso: '12' }, { formato_id: 'sal-tar', unidades: '4', porciones: '40', peso: '4,8' }], ...extra,
});
let s, admin, registro;
const llamar = async (ruta, cuerpo, token) => {
  const r = await fetch(s.url + ruta, { method: 'POST', headers: { authorization: `Bearer ${token || ''}` }, body: JSON.stringify(cuerpo) });
  return { estado: r.status, json: await r.json() };
};
const datos = (accion, d, token) => llamar('/api/datos', { accion, datos: d }, token);
const fila = (hoja, i) => { const [c, ...f] = s.planilla.hojas[hoja].filas; return Object.fromEntries(c.map((k, j) => [k, f.at(i)[j]])); };

before(async () => {
  s = await levantar({ factura: { es_documento_de_compra: true, proveedor: 'Pesquera', folio: '77', fecha: '2026-12-01', lineas: [{ descripcion: 'Filete Salmon', kilos: 18.29, materia_id: 'salmon' }, { descripcion: 'Otro', kilos: null, materia_id: 'inventado' }] } });
  admin = (await llamar('/api/sesion', { clave: 'admin-prueba-local' })).json.token;
  registro = (await llamar('/api/sesion', { clave: 'cocina-prueba' })).json.token;
});
after(() => s.cerrar());

test('calcula rendimiento, diferencia y alertas', () => {
  const c = calcular(base(), salmon);
  assert.equal(c.procesado, 16.8);
  assert.equal(c.sin_explicar, 0.6);
  assert.equal(c.estado, 'normal');
  assert.equal(calcular(base({ peso_recibido: '25' }), salmon).estado, 'bajo');
  assert.equal(calcular(base({ peso_recibido: '16' }), salmon).estado, 'sobra');
  const camaron = calcular({ peso_recibido: 20, peso_descongelado: 16, merma: 0.5, envases: 0.2, formatos: [{ peso: 15.5 }] }, { rendimiento_esperado: 0.77 });
  assert.deepEqual([camaron.procesado, camaron.sin_explicar, camaron.perdida_descongelado, camaron.estado], [15.3, 0.2, 4, 'normal']);
  assert.equal(calcular({ peso_recibido: 4, formatos: [{ peso: 9 }] }, { agrega_peso: true }).estado, 'sin_referencia');
});

test('detecta gramos escritos como kilos, fechas futuras y formatos incompletos', () => {
  assert.deepEqual(validar(base(), salmon), {});
  assert.match(validar(base({ merma: '808' }), salmon).merma, /gramos/);
  assert.match(validar(base({ formatos: [{ formato_id: 'x', peso: '9976' }] }), salmon)['formato:x'], /gramos/);
  assert.match(validar(base({ formatos: [{ formato_id: 'x', porciones: '5' }] }), salmon)['formato:x'], /peso/);
  assert.ok(validar(base({ fecha: '2999-01-01' }), salmon).fecha);
  assert.ok(validar(base({ merma: 'abc' }), salmon).merma);
  assert.equal(hoyEnChile(new Date('2026-12-22T02:00:00Z')), '2026-12-21');
});

test('exige clave y separa los roles', async () => {
  assert.equal((await llamar('/api/sesion', { clave: 'mala' })).estado, 401);
  assert.equal((await datos('catalogo', {})).estado, 401);
  assert.equal((await datos('catalogo', {}, `${registro.split('.')[0]}.falsa`)).estado, 401);
  assert.equal((await datos('listar', {}, registro)).estado, 403);
  assert.equal((await datos('catalogo', {}, registro)).json.materias.length, 3);
  const directo = await (await fetch(process.env.APPS_SCRIPT_URL, { method: 'POST', body: JSON.stringify({ secreto: 'x', accion: 'catalogo' }) })).json();
  assert.equal(directo.ok, false);
});

test('guarda una vez aunque se reenvíe, con los cálculos del servidor', async () => {
  const r = base({ observacion: '=IMPORTXML("x")', factura: { proveedor: 'Pesquera', folio: '0077', fecha: '2026-12-01', linea: 'Filete' }, calculo: { procesado: 999 } });
  assert.equal((await datos('guardar', r, registro)).estado, 200);
  assert.equal((await datos('guardar', r, registro)).json.repetido, true);
  assert.equal(s.planilla.hojas.PRODUCCIONES.filas.length, 2);
  assert.equal(s.planilla.hojas.PRODUCCION_FORMATOS.filas.length, 3);
  const p = fila('PRODUCCIONES', -1);
  assert.deepEqual([p.peso_recibido_kg, p.merma_kg, p.procesado_kg, p.resultado, p.insumo_maestro_id, p.folio], [18.2, 0.8, 16.8, 'normal', 50, '0077']);
  assert.equal((await datos('guardar', base({ merma: '808' }), registro)).estado, 422);
  assert.equal((await datos('guardar', base({ formatos: [{ formato_id: 'cam-120', peso: 5 }] }), registro)).estado, 422);
});

test('corrige y anula dejando rastro', async () => {
  const r = base();
  await datos('guardar', r, registro);
  assert.equal((await datos('corregir', { ...r, merma: '1' }, registro)).estado, 403);
  await datos('corregir', { ...r, merma: '1', formatos: [r.formatos[0]] }, admin);
  let lista = (await datos('listar', { desde: '2026-12-01', hasta: '2026-12-01' }, admin)).json.registros;
  let mio = lista.find((x) => x.uid === r.uid);
  assert.deepEqual([mio.merma_kg, mio.procesado_kg, mio.formatos.length], [1, 12, 1]);
  assert.equal(JSON.parse(fila('CAMBIOS', -1).antes).produccion.merma_kg, 0.8);
  await datos('anular', { uid: r.uid }, admin);
  mio = (await datos('listar', {}, admin)).json.registros.find((x) => x.uid === r.uid);
  assert.equal(mio.estado, 'anulado');
  lista = (await datos('listar', { desde: '2026-12-02' }, admin)).json.registros;
  assert.equal(lista.length, 0);
});

test('sube la foto una sola vez y administra el catálogo', async () => {
  const foto = { foto_uid: crypto.randomUUID(), imagen: Buffer.from('foto').toString('base64') };
  const a = await datos('subir_foto', foto, registro);
  const b = await datos('subir_foto', foto, registro);
  assert.equal(a.json.url, b.json.url);
  assert.equal(Object.keys(s.planilla.fotos).length, 1);
  const n = (await datos('guardar_catalogo', { hoja: 'FORMATOS', fila: { materia_id: 'salmon', nombre: 'Carpaccio', activo: true } }, admin)).json;
  await datos('guardar_catalogo', { hoja: 'FORMATOS', fila: { ...n, activo: false } }, admin);
  const c = (await datos('catalogo', {}, admin)).json.formatos.filter((f) => f.nombre === 'Carpaccio');
  assert.equal(c.length, 1);
  assert.equal(c[0].activo, false);
});

test('lee la factura y descarta productos fuera del catálogo', async () => {
  const r = await llamar('/api/leer-factura', { imagen: 'aaaa' }, registro);
  assert.equal(r.estado, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.lineas, [{ descripcion: 'Filete Salmon', kilos: 18.29, materia_id: 'salmon' }, { descripcion: 'Otro', kilos: null, materia_id: null }]);
  const pedido = s.lecturas[0];
  assert.equal(pedido.model, 'claude-opus-5-6');
  assert.equal(pedido.output_config.format.type, 'json_schema');
  assert.match(pedido.messages[0].content[1].text, /salmon: Salmón/);
  assert.throws(() => limpiar({ es_documento_de_compra: false, lineas: [] }, []), /no parece/);
});
