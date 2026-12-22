import { calcular, hoyEnChile, numero, validar } from './calculo.js';
import { RESULTADO, h, kg, pct, poner } from './comun.js';

export const nuevoRegistro = () => ({
  uid: crypto.randomUUID(), fecha: hoyEnChile(), responsable: '', materia_id: '', peso_factura: '', peso_recibido: '',
  motivo_diferencia: '', peso_descongelado: '', merma: '', envases: '', formatos: [], factura: null, foto_uid: '', observacion: '',
});

const activo = (x) => x.activo === true || x.activo === 'TRUE' || x.activo === 'VERDADERO';
const si = (v) => v === true || v === 'TRUE' || v === 'VERDADERO';
const porOrden = (a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0);
let serie = 0;

/**
 * Formulario de una producción, compartido por el panel de registro y la corrección del administrador.
 * `registro` se modifica en el lugar; `alCambiar` avisa para guardar el borrador.
 */
export function crearFormulario({ registro, catalogo, alCambiar = () => {} }) {
  const raiz = h('div');
  const pre = `f${++serie}-`;
  let mostrarErrores = false;
  const huecos = {};
  const materia = () => catalogo.materias.find((m) => String(m.id) === String(registro.materia_id));

  const marcarErrores = () => {
    const errores = mostrarErrores ? validar(registro, materia()) : {};
    for (const [campo, { hueco, control }] of Object.entries(huecos)) {
      hueco.textContent = errores[campo] || '';
      if (control) control.setAttribute('aria-invalid', String(Boolean(errores[campo])));
    }
  };
  const cambio = () => { pintarResultado(); marcarErrores(); alCambiar(); };

  function campo(clave, texto, control, ayuda) {
    const id = pre + clave;
    control.id = id;
    const hueco = h('p', { clase: 'error', id: `${id}-e` });
    control.setAttribute('aria-describedby', `${id}-e`);
    huecos[clave] = { hueco, control };
    return h('div', { clase: 'campo' }, h('label', { htmlFor: id }, texto),
      control.dataset.kg ? h('div', { clase: 'peso' }, control, h('span', {}, 'kg')) : control, hueco, ayuda && h('p', { clase: 'ayuda' }, ayuda));
  }
  function peso(objeto, clave, extra) {
    const c = h('input', {
      type: 'text', inputMode: 'decimal', autocomplete: 'off', value: String(objeto[clave] ?? '').replace('.', ','),
      al_input: () => { objeto[clave] = c.value; extra?.(); cambio(); },
    });
    c.dataset.kg = '1';
    return c;
  }
  function lista(clave, opciones, vacio, extra) {
    const c = h('select', { al_change: () => { registro[clave] = c.value; extra?.(); cambio(); } },
      h('option', { value: '' }, vacio), opciones.map(([v, t]) => h('option', { value: v }, t)));
    c.value = registro[clave] ?? '';
    return c;
  }

  const zonaDiferencia = h('div');
  const zonaFormatos = h('section');
  const zonaResultado = h('section', { 'aria-live': 'polite' });

  function pintarDiferencia() {
    const [f, r] = [numero(registro.peso_factura), numero(registro.peso_recibido)];
    const hay = f > 0 && r > 0 && Math.abs(f - r) >= 0.05;
    if (!hay) { registro.motivo_diferencia = ''; zonaDiferencia.replaceChildren(); return; }
    if (zonaDiferencia.dataset.lista && zonaDiferencia.childElementCount) {
      zonaDiferencia.querySelector('p').textContent = textoDiferencia(f, r);
      return;
    }
    zonaDiferencia.dataset.lista = '1';
    const c = lista('motivo_diferencia', [['Llegó con otro peso', 'Llegó con otro peso'], ['Se produce solo una parte', 'Se produce solo una parte'], ['Otro', 'Otro']], 'Elige el motivo (opcional)');
    c.id = `${pre}motivo`;
    zonaDiferencia.replaceChildren(h('div', { clase: 'campo' }, h('p', { clase: 'aviso' }, textoDiferencia(f, r)), h('label', { htmlFor: c.id, style: 'margin-top:10px' }, '¿Por qué es distinto?'), c));
  }
  const textoDiferencia = (f, r) => `Hay ${kg(Math.abs(Math.round((r - f) * 1000) / 1000))} ${r < f ? 'menos' : 'más'} que en la factura.`;

  function pintarFormatos() {
    for (const k of Object.keys(huecos)) if (k.startsWith('formato')) delete huecos[k];
    const m = materia();
    if (!m) {
      poner(zonaFormatos, h('h2', {}, 'Formatos producidos'), h('p', { clase: 'ayuda' }, 'Elige la materia prima para ver sus formatos.'));
      return;
    }
    const usados = new Set(registro.formatos.map((f) => String(f.formato_id)));
    const formatos = catalogo.formatos.filter((f) => String(f.materia_id) === String(m.id) && (activo(f) || usados.has(String(f.id)))).sort(porOrden);
    registro.formatos = formatos.map((f) => registro.formatos.find((x) => String(x.formato_id) === String(f.id)) || { formato_id: String(f.id), unidades: '', porciones: '', peso: '' });
    const general = h('p', { clase: 'error', role: 'alert' });
    huecos.formatos = { hueco: general };
    poner(zonaFormatos, h('h2', {}, 'Formatos producidos'), h('div', {}, formatos.map((f, i) => {
      const dato = registro.formatos[i];
      const hueco = h('p', { clase: 'error' });
      const ayuda = h('p', { clase: 'ayuda' });
      huecos[`formato:${f.id}`] = { hueco };
      const porPorcion = numero(f.kg_por_porcion);
      const revisar = () => {
        const [p, k] = [numero(dato.porciones), numero(dato.peso)];
        if (!porPorcion || !p) ayuda.textContent = '';
        else if (!k) ayuda.textContent = `${p} porciones deberían pesar cerca de ${kg(Math.round(p * porPorcion * 1000) / 1000)}.`;
        else ayuda.textContent = `Cada porción pesa ${Math.round((k / p) * 1000)} g. Lo esperado es ${Math.round(porPorcion * 1000)} g.`;
      };
      const entrada = (clave, texto, unidad) => {
        const c = peso(dato, clave, revisar);
        c.id = `${pre}${f.id}-${clave}`;
        return h('div', {}, h('label', { htmlFor: c.id }, texto), unidad ? h('div', { clase: 'peso' }, c, h('span', {}, unidad)) : c);
      };
      const bloque = h('div', { clase: 'formato', role: 'group', 'aria-label': f.nombre }, h('h3', {}, f.nombre),
        h('div', { clase: 'tres' }, entrada('unidades', 'Unidades'), entrada('porciones', 'Porciones'), entrada('peso', 'Peso', 'kg')), ayuda, hueco);
      revisar();
      return bloque;
    })), si(m.pide_envases) && campo('envases', 'Peso de las bolsas vacías', peso(registro, 'envases'), 'Se descuenta del peso producido.'), general);
  }

  function pintarResultado() {
    const m = materia();
    const c = calcular(registro, m);
    if (c.rendimiento === null || Number.isNaN(c.procesado)) { zonaResultado.hidden = true; return; }
    zonaResultado.hidden = false;
    const dato = (t, v) => h('div', {}, h('dt', {}, t), h('dd', {}, v));
    const mensajes = {
      bajo: ['mal', `Rinde ${pct(c.rendimiento)} y lo habitual es ${pct(c.esperado)}. Revisa los pesos antes de guardar o explica el motivo en observaciones.`],
      sobra: ['mal', 'Lo producido más la merma pesa más que lo recibido. Revisa los pesos.'],
      alto: ['', `Rinde ${pct(c.rendimiento)}, más que lo habitual (${pct(c.esperado)}). Revisa que no falte anotar merma.`],
      normal: ['bien', `Rendimiento dentro de lo habitual (${pct(c.esperado)}).`],
    };
    const [tono, texto] = mensajes[c.estado] || [];
    poner(zonaResultado, h('h2', {}, 'Resultado'),
      h('dl', { clase: 'resumen' }, dato('Producido', kg(c.procesado)), dato('Rendimiento', pct(c.rendimiento)),
        dato('Merma', kg(numero(registro.merma) || 0)), c.sin_explicar !== null && dato(si(m?.coccion) ? 'Cocción y diferencia' : 'Sin explicar', kg(c.sin_explicar)),
        c.perdida_descongelado !== null && dato('Pérdida al descongelar', kg(c.perdida_descongelado))),
      texto && h('p', { clase: `aviso ${tono}` }, texto));
  }

  function pintar() {
    for (const k of Object.keys(huecos)) delete huecos[k];
    delete zonaDiferencia.dataset.lista;
    const m = materia();
    const fecha = h('input', { type: 'date', max: hoyEnChile(), value: registro.fecha, al_change: () => { registro.fecha = fecha.value; cambio(); } });
    const observacion = h('textarea', { rows: 2, value: registro.observacion || '', al_input: () => { registro.observacion = observacion.value; alCambiar(); } });
    const personas = catalogo.responsables.filter((r) => activo(r) || r.nombre === registro.responsable).map((r) => [r.nombre, r.nombre]);
    const materias = catalogo.materias.filter((x) => activo(x) || String(x.id) === String(registro.materia_id)).sort(porOrden).map((x) => [String(x.id), x.nombre]);
    poner(raiz, 
      h('section', {}, h('h2', {}, 'Producción'),
        h('div', { clase: 'dos' }, campo('fecha', 'Fecha', fecha), campo('responsable', 'Responsable', lista('responsable', personas, 'Elegir'))),
        campo('materia_id', 'Materia prima', lista('materia_id', materias, 'Elegir', () => { registro.formatos = []; pintar(); }), m?.insumo_maestro ? `Insumo maestro: ${m.insumo_maestro}` : ''),
        h('div', { clase: 'dos' },
          campo('peso_factura', 'Peso en factura', peso(registro, 'peso_factura', pintarDiferencia)),
          campo('peso_recibido', 'Peso recibido', peso(registro, 'peso_recibido', pintarDiferencia))),
        zonaDiferencia,
        si(m?.pide_descongelado) && campo('peso_descongelado', 'Peso descongelado', peso(registro, 'peso_descongelado'), 'Solo si llegó congelado.'),
        campo('merma', 'Merma', peso(registro, 'merma'), 'Déjalo vacío si no hubo. 500 gramos se escriben 0,5.')),
      zonaFormatos, zonaResultado,
      h('section', {}, campo('observacion', 'Observaciones', observacion)));
    pintarDiferencia(); pintarFormatos(); pintarResultado(); marcarErrores();
  }

  pintar();
  return {
    raiz, pintar,
    revisar() {
      mostrarErrores = true;
      marcarErrores();
      const errores = validar(registro, materia());
      if (Object.keys(errores).length) {
        const primero = [...raiz.querySelectorAll('.error')].find((e) => e.textContent);
        primero?.closest('.campo, .formato, section')?.scrollIntoView({ block: 'center' });
        return false;
      }
      return true;
    },
  };
}

export { RESULTADO, activo, si, porOrden };
