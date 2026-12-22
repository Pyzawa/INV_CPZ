// Levanta la app completa sin Netlify, Google ni la API de lectura: node test/servidor-local.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { crearPlanillaFalsa } from './planilla-falsa.mjs';

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const leerCuerpo = async (req) => { const p = []; for await (const c of req) p.push(c); return Buffer.concat(p).toString(); };
const escuchar = (s, puerto = 0) => new Promise((ok) => s.listen(puerto, '127.0.0.1', () => ok(s.address().port)));

export async function levantar({ puerto = 0, factura, lecturas = [] } = {}) {
  const planilla = crearPlanillaFalsa();
  const externo = createServer(async (req, res) => {
    const cuerpo = await leerCuerpo(req);
    res.setHeader('content-type', 'application/json');
    if (req.url === '/planilla') return res.end(planilla.doPost(cuerpo));
    lecturas.push(JSON.parse(cuerpo));
    return res.end(JSON.stringify({ id: 'msg_prueba', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(factura) }] }));
  });
  const p = await escuchar(externo);
  Object.assign(process.env, {
    CLAVE_REGISTRO: 'cocina-prueba', CLAVE_ADMIN: 'admin-prueba-local', SESION_SECRETO: 'solo-para-pruebas', APPS_SCRIPT_URL: `http://127.0.0.1:${p}/planilla`,
    APPS_SCRIPT_SECRETO: planilla.secreto, ANTHROPIC_API_KEY: 'prueba', ANTHROPIC_BASE_URL: `http://127.0.0.1:${p}`,
  });
  const funciones = {};
  for (const n of ['sesion', 'datos', 'leer-factura']) {
    const m = await import(`../netlify/functions/${n}.mjs`);
    funciones[m.config.path] = m.default;
  }
  const servidor = createServer(async (req, res) => {
    const fn = funciones[req.url];
    if (fn) {
      const r = await fn(new Request(`http://local${req.url}`, { method: req.method, headers: req.headers, body: req.method === 'POST' ? await leerCuerpo(req) : undefined }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(await r.text());
    }
    const ruta = { '/': '/index.html', '/admin': '/admin.html' }[req.url] || req.url;
    try {
      const datos = await readFile(new URL(`../public${ruta}`, import.meta.url));
      res.writeHead(200, { 'content-type': TIPOS[extname(ruta)] || 'application/octet-stream' });
      res.end(datos);
    } catch { res.writeHead(404); res.end(); }
  });
  const url = `http://localhost:${await escuchar(servidor, puerto)}`;
  return { url, planilla, lecturas, cerrar: () => { servidor.close(); externo.close(); servidor.closeAllConnections(); externo.closeAllConnections(); } };
}

if (process.argv[1]?.endsWith('servidor-local.mjs')) {
  const { url } = await levantar({ puerto: 8888, factura: { es_documento_de_compra: true, proveedor: 'Pesquera de prueba', folio: '1234', fecha: '2026-12-21', lineas: [{ descripcion: 'Filete Salmon T/E Fresco 2/3 Lb', kilos: 18.29, materia_id: 'salmon' }, { descripcion: 'Camaron PYD Crudo 36-40', kilos: 10, materia_id: 'camaron' }] } });
  console.log(`App de prueba en ${url} (claves: cocina-prueba y admin-prueba-local)`);
}
