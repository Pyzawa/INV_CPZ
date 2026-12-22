import { aBase64, api, h, kg, leerFactura, pedirClave, poner, reducirFoto, sesion } from './comun.js';
import { crearFormulario, nuevoRegistro } from './formulario.js';
import { cola, varios } from './guardado.js';

const app = document.getElementById('app');
const chip = document.getElementById('estado');
const BORRADOR = 'produccion.borrador';
let catalogo, registro, foto, formulario, enviando = false;

const guardarBorrador = () => localStorage.setItem(BORRADOR, JSON.stringify(registro));
function leerBorrador() {
  try { return JSON.parse(localStorage.getItem(BORRADOR)); } catch { return null; }
}

async function cargarCatalogo() {
  try {
    const nuevo = await api('registro', 'catalogo');
    localStorage.setItem('produccion.catalogo', JSON.stringify(nuevo));
    return nuevo;
  } catch (e) {
    if (e.estado === 401) throw e;
    const guardado = localStorage.getItem('produccion.catalogo');
    if (guardado) return JSON.parse(guardado);
    throw e;
  }
}

// ---- Factura ----

const zonaFactura = h('section');

function pintarFactura(aviso) {
  const elegir = h('input', { type: 'file', accept: 'image/*', id: 'foto', hidden: true, al_change: () => elegir.files[0] && tomarFoto(elegir.files[0]) });
  const boton = h('button', { type: 'button', clase: foto ? '' : 'principal ancho-total', al_click: () => elegir.click() }, foto ? 'Cambiar foto' : 'Tomar foto de la factura');
  const f = registro.factura;
  const lineas = f?.lineas || [];
  poner(zonaFactura, h('h2', {}, 'Factura'), elegir,
    foto
      ? h('div', { clase: 'foto' }, h('img', { src: URL.createObjectURL(foto), alt: 'Foto de la factura' }), h('div', {}, f?.proveedor && h('p', { style: 'margin:0 0 6px' }, f.proveedor, f.folio ? `, folio ${f.folio}` : ''), boton))
      : boton,
    !foto && h('p', { clase: 'ayuda' }, 'La app lee el producto y los kilos. Si no tienes la factura, llena los datos de abajo.'),
    aviso && h('p', { clase: `aviso ${aviso.tono || ''}`, role: 'status' }, aviso.texto),
    lineas.length > 0 && h('div', {}, h('p', { clase: 'etiqueta', style: 'margin-top:14px' }, lineas.length > 1 ? '¿Qué producto se va a registrar?' : 'Producto leído'),
      h('ul', { clase: 'lineas' }, lineas.map((l) => h('li', {}, h('button', {
        type: 'button', 'aria-pressed': String(f.linea === l.descripcion && String(registro.peso_factura) === String(l.kilos ?? '')),
        al_click: () => usarLinea(l),
      }, h('span', {}, l.descripcion), h('b', {}, l.kilos ? kg(l.kilos) : 'sin kilos')))))));
}

function usarLinea(l) {
  if (l.materia_id && l.materia_id !== registro.materia_id) { registro.materia_id = l.materia_id; registro.formatos = []; }
  registro.factura.linea = l.descripcion;
  registro.peso_factura = l.kilos ?? '';
  registro.peso_recibido = l.kilos ?? '';
  guardarBorrador();
  formulario.pintar();
  const falta = [!registro.materia_id && 'elige la materia prima', !l.kilos && 'escribe los kilos'].filter(Boolean).join(' y ');
  pintarFactura(falta ? { texto: `La factura no lo deja claro: ${falta}.` } : { tono: 'bien', texto: 'Datos completados. Corrige el peso recibido si la balanza marca otro.' });
}

async function tomarFoto(archivo) {
  const uid = registro.uid;
  try {
    foto = await reducirFoto(archivo);
  } catch {
    return pintarFactura({ tono: 'mal', texto: 'No se pudo abrir esa imagen. Prueba con otra foto.' });
  }
  registro.foto_uid = crypto.randomUUID();
  registro.factura = null;
  await varios.poner('foto', foto);
  guardarBorrador();
  pintarFactura({ texto: 'Leyendo la factura. Puedes seguir llenando los datos.' });
  const fotoUid = registro.foto_uid;
  let leida;
  try {
    leida = await leerFactura('registro', await aBase64(foto));
  } catch (e) {
    if (registro.uid !== uid || registro.foto_uid !== fotoUid) return;
    pintarFactura({ tono: 'mal', texto: e.estado === 0 ? 'Sin conexión para leerla. La foto queda guardada; escribe los datos a mano.' : e.message });
    return;
  }
  if (registro.uid !== uid || registro.foto_uid !== fotoUid) return; // ya se cambió de foto o de registro
  registro.factura = leida;
  guardarBorrador();
  const conocidas = leida.lineas.filter((l) => l.materia_id);
  const unica = conocidas.length === 1 ? conocidas[0] : leida.lineas.length === 1 ? leida.lineas[0] : null;
  const yaEscribio = registro.materia_id || registro.peso_recibido;
  if (unica && !yaEscribio) usarLinea(unica);
  else if (leida.lineas.length) pintarFactura({ texto: 'Factura leída. Toca el producto que se va a registrar.' });
  else pintarFactura({ tono: 'mal', texto: 'No se encontraron productos en la foto. Escribe los datos a mano.' });
}

// ---- Guardar y enviar ----

async function guardar() {
  if (!formulario.revisar()) return;
  const { lineas, ...factura } = registro.factura || {};
  const enviado = { ...registro, factura: registro.factura ? factura : null, ts_cliente: new Date().toISOString() };
  await cola.poner({ uid: registro.uid, registro: enviado, foto: foto || null });
  const anterior = registro;
  localStorage.removeItem(BORRADOR);
  const fotoAnterior = foto;
  foto = null;
  await varios.quitar('foto');
  registro = null; // ya está en la cola: lo próximo que se escriba es otro registro
  pantallaListo(anterior, fotoAnterior);
  enviarCola();
}

function pantallaListo(anterior, fotoAnterior) {
  const otra = async (conFactura) => {
    registro = nuevoRegistro();
    registro.responsable = anterior.responsable;
    registro.fecha = anterior.fecha === nuevoRegistro().fecha ? registro.fecha : anterior.fecha;
    if (conFactura) {
      registro.factura = { ...anterior.factura, linea: '' };
      registro.foto_uid = anterior.foto_uid;
      foto = fotoAnterior;
      await varios.poner('foto', foto);
    }
    guardarBorrador();
    pantallaRegistro(conFactura ? { texto: 'Toca el siguiente producto de la factura.' } : null);
  };
  const materia = catalogo.materias.find((m) => String(m.id) === String(anterior.materia_id));
  app.replaceChildren(h('section', {}, h('h2', { tabIndex: -1, id: 'listo' }, `${materia.nombre}: producción registrada`), h('p', { id: 'envio', role: 'status' }, 'Enviando a la planilla…'),
    h('div', { clase: 'acciones' },
      h('button', { type: 'button', clase: 'principal', al_click: () => otra(false) }, 'Registrar otra producción'),
      anterior.factura?.lineas?.length > 1 && h('button', { type: 'button', al_click: () => otra(true) }, 'Otro producto de la misma factura'))));
  document.getElementById('listo').focus();
  scrollTo(0, 0);
}

async function enviarCola() {
  if (enviando) return;
  enviando = true;
  try {
    for (const item of await cola.todos()) {
      try {
        const listo = { ...item.registro };
        if (item.foto && !listo.foto_url) {
          listo.foto_url = (await api('registro', 'subir_foto', { foto_uid: listo.foto_uid, imagen: await aBase64(item.foto) })).url;
        }
        await api('registro', 'guardar', listo);
        await cola.quitar(item.uid);
      } catch (e) {
        await cola.poner({ ...item, error: e.message, rechazado: e.estado === 422 });
        if (e.estado !== 422) break; // sin señal, sin sesión o planilla caída: se reintenta más tarde
      }
    }
  } finally {
    enviando = false;
    pintarEstado();
  }
}

async function pintarEstado() {
  const pendientes = await cola.todos();
  chip.hidden = false;
  chip.textContent = pendientes.length ? `${pendientes.length} por enviar` : 'Todo guardado';
  const envio = document.getElementById('envio');
  if (envio) envio.textContent = pendientes.length ? `Quedó guardada en este teléfono y se enviará sola. ${pendientes[0].error || ''}` : 'Guardada en la planilla.';
}

chip.addEventListener('click', async () => {
  const pendientes = await cola.todos();
  if (!pendientes.length) return;
  chip.textContent = 'Enviando…';
  await enviarCola();
  const rechazado = (await cola.todos()).find((p) => p.rechazado);
  if (rechazado && !conDatos(registro)) {
    registro = rechazado.registro;
    foto = rechazado.foto;
    if (foto) await varios.poner('foto', foto);
    await cola.quitar(rechazado.uid);
    guardarBorrador();
    pantallaRegistro({ tono: 'mal', texto: `Este registro no se pudo guardar: ${rechazado.error}` });
    pintarEstado();
  } else if (!sesion.token('registro') || (await cola.todos())[0]?.error?.includes('clave')) {
    iniciar('Ingresa la clave para enviar lo pendiente.', true);
  }
});
const conDatos = (r) => Boolean(r && (r.materia_id || r.peso_recibido || r.foto_uid));

function pantallaRegistro(aviso) {
  formulario = crearFormulario({ registro, catalogo, alCambiar: guardarBorrador });
  pintarFactura(aviso);
  const limpiar = h('button', {
    type: 'button', clase: 'enlace', al_click: async () => {
      if (limpiar.dataset.seguro) { registro = nuevoRegistro(); foto = null; await varios.quitar('foto'); guardarBorrador(); pantallaRegistro(); return; }
      limpiar.dataset.seguro = '1';
      limpiar.textContent = 'Toca otra vez para borrar lo escrito';
    },
  }, 'Empezar de nuevo');
  app.replaceChildren(zonaFactura, formulario.raiz, h('button', { type: 'button', id: 'guardar', clase: 'principal ancho-total', al_click: guardar }, 'Guardar producción'), limpiar);
}

async function iniciar(mensaje, forzar) {
  if (forzar || !sesion.token('registro')) await pedirClave(app, 'registro', 'Registro de producción', mensaje);
  try {
    catalogo = await cargarCatalogo();
  } catch (e) {
    if (e.estado === 401) return iniciar(e.message, true);
    app.replaceChildren(h('section', {}, h('h2', {}, 'No se pudo abrir'), h('p', {}, e.message), h('button', { type: 'button', al_click: () => iniciar() }, 'Reintentar')));
    return;
  }
  if (!registro) {
    const borrador = leerBorrador();
    registro = conDatos(borrador) ? borrador : { ...nuevoRegistro(), responsable: borrador?.responsable || '' };
  }
  foto ??= registro.foto_uid ? await varios.leer('foto') : null;
  pantallaRegistro();
  pintarEstado();
  enviarCola();
}

addEventListener('online', enviarCola);
setInterval(async () => { if ((await cola.todos()).length) enviarCola(); }, 60_000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
iniciar();
