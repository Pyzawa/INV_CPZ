// Imita lo justo de Google Apps Script para ejecutar Code.gs en Node, en pruebas y en desarrollo local.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export function crearPlanillaFalsa() {
  const hojas = {};
  const fotos = {};
  const propiedades = {};
  const crearHoja = (nombre) => {
    const filas = [];
    const ancho = () => Math.max(1, ...filas.map((f) => f.length));
    const hoja = {
      filas,
      getLastRow: () => filas.length,
      getLastColumn: ancho,
      getMaxRows: () => 1000,
      insertRowsAfter() {},
      setFrozenRows() {},
      appendRow: (f) => filas.push([...f]),
      getDataRange: () => hoja.getRange(1, 1, filas.length, ancho()),
      getRange: (f, c, nf = 1, nc = 1) => ({
        getValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => filas[f - 1 + i]?.[c - 1 + j] ?? '')),
        setValues: (v) => v.forEach((fila, i) => fila.forEach((x, j) => { (filas[f - 1 + i] ??= [])[c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; })),
        setValue(x) { this.setValues([[x]]); },
        setNumberFormat() {},
      }),
    };
    return (hojas[nombre] = hoja);
  };
  const libro = {
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: crearHoja,
    getSpreadsheetTimeZone: () => 'America/Santiago',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/prueba',
  };
  const formato = (d, zona, patron) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(d);
    return patron.length > 10 ? `${dia} ${p.hour}:${p.minute}:${p.second}` : dia;
  };
  const contexto = vm.createContext({
    console, Date, JSON,
    SpreadsheetApp: { getActiveSpreadsheet: () => libro, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => propiedades[k] ?? null, setProperty: (k, v) => { propiedades[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Logger: { log() {} },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ texto: t, setMimeType() { return this; } }) },
    Utilities: { getUuid: randomUUID, formatDate: formato, base64Decode: (b) => Buffer.from(b, 'base64'), newBlob: (datos, tipo, nombre) => ({ datos, nombre }) },
    DriveApp: {
      createFolder: () => ({ getId: () => 'carpeta' }),
      getFolderById: () => ({
        getFilesByName: (n) => ({ hasNext: () => n in fotos, next: () => ({ getUrl: () => `https://drive.google.com/${n}` }) }),
        createFile: (b) => { fotos[b.nombre] = b.datos; return { getUrl: () => `https://drive.google.com/${b.nombre}` }; },
      }),
    },
  });
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), contexto);
  contexto.configurar();
  const cargar = (nombre, filas) => {
    const cabecera = hojas[nombre].filas[0];
    filas.forEach((f) => hojas[nombre].appendRow(cabecera.map((c) => f[c] ?? '')));
  };
  cargar('MATERIAS', [
    { id: 'salmon', nombre: 'Salmón', insumo_maestro_id: 50, insumo_maestro: 'Filete Salmon Trim E', palabras_factura: 'Filete Salmon T/E', rendimiento_esperado: 0.95, tolerancia: 0.05, activo: true, orden: 1 },
    { id: 'camaron', nombre: 'Camarón 36/40', insumo_maestro_id: 31, insumo_maestro: 'Camarones 36-40 p&d', palabras_factura: 'Camaron PYD 36-40', rendimiento_esperado: 0.77, tolerancia: 0.05, pide_descongelado: true, pide_envases: true, activo: true, orden: 2 },
    { id: 'garbanzo', nombre: 'Garbanzo', insumo_maestro_id: 57, insumo_maestro: 'Garbanzo (granel)', agrega_peso: true, activo: true, orden: 3 },
  ]);
  cargar('FORMATOS', [
    { id: 'sal-200', materia_id: 'salmon', nombre: 'Porción 200 g', kg_por_porcion: 0.2, activo: true, orden: 1 },
    { id: 'sal-tar', materia_id: 'salmon', nombre: 'Tártaro', kg_por_porcion: 0.12, activo: true, orden: 2 },
    { id: 'cam-120', materia_id: 'camaron', nombre: 'Bolsa de 120 unidades', activo: true, orden: 1 },
    { id: 'gar-hum', materia_id: 'garbanzo', nombre: 'Hummus', activo: true, orden: 1 },
  ]);
  cargar('RESPONSABLES', [{ nombre: 'Persona A', activo: true }, { nombre: 'Persona B', activo: true }]);
  return { hojas, fotos, secreto: propiedades.SECRETO, doPost: (cuerpo) => contexto.doPost({ postData: { contents: cuerpo } }).texto };
}
