export class ErrorApi extends Error {
  constructor(estado, mensaje, detalle) { super(mensaje); this.estado = estado; this.detalle = detalle; }
}

// Crea un elemento. Los textos siempre entran como texto, nunca como HTML.
export function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('al_')) el.addEventListener(k.slice(3), v);
    else if (k === 'clase') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  poner(el, ...hijos);
  return el;
}

// Reemplaza el contenido de un elemento y omite lo que venga vacío.
export function poner(el, ...hijos) {
  el.replaceChildren(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
}

export const kg = (n) => (n === null || n === undefined || n === '' ? '–' : `${Number(n).toLocaleString('es-CL', { maximumFractionDigits: 3 })} kg`);
export const pct = (n) => (n === null || n === undefined || n === '' ? '–' : `${(Number(n) * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`);
export const fechaCorta = (f) => (f ? f.split('-').reverse().join('-') : '–');
export const RESULTADO = {
  normal: 'Normal', bajo: 'Rinde menos', alto: 'Rinde más', sobra: 'Pesos no cuadran', sin_referencia: 'Sin referencia', sin_datos: 'Sin datos',
};

const claveToken = (rol) => `produccion.token.${rol}`;
export const sesion = {
  token: (rol) => localStorage.getItem(claveToken(rol)),
  guardar: (rol, token) => localStorage.setItem(claveToken(rol), token),
  borrar: (rol) => localStorage.removeItem(claveToken(rol)),
};

async function enviar(ruta, cuerpo, token) {
  let r;
  try {
    r = await fetch(ruta, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión.');
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(r.status, json.error || (r.status === 429 ? 'Demasiados intentos. Espera un minuto.' : 'El servidor no respondió bien.'), json.detalle);
  return json;
}

export const api = (rol, accion, datos) => enviar('/api/datos', { accion, datos }, sesion.token(rol));
export const leerFactura = (rol, imagen) => enviar('/api/leer-factura', { imagen }, sesion.token(rol));

// Muestra la pantalla de clave y resuelve cuando entra con un rol permitido.
export function pedirClave(contenedor, rol, titulo, mensaje = '') {
  return new Promise((resolver) => {
    const clave = h('input', { type: 'password', id: 'clave', autocomplete: 'current-password', required: true });
    const error = h('p', { clase: 'error', role: 'alert' }, mensaje);
    const boton = h('button', { clase: 'principal ancho-total', type: 'submit' }, 'Entrar');
    const form = h('form', {
      clase: 'entrada',
      al_submit: async (ev) => {
        ev.preventDefault();
        boton.disabled = true;
        try {
          const r = await enviar('/api/sesion', { clave: clave.value });
          if (rol === 'admin' && r.rol !== 'admin') throw new Error('Esa clave es del panel de registro, no de administración.');
          sesion.guardar(rol, r.token);
          resolver();
        } catch (e) { error.textContent = e.message; clave.select(); }
        boton.disabled = false;
      },
    }, h('section', {}, h('h2', {}, titulo), h('div', { clase: 'campo' }, h('label', { htmlFor: 'clave' }, 'Clave'), clave, error), boton));
    contenedor.replaceChildren(form);
    clave.focus();
  });
}

export async function reducirFoto(archivo, lado = 2200) {
  const mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, lado / Math.max(mapa.width, mapa.height));
  const lienzo = h('canvas', { width: Math.round(mapa.width * escala), height: Math.round(mapa.height * escala) });
  lienzo.getContext('2d').drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo abrir la foto.'))), 'image/jpeg', 0.82));
}

export const aBase64 = (blob) => new Promise((ok, mal) => {
  const lector = new FileReader();
  lector.onload = () => ok(lector.result.split(',')[1]);
  lector.onerror = () => mal(lector.error);
  lector.readAsDataURL(blob);
});
