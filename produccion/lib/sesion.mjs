import { createHmac, timingSafeEqual } from 'node:crypto';

const DURACION = { registro: 30 * 24 * 3600, admin: 12 * 3600 };

export class ErrorApi extends Error {
  constructor(estado, mensaje, detalle) {
    super(mensaje);
    this.estado = estado;
    this.detalle = detalle;
  }
}

export function variable(nombre) {
  const valor = process.env[nombre];
  if (!valor) throw new ErrorApi(500, `Falta configurar ${nombre} en Netlify.`);
  return valor;
}

const firmar = (texto) => createHmac('sha256', `sesion:${variable('APPS_SCRIPT_SECRETO')}`).update(texto).digest('base64url');

function iguales(a, b) {
  const x = createHmac('sha256', 'comparar').update(String(a)).digest();
  const y = createHmac('sha256', 'comparar').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

export function rolSegunClave(clave) {
  const admin = variable('CLAVE_ADMIN');
  const registro = variable('CLAVE_REGISTRO');
  if (admin.length < 10) throw new ErrorApi(500, 'CLAVE_ADMIN debe tener al menos 10 caracteres.');
  if (registro.length < 6) throw new ErrorApi(500, 'CLAVE_REGISTRO debe tener al menos 6 caracteres.');
  if (iguales(clave, admin)) return 'admin';
  if (iguales(clave, registro)) return 'registro';
  return null;
}

export function crearToken(rol, ahora = Date.now()) {
  const cuerpo = Buffer.from(JSON.stringify({ rol, exp: Math.floor(ahora / 1000) + DURACION[rol] })).toString('base64url');
  return `${cuerpo}.${firmar(cuerpo)}`;
}

export function exigirRol(req, roles) {
  const [cuerpo, firma] = (req.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
  if (!cuerpo || !firma || !iguales(firma, firmar(cuerpo))) throw new ErrorApi(401, 'Ingresa la clave para continuar.');
  const { rol, exp } = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
  if (exp < Date.now() / 1000) throw new ErrorApi(401, 'La sesión venció. Ingresa la clave otra vez.');
  if (!roles.includes(rol)) throw new ErrorApi(403, 'Esta acción es solo para administración.');
  return rol;
}

export function manejar(fn) {
  return async (req) => {
    try {
      if (req.method !== 'POST') throw new ErrorApi(405, 'Método no permitido.');
      return Response.json(await fn(req));
    } catch (error) {
      if (error instanceof ErrorApi) {
        return Response.json({ error: error.message, detalle: error.detalle }, { status: error.estado });
      }
      console.error(error);
      return Response.json({ error: 'Ocurrió un error en el servidor. Intenta otra vez.' }, { status: 500 });
    }
  };
}
