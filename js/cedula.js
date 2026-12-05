// Cédula ecuatoriana: 10 dígitos, provincia 01–24 (o 30 para registrados en el exterior), tercer dígito menor que 6
// y dígito verificador por módulo 10 (coeficientes 2,1,2,1,…; si el producto pasa de 9 se le resta 9).
export function validarCedula(texto) {
  const c = String(texto || '').trim();
  if (!c) return { valida: false, vacia: true, mensaje: 'Sin cédula: podrás emparejar el registro a mano en la laptop.' };
  if (!/^\d{10}$/.test(c)) return { valida: false, mensaje: 'La cédula tiene 10 dígitos.' };
  const provincia = Number(c.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) return { valida: false, mensaje: 'Los dos primeros dígitos no corresponden a una provincia.' };
  if (Number(c[2]) >= 6) return { valida: false, mensaje: 'El tercer dígito de una cédula de persona es menor que 6.' };
  let suma = 0;
  for (let i = 0; i < 9; i += 1) {
    let p = Number(c[i]) * (i % 2 === 0 ? 2 : 1);
    if (p > 9) p -= 9;
    suma += p;
  }
  const verificador = (10 - (suma % 10)) % 10;
  return verificador === Number(c[9]) ? { valida: true } : { valida: false, mensaje: 'El dígito verificador no coincide: revisa la cédula.' };
}
