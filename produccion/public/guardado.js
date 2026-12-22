// Almacenamiento del teléfono: el borrador y la cola de registros sin enviar sobreviven a cierres y cortes de señal.
let abierta;
function base() {
  abierta ??= new Promise((ok, mal) => {
    const pedido = indexedDB.open('produccion', 1);
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore('cola', { keyPath: 'uid' });
      pedido.result.createObjectStore('varios');
    };
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => mal(pedido.error);
  });
  return abierta;
}

async function operar(almacen, modo, fn) {
  const db = await base();
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacen, modo);
    const pedido = fn(tx.objectStore(almacen));
    tx.oncomplete = () => ok(pedido.result);
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error);
  });
}

export const cola = {
  todos: () => operar('cola', 'readonly', (s) => s.getAll()),
  poner: (item) => operar('cola', 'readwrite', (s) => s.put(item)),
  quitar: (uid) => operar('cola', 'readwrite', (s) => s.delete(uid)),
};
export const varios = {
  leer: (clave) => operar('varios', 'readonly', (s) => s.get(clave)),
  poner: (clave, valor) => operar('varios', 'readwrite', (s) => s.put(valor, clave)),
  quitar: (clave) => operar('varios', 'readwrite', (s) => s.delete(clave)),
};
