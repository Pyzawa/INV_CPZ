/**
 * Registro de producción Vitalicio: guarda en esta planilla lo que envía la app.
 *
 * Instalación: ver README. En resumen, pegar este archivo en Extensiones > Apps Script,
 * ejecutar "configurar" una vez y publicar como aplicación web.
 */

var HOJAS = {
  PRODUCCIONES: ['uid', 'fecha', 'responsable', 'materia_id', 'materia', 'insumo_maestro_id', 'proveedor', 'folio',
    'fecha_factura', 'linea_factura', 'peso_factura_kg', 'peso_recibido_kg', 'motivo_diferencia', 'peso_descongelado_kg',
    'merma_kg', 'envases_kg', 'procesado_kg', 'sin_explicar_kg', 'rendimiento', 'rendimiento_esperado', 'resultado',
    'foto', 'foto_uid', 'observacion', 'estado', 'ts_cliente', 'ts_servidor'],
  PRODUCCION_FORMATOS: ['uid', 'produccion_uid', 'fecha', 'materia_id', 'materia', 'formato_id', 'formato', 'unidades',
    'porciones', 'peso_kg', 'estado'],
  MATERIAS: ['id', 'nombre', 'insumo_maestro_id', 'insumo_maestro', 'palabras_factura', 'rendimiento_esperado',
    'tolerancia', 'pide_descongelado', 'pide_envases', 'coccion', 'agrega_peso', 'activo', 'orden'],
  FORMATOS: ['id', 'materia_id', 'nombre', 'kg_por_porcion', 'activo', 'orden'],
  RESPONSABLES: ['nombre', 'activo'],
  CAMBIOS: ['ts', 'accion', 'entidad', 'clave', 'antes', 'despues']
};
// Columnas que la planilla no debe convertir a fecha ni a número.
var TEXTO = ['uid', 'produccion_uid', 'fecha', 'fecha_factura', 'folio', 'materia_id', 'formato_id', 'id', 'foto_uid', 'ts_cliente', 'ts_servidor', 'ts'];

/** Ejecutar una sola vez desde el editor. Crea las hojas que falten y muestra el secreto. */
function configurar() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HOJAS).forEach(function (nombre) {
    var hoja = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    if (hoja.getLastRow() === 0) hoja.appendRow(HOJAS[nombre]);
    hoja.setFrozenRows(1);
    HOJAS[nombre].forEach(function (columna, i) {
      if (TEXTO.indexOf(columna) >= 0) hoja.getRange(1, i + 1, hoja.getMaxRows(), 1).setNumberFormat('@');
    });
  });
  var propiedades = PropertiesService.getScriptProperties();
  if (!propiedades.getProperty('SECRETO')) {
    propiedades.setProperty('SECRETO', Utilities.getUuid() + Utilities.getUuid());
  }
  if (!propiedades.getProperty('CARPETA_FOTOS')) {
    propiedades.setProperty('CARPETA_FOTOS', DriveApp.createFolder('Fotos facturas producción').getId());
  }
  Logger.log('APPS_SCRIPT_SECRETO: ' + propiedades.getProperty('SECRETO'));
}

function doPost(e) {
  try {
    var pedido = JSON.parse(e.postData.contents);
    var secreto = PropertiesService.getScriptProperties().getProperty('SECRETO');
    if (!secreto || pedido.secreto !== secreto) return responder({ ok: false, estado: 502, error: 'El secreto de la planilla no coincide.' });
    var accion = ACCIONES[pedido.accion];
    if (!accion) return responder({ ok: false, estado: 400, error: 'Acción desconocida.' });
    var candado = null;
    if (pedido.accion !== 'catalogo' && pedido.accion !== 'listar') {
      candado = LockService.getScriptLock();
      candado.waitLock(20000);
    }
    try {
      return responder({ ok: true, datos: accion(pedido.datos || {}) });
    } finally {
      SpreadsheetApp.flush();
      if (candado) candado.releaseLock();
    }
  } catch (error) {
    console.error(error);
    return responder({ ok: false, estado: error.estado || 502, error: error.estado ? error.message : 'La planilla no pudo completar la operación.' });
  }
}

var ACCIONES = {
  catalogo: function () {
    return { materias: leer('MATERIAS'), formatos: leer('FORMATOS'), responsables: leer('RESPONSABLES') };
  },

  subir_foto: function (d) {
    if (!/^[\w-]{8,60}$/.test(d.foto_uid || '')) throw falla(400, 'La foto no trae identificador.');
    return { url: guardarFoto(d.foto_uid, d.imagen) };
  },

  // Repetir el envío del mismo uid no duplica: el teléfono puede reintentar si se cortó la señal.
  guardar: function (r) {
    if (buscar('PRODUCCIONES', r.uid)) return { uid: r.uid, repetido: true };
    agregar('PRODUCCION_FORMATOS', filasFormatos(r));
    agregar('PRODUCCIONES', [filaProduccion(r, 'vigente')]);
    return { uid: r.uid };
  },

  corregir: function (r) {
    var actual = buscar('PRODUCCIONES', r.uid);
    if (!actual) throw falla(404, 'No se encontró el registro.');
    var antes = { produccion: actual.dato, formatos: formatosVigentes(r.uid).map(function (f) { return f.dato; }) };
    var nueva = filaProduccion(r, actual.dato.estado);
    ['foto', 'foto_uid', 'ts_cliente', 'ts_servidor'].forEach(function (c) { nueva[c] = actual.dato[c]; });
    formatosVigentes(r.uid).forEach(function (f) { escribirCampo('PRODUCCION_FORMATOS', f.fila, 'estado', 'reemplazado'); });
    agregar('PRODUCCION_FORMATOS', filasFormatos(r));
    escribir('PRODUCCIONES', actual.fila, nueva);
    anotar('corregir', 'PRODUCCIONES', r.uid, antes, { produccion: nueva, formatos: r.formatos });
    return { uid: r.uid };
  },

  anular: function (d) {
    var actual = buscar('PRODUCCIONES', d.uid);
    if (!actual) throw falla(404, 'No se encontró el registro.');
    formatosVigentes(d.uid).forEach(function (f) { escribirCampo('PRODUCCION_FORMATOS', f.fila, 'estado', 'anulado'); });
    escribirCampo('PRODUCCIONES', actual.fila, 'estado', 'anulado');
    anotar('anular', 'PRODUCCIONES', d.uid, { estado: actual.dato.estado }, { estado: 'anulado', motivo: d.motivo || '' });
    return { uid: d.uid };
  },

  listar: function (d) {
    var formatos = {};
    leer('PRODUCCION_FORMATOS').forEach(function (f) {
      if (f.estado !== 'vigente') return;
      (formatos[f.produccion_uid] = formatos[f.produccion_uid] || []).push(f);
    });
    var registros = leer('PRODUCCIONES').filter(function (p) {
      return (!d.desde || p.fecha >= d.desde) && (!d.hasta || p.fecha <= d.hasta);
    });
    registros.forEach(function (p) { p.formatos = formatos[p.uid] || []; });
    registros.sort(function (a, b) { return a.fecha === b.fecha ? (a.ts_servidor < b.ts_servidor ? 1 : -1) : (a.fecha < b.fecha ? 1 : -1); });
    return { registros: registros, planilla: SpreadsheetApp.getActiveSpreadsheet().getUrl() };
  },

  guardar_catalogo: function (d) {
    if (['MATERIAS', 'FORMATOS', 'RESPONSABLES'].indexOf(d.hoja) < 0) throw falla(400, 'Catálogo desconocido.');
    var clave = HOJAS[d.hoja][0];
    if (!d.fila || !String(d.fila.nombre || '').trim()) throw falla(422, 'Falta el nombre.');
    if (clave === 'id' && !d.fila.id) d.fila.id = Utilities.getUuid().slice(0, 8);
    var actual = buscar(d.hoja, d.fila[clave]);
    var nueva = {};
    HOJAS[d.hoja].forEach(function (c) { nueva[c] = c in d.fila ? d.fila[c] : (actual ? actual.dato[c] : ''); });
    if (actual) escribir(d.hoja, actual.fila, nueva); else agregar(d.hoja, [nueva]);
    anotar('catalogo', d.hoja, nueva[clave], actual ? actual.dato : '', nueva);
    return nueva;
  }
};

function filaProduccion(r, estado) {
  var c = r.calculo, f = r.factura || {};
  return {
    uid: r.uid, fecha: r.fecha, responsable: r.responsable, materia_id: r.materia.id, materia: r.materia.nombre,
    insumo_maestro_id: r.materia.insumo_maestro_id, proveedor: f.proveedor, folio: f.folio, fecha_factura: f.fecha,
    linea_factura: f.linea, peso_factura_kg: numero(r.peso_factura), peso_recibido_kg: numero(r.peso_recibido),
    motivo_diferencia: r.motivo_diferencia, peso_descongelado_kg: numero(r.peso_descongelado), merma_kg: numero(r.merma) || 0,
    envases_kg: numero(r.envases), procesado_kg: c.procesado, sin_explicar_kg: c.sin_explicar, rendimiento: c.rendimiento,
    rendimiento_esperado: c.esperado, resultado: c.estado, foto: r.foto_url, foto_uid: r.foto_uid,
    observacion: r.observacion, estado: estado, ts_cliente: r.ts_cliente, ts_servidor: ahora()
  };
}

function filasFormatos(r) {
  return r.formatos.filter(function (f) { return numero(f.peso) > 0; }).map(function (f) {
    return { uid: Utilities.getUuid(), produccion_uid: r.uid, fecha: r.fecha, materia_id: r.materia.id, materia: r.materia.nombre,
      formato_id: f.formato_id, formato: f.nombre, unidades: numero(f.unidades), porciones: numero(f.porciones),
      peso_kg: numero(f.peso), estado: 'vigente' };
  });
}

function guardarFoto(uid, base64) {
  var carpeta = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('CARPETA_FOTOS'));
  var nombre = 'factura-' + uid + '.jpg';
  var previas = carpeta.getFilesByName(nombre);
  if (previas.hasNext()) return previas.next().getUrl();
  return carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', nombre)).getUrl();
}

// ---- Acceso a hojas ----

function hoja(nombre) {
  var h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
  if (!h) throw falla(500, 'Falta la hoja ' + nombre + '. Ejecuta "configurar" en el Apps Script.');
  return h;
}

function columnas(h) {
  return h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0].map(String);
}

function leer(nombre) {
  var valores = hoja(nombre).getDataRange().getValues();
  var cabecera = valores.shift().map(String);
  var zona = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return valores.map(function (fila) {
    var dato = {};
    cabecera.forEach(function (c, i) {
      var v = fila[i];
      if (v instanceof Date) v = Utilities.formatDate(v, zona, 'yyyy-MM-dd');
      dato[c] = TEXTO.indexOf(c) >= 0 ? String(v) : v;
    });
    return dato;
  }).filter(function (d) { return d[cabecera[0]] !== ''; });
}

function buscar(nombre, clave) {
  var h = hoja(nombre);
  if (h.getLastRow() < 2 || clave === undefined || clave === '') return null;
  var claves = h.getRange(2, 1, h.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < claves.length; i++) {
    if (String(claves[i][0]) === String(clave)) {
      return { fila: i + 2, dato: leer(nombre).filter(function (d) { return String(d[columnas(h)[0]]) === String(clave); })[0] };
    }
  }
  return null;
}

function formatosVigentes(uid) {
  var h = hoja('PRODUCCION_FORMATOS');
  var cabecera = columnas(h);
  var iUid = cabecera.indexOf('produccion_uid'), iEstado = cabecera.indexOf('estado');
  var salida = [];
  h.getDataRange().getValues().forEach(function (fila, i) {
    if (i === 0 || String(fila[iUid]) !== String(uid) || fila[iEstado] !== 'vigente') return;
    var dato = {};
    cabecera.forEach(function (c, j) { dato[c] = fila[j]; });
    salida.push({ fila: i + 1, dato: dato });
  });
  return salida;
}

// Un texto que empieza con = + - @ se guardaría como fórmula: el apóstrofo lo deja como texto.
function celda(v) {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function ordenar(h, dato) {
  return columnas(h).map(function (c) { return celda(dato[c]); });
}

function agregar(nombre, datos) {
  if (!datos.length) return;
  var h = hoja(nombre);
  var filas = datos.map(function (d) { return ordenar(h, d); });
  var desde = h.getLastRow() + 1;
  if (desde + filas.length - 1 > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), filas.length + 200);
  prepararTexto(h, desde, filas.length);
  h.getRange(desde, 1, filas.length, filas[0].length).setValues(filas);
}

function escribir(nombre, fila, dato) {
  var h = hoja(nombre);
  var valores = ordenar(h, dato);
  prepararTexto(h, fila, 1);
  h.getRange(fila, 1, 1, valores.length).setValues([valores]);
}

function prepararTexto(h, desde, cantidad) {
  columnas(h).forEach(function (c, i) {
    if (TEXTO.indexOf(c) >= 0) h.getRange(desde, i + 1, cantidad, 1).setNumberFormat('@');
  });
}

function escribirCampo(nombre, fila, columna, valor) {
  var h = hoja(nombre);
  h.getRange(fila, columnas(h).indexOf(columna) + 1).setValue(celda(valor));
}

function anotar(accion, entidad, clave, antes, despues) {
  agregar('CAMBIOS', [{ ts: ahora(), accion: accion, entidad: entidad, clave: clave, antes: JSON.stringify(antes), despues: JSON.stringify(despues) }]);
}

function numero(v) {
  if (v === null || v === undefined || v === '') return '';
  var n = Number(String(v).replace(',', '.'));
  return isNaN(n) ? '' : n;
}

function ahora() {
  return Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH:mm:ss');
}

function falla(estado, mensaje) {
  var error = new Error(mensaje);
  error.estado = estado;
  return error;
}

function responder(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(ContentService.MimeType.JSON);
}
