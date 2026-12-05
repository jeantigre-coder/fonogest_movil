// FonoGest Móvil · almacenamiento local en IndexedDB.
// «ajustes»: configuración y datos de la cuenta (la sesión va cifrada con el PIN).
// «borradores»: registros a medio llenar, cifrados con la llave del PIN (nunca en claro).
// «cola»: sobres ya cifrados con la llave pública de la laptop, esperando subir o ya subidos.

const NOMBRE = 'fonogest-movil';
const VERSION = 1;
let conexion = null;

function abrir() {
  if (conexion) return conexion;
  conexion = new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(NOMBRE, VERSION);
    pedido.onupgradeneeded = () => {
      const db = pedido.result;
      if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes');
      if (!db.objectStoreNames.contains('borradores')) db.createObjectStore('borradores', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('cola')) db.createObjectStore('cola', { keyPath: 'id' });
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rechazar(new Error('Este navegador no permite guardar datos locales (¿modo privado?).'));
  });
  return conexion;
}

async function operar(almacen, modo, fn) {
  const db = await abrir();
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(almacen, modo);
    const pedido = fn(tx.objectStore(almacen));
    tx.oncomplete = () => resolver(pedido?.result);
    tx.onerror = () => rechazar(tx.error || new Error('No se pudo guardar en el dispositivo.'));
    tx.onabort = () => rechazar(tx.error || new Error('No se pudo guardar en el dispositivo.'));
  });
}

export const leerAjuste = clave => operar('ajustes', 'readonly', s => s.get(clave));
export const guardarAjuste = (clave, valor) => operar('ajustes', 'readwrite', s => s.put(valor, clave));
export const borrarAjuste = clave => operar('ajustes', 'readwrite', s => s.delete(clave));

export const listar = almacen => operar(almacen, 'readonly', s => s.getAll());
export const leer = (almacen, id) => operar(almacen, 'readonly', s => s.get(id));
export const guardar = (almacen, valor) => operar(almacen, 'readwrite', s => s.put(valor));
export const borrar = (almacen, id) => operar(almacen, 'readwrite', s => s.delete(id));
export const vaciar = almacen => operar(almacen, 'readwrite', s => s.clear());

// Pide al navegador que no borre estos datos por falta de espacio (iOS puede limpiar el almacenamiento de las páginas web).
export async function pedirPersistencia() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
