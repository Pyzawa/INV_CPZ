import { RESULTADO, api, fechaCorta, h, kg, pct, pedirClave } from './comun.js';
import { hoyEnChile } from './calculo.js';
import { activo, crearFormulario, porOrden, si } from './formulario.js';

const app = document.getElementById('app');
const restar = (dias) => hoyEnChile(new Date(Date.now() - dias * 864e5));
const filtro = { desde: restar(30), hasta: hoyEnChile(), materia: '', responsable: '', resultado: '' };
let catalogo, datos, pestana = 'resumen';

// Si la sesión venció, pide la clave y repite la llamada.
async function pedir(accion, cuerpo) {
  try {
    return await api('admin', accion, cuerpo);
  } catch (e) {
    if (e.estado !== 401 && e.estado !== 403) throw e;
    const ventana = h('dialog');
    document.body.append(ventana);
    ventana.addEventListener('cancel', (ev) => ev.preventDefault());
    ventana.showModal();
    await pedirClave(ventana, 'admin', 'Administración', e.message);
    ventana.remove();
    return api('admin', accion, cuerpo);
  }
}

const vigentes = () => datos.registros.filter((r) => r.estado === 'vigente');
const suma = (l, c) => l.reduce((s, r) => s + (Number(r[c]) || 0), 0);
const filtrados = () => datos.registros.filter((r) => (!filtro.materia || r.materia_id === filtro.materia)
  && (!filtro.responsable || r.responsable === filtro.responsable) && (!filtro.resultado || r.resultado === filtro.resultado));
const etiqueta = (r) => h('span', { clase: `estado ${r.estado === 'vigente' ? r.resultado : ''}` }, r.estado === 'vigente' ? RESULTADO[r.resultado] || r.resultado : 'Anulado');

function campoFiltro(clave, texto, control, recargar) {
  control.id = `filtro-${clave}`;
  control.value = filtro[clave];
  control.addEventListener('change', async () => { filtro[clave] = control.value; if (recargar) await cargar(); pintar(); });
  return h('div', {}, h('label', { htmlFor: control.id }, texto), control);
}
const opciones = (vacio, lista) => h('select', {}, h('option', { value: '' }, vacio), lista.map(([v, t]) => h('option', { value: v }, t)));
const fechas = () => [
  campoFiltro('desde', 'Desde', h('input', { type: 'date' }), true),
  campoFiltro('hasta', 'Hasta', h('input', { type: 'date' }), true),
];

// ---- Resumen ----

function resumen() {
  const grupos = new Map();
  for (const r of vigentes()) {
    if (!grupos.has(r.materia_id)) grupos.set(r.materia_id, []);
    grupos.get(r.materia_id).push(r);
  }
  const filas = [...grupos.values()].map((l) => {
    const recibido = suma(l, 'peso_recibido_kg');
    const rendimiento = recibido ? suma(l, 'procesado_kg') / recibido : null;
    const m = catalogo.materias.find((x) => String(x.id) === l[0].materia_id);
    const esperado = Number(m?.rendimiento_esperado) || null;
    const diferencia = esperado ? recibido * (rendimiento - esperado) : null;
    return { l, m, recibido, rendimiento, esperado, diferencia };
  }).sort((a, b) => (a.diferencia ?? 0) - (b.diferencia ?? 0));
  const revisar = vigentes().filter((r) => ['bajo', 'sobra', 'alto'].includes(r.resultado));

  return [
    h('section', {}, h('div', { clase: 'filtros' }, fechas())),
    h('section', {}, h('h2', {}, 'Rendimiento por materia prima'),
      filas.length ? h('div', { clase: 'tabla' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Materia prima'), ['Registros', 'Recibido', 'Merma', 'Producido', 'Rinde', 'Esperado', 'Kg sobre o bajo lo esperado'].map((t) => h('th', { clase: 'num' }, t)))),
        h('tbody', {}, filas.map((f) => h('tr', {},
          h('td', {}, h('button', { type: 'button', clase: 'enlace', al_click: () => { filtro.materia = f.l[0].materia_id; pestana = 'registros'; pintar(); } }, f.l[0].materia)),
          h('td', { clase: 'num' }, f.l.length), h('td', { clase: 'num' }, kg(f.recibido)), h('td', { clase: 'num' }, kg(suma(f.l, 'merma_kg'))),
          h('td', { clase: 'num' }, kg(suma(f.l, 'procesado_kg'))), h('td', { clase: 'num' }, pct(f.rendimiento)), h('td', { clase: 'num' }, pct(f.esperado)),
          h('td', { clase: 'num' }, f.diferencia === null ? '–' : h('span', { clase: `estado ${f.diferencia < -(Number(f.m?.tolerancia) || 0.05) * f.recibido ? 'bajo' : 'normal'}` }, `${f.diferencia > 0 ? '+' : ''}${kg(f.diferencia)}`))))))) : h('p', { clase: 'ayuda' }, 'No hay producciones en estas fechas.')),
    h('section', {}, h('h2', {}, `Registros por revisar (${revisar.length})`), revisar.length ? tablaRegistros(revisar) : h('p', { clase: 'ayuda' }, 'Ningún registro se aleja de lo esperado.')),
  ];
}

// ---- Registros ----

function tablaRegistros(lista) {
  return h('div', { clase: 'tabla' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Fecha'), h('th', {}, 'Materia prima'), h('th', {}, 'Responsable'), ['Recibido', 'Merma', 'Producido', 'Rinde'].map((t) => h('th', { clase: 'num' }, t)), h('th', {}, 'Resultado'))),
    h('tbody', {}, lista.map((r) => h('tr', { clase: r.estado === 'vigente' ? '' : 'anulado' },
      h('td', { style: 'white-space:nowrap' }, fechaCorta(r.fecha)), h('td', {}, h('button', { type: 'button', clase: 'enlace', al_click: () => detalle(r) }, r.materia)), h('td', {}, r.responsable),
      h('td', { clase: 'num' }, kg(r.peso_recibido_kg)), h('td', { clase: 'num' }, kg(r.merma_kg)), h('td', { clase: 'num' }, kg(r.procesado_kg)), h('td', { clase: 'num' }, pct(r.rendimiento)), h('td', {}, etiqueta(r)))))));
}

function registros() {
  const lista = filtrados();
  const personas = [...new Set(datos.registros.map((r) => r.responsable))].sort().map((x) => [x, x]);
  return [
    h('section', {}, h('div', { clase: 'filtros' }, fechas(),
      campoFiltro('materia', 'Materia prima', opciones('Todas', [...catalogo.materias].sort(porOrden).map((m) => [String(m.id), m.nombre]))),
      campoFiltro('responsable', 'Responsable', opciones('Todos', personas)),
      campoFiltro('resultado', 'Resultado', opciones('Todos', Object.entries(RESULTADO).filter(([k]) => k !== 'sin_datos'))))),
    h('section', {}, h('h2', {}, `${lista.length} registros`), lista.length ? tablaRegistros(lista) : h('p', { clase: 'ayuda' }, 'No hay registros con estos filtros.'),
      h('p', {}, h('a', { href: datos.planilla, target: '_blank', rel: 'noopener' }, 'Abrir la planilla en Google Sheets'))),
  ];
}

function abrir(...contenido) {
  const ventana = h('dialog', { al_close: () => ventana.remove() }, contenido);
  document.body.append(ventana);
  ventana.showModal();
  return ventana;
}

function detalle(r) {
  const dato = (t, v) => v !== '' && v !== false && v !== null && v !== undefined && h('div', {}, h('dt', {}, t), h('dd', { style: 'font-size:1rem' }, v));
  const error = h('p', { clase: 'error', role: 'alert' });
  const ventana = abrir(
    h('section', {}, h('h2', {}, `${r.materia}, ${fechaCorta(r.fecha)} `, etiqueta(r)),
      h('dl', { clase: 'resumen' }, dato('Responsable', r.responsable), dato('Proveedor', r.proveedor), dato('Folio', r.folio), dato('Peso en factura', r.peso_factura_kg !== '' && kg(r.peso_factura_kg)),
        dato('Peso recibido', kg(r.peso_recibido_kg)), dato('Motivo de la diferencia', r.motivo_diferencia), dato('Descongelado', r.peso_descongelado_kg !== '' && kg(r.peso_descongelado_kg)), dato('Merma', kg(r.merma_kg)),
        dato('Producido', kg(r.procesado_kg)), dato('Sin explicar', r.sin_explicar_kg !== '' && kg(r.sin_explicar_kg)), dato('Rendimiento', pct(r.rendimiento)), dato('Esperado', pct(r.rendimiento_esperado))),
      r.observacion && h('p', {}, `Observación: ${r.observacion}`),
      /^https:\/\//.test(r.foto) && h('p', {}, h('a', { href: r.foto, target: '_blank', rel: 'noopener' }, 'Ver foto de la factura'))),
    h('section', {}, h('h2', {}, 'Formatos'), h('div', { clase: 'tabla' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Formato'), ['Unidades', 'Porciones', 'Peso'].map((t) => h('th', { clase: 'num' }, t)))),
      h('tbody', {}, r.formatos.map((f) => h('tr', {}, h('td', {}, f.formato), h('td', { clase: 'num' }, f.unidades === '' ? '–' : f.unidades), h('td', { clase: 'num' }, f.porciones === '' ? '–' : f.porciones), h('td', { clase: 'num' }, kg(f.peso_kg)))))))),
    error,
    h('div', { clase: 'acciones' }, h('button', { type: 'button', clase: 'principal', al_click: () => ventana.close() }, 'Cerrar'),
      r.estado === 'vigente' && h('button', { type: 'button', al_click: () => { ventana.close(); corregir(r); } }, 'Corregir'),
      r.estado === 'vigente' && h('button', {
        type: 'button', clase: 'peligro', al_click: async (ev) => {
          const boton = ev.currentTarget;
          if (!boton.dataset.seguro) { boton.dataset.seguro = '1'; boton.textContent = 'Toca otra vez para anular'; return; }
          await ejecutar(boton, error, async () => { await pedir('anular', { uid: r.uid }); await cargar(); ventana.close(); pintar(); });
        },
      }, 'Anular')));
}

function corregir(r) {
  const registro = {
    uid: r.uid, fecha: r.fecha, responsable: r.responsable, materia_id: r.materia_id, peso_factura: r.peso_factura_kg, peso_recibido: r.peso_recibido_kg,
    motivo_diferencia: r.motivo_diferencia, peso_descongelado: r.peso_descongelado_kg, merma: r.merma_kg, envases: r.envases_kg, observacion: r.observacion,
    factura: { proveedor: r.proveedor, folio: r.folio, fecha: r.fecha_factura, linea: r.linea_factura },
    formatos: r.formatos.map((f) => ({ formato_id: String(f.formato_id), unidades: f.unidades, porciones: f.porciones, peso: f.peso_kg })),
  };
  const formulario = crearFormulario({ registro, catalogo });
  const error = h('p', { clase: 'error', role: 'alert' });
  const ventana = abrir(h('h2', {}, `Corregir ${r.materia}`), formulario.raiz, error, h('div', { clase: 'acciones' },
    h('button', { type: 'button', clase: 'principal', al_click: (ev) => formulario.revisar() && ejecutar(ev.currentTarget, error, async () => { await pedir('corregir', registro); await cargar(); ventana.close(); pintar(); }) }, 'Guardar corrección'),
    h('button', { type: 'button', al_click: () => ventana.close() }, 'Cancelar')));
}

async function ejecutar(boton, error, fn) {
  boton.disabled = true;
  error.textContent = '';
  try { await fn(); } catch (e) { error.textContent = e.message; }
  boton.disabled = false;
}

// ---- Catálogo ----

const CAMPOS = {
  MATERIAS: [['nombre', 'Nombre'], ['insumo_maestro', 'Insumo maestro'], ['insumo_maestro_id', 'ID del insumo maestro'], ['palabras_factura', 'Cómo aparece en las facturas'],
    ['rendimiento_esperado', 'Rendimiento esperado (%)', 'pct'], ['tolerancia', 'Tolerancia (puntos de %)', 'pct'], ['orden', 'Orden en la lista', 'num'],
    ['pide_descongelado', 'Pedir peso descongelado', 'si'], ['pide_envases', 'Pedir peso de bolsas vacías', 'si'], ['coccion', 'Pierde peso por cocción', 'si'], ['agrega_peso', 'Lleva agua u otros ingredientes', 'si'], ['activo', 'Visible en el registro', 'si']],
  FORMATOS: [['nombre', 'Nombre'], ['kg_por_porcion', 'Peso de una porción (g)', 'gramos'], ['orden', 'Orden en la lista', 'num'], ['activo', 'Visible en el registro', 'si']],
  RESPONSABLES: [['nombre', 'Nombre'], ['activo', 'Visible en el registro', 'si']],
};
const ESCALA = { pct: 100, gramos: 1000, num: 1 };

function editar(hoja, fila, titulo) {
  const nueva = !fila.nombre;
  const controles = CAMPOS[hoja].map(([clave, texto, tipo]) => {
    const id = `cat-${clave}`;
    const c = tipo === 'si' ? h('input', { type: 'checkbox', id, checked: si(fila[clave]) })
      : h('input', { type: 'text', id, inputMode: tipo ? 'decimal' : 'text', disabled: hoja === 'RESPONSABLES' && clave === 'nombre' && !nueva,
        value: tipo && fila[clave] !== '' && fila[clave] !== undefined ? String(Math.round(fila[clave] * ESCALA[tipo] * 100) / 100) : fila[clave] ?? '' });
    return { clave, tipo, c, nodo: h('div', { clase: 'campo' }, h('label', { htmlFor: id }, texto), c) };
  });
  const error = h('p', { clase: 'error', role: 'alert' });
  const guardar = (ev) => ejecutar(ev.currentTarget, error, async () => {
    const salida = { ...fila };
    for (const { clave, tipo, c } of controles) {
      if (tipo === 'si') salida[clave] = c.checked;
      else if (tipo) {
        const n = c.value.trim() === '' ? '' : Number(c.value.replace(',', '.')) / ESCALA[tipo];
        if (Number.isNaN(n)) throw new Error('Hay un número que no es válido.');
        salida[clave] = n;
      } else salida[clave] = c.value.trim();
    }
    if (!salida.nombre) throw new Error('Escribe el nombre.');
    await pedir('guardar_catalogo', { hoja, fila: salida });
    catalogo = await pedir('catalogo');
    ventana.close();
    pintar();
  });
  const ventana = abrir(h('section', {}, h('h2', {}, titulo), controles.map((x) => x.nodo), error), h('div', { clase: 'acciones' },
    h('button', { type: 'button', clase: 'principal', al_click: guardar }, 'Guardar'), h('button', { type: 'button', al_click: () => ventana.close() }, 'Cancelar')));
}

function vistaCatalogo() {
  const oculto = (x) => !activo(x) && h('span', { clase: 'estado' }, 'Oculto');
  const boton = (texto, fn) => h('button', { type: 'button', clase: 'enlace', al_click: fn }, texto);
  return [
    ...[...catalogo.materias].sort(porOrden).map((m) => h('section', {}, h('h2', {}, m.nombre, ' ', oculto(m), ' ', boton('Editar', () => editar('MATERIAS', m, m.nombre))),
      h('p', { clase: 'ayuda' }, `Insumo maestro: ${m.insumo_maestro || 'sin asociar'}. Rendimiento esperado: ${pct(m.rendimiento_esperado)}.`),
      catalogo.formatos.filter((f) => String(f.materia_id) === String(m.id)).sort(porOrden).map((f) => h('div', {}, boton(f.nombre, () => editar('FORMATOS', f, f.nombre)), ' ', oculto(f))),
      boton('Agregar formato', () => editar('FORMATOS', { materia_id: String(m.id), activo: true, orden: 99 }, `Nuevo formato de ${m.nombre}`)))),
    h('button', { type: 'button', al_click: () => editar('MATERIAS', { activo: true, tolerancia: 0.05, orden: 99 }, 'Nueva materia prima') }, 'Agregar materia prima'),
    h('section', { style: 'margin-top:14px' }, h('h2', {}, 'Responsables'), catalogo.responsables.map((r) => h('div', {}, boton(r.nombre, () => editar('RESPONSABLES', r, r.nombre)), ' ', oculto(r))),
      boton('Agregar responsable', () => editar('RESPONSABLES', { activo: true }, 'Nuevo responsable'))),
  ];
}

// ---- Arranque ----

const VISTAS = { resumen: ['Resumen', resumen], registros: ['Registros', registros], catalogo: ['Materias primas y formatos', vistaCatalogo] };
function pintar() {
  app.replaceChildren(h('nav', { clase: 'pestanas' }, Object.entries(VISTAS).map(([k, [t]]) => h('button', { type: 'button', 'aria-current': k === pestana ? 'page' : null, al_click: () => { pestana = k; pintar(); } }, t))), ...VISTAS[pestana][1]());
}
async function cargar() { datos = await pedir('listar', { desde: filtro.desde, hasta: filtro.hasta }); }

async function iniciar() {
  app.replaceChildren(h('p', { role: 'status' }, 'Cargando registros…'));
  try {
    catalogo = await pedir('catalogo');
    await cargar();
    pintar();
  } catch (e) {
    app.replaceChildren(h('section', {}, h('h2', {}, 'No se pudo abrir'), h('p', {}, e.message), h('button', { type: 'button', al_click: iniciar }, 'Reintentar')));
  }
}
iniciar();
