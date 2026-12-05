import { guardarAjuste } from '../js/almacen.js';
import { importarLlavePublica } from '../js/sobre.js';
document.getElementById('f').addEventListener('submit', async ev => {
  ev.preventDefault();
  const publica = ev.target.publica.value.replace(/\s+/g, ''), e = document.getElementById('e');
  try { await importarLlavePublica(publica); } catch (x) { e.textContent = x.message; e.hidden = false; return; }
  await guardarAjuste('config', { url: location.origin, anon: 'anon-prueba', publica, dispositivo: 'Prueba en la computadora' });
  location.href = '../index.html';
});
