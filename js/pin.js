// FonoGest Móvil · PIN local (plan §5.3): PBKDF2-SHA256 (310 000 iteraciones) → llave AES-GCM 256 que solo vive en memoria.
// Con ella se cifran los borradores y la sesión de la cuenta. Un texto de comprobación cifrado permite saber si el PIN es correcto.

export const ITERACIONES = 310000;
const COMPROBACION = 'fonogest-movil-pin-v1';

export const aB64 = bytes => { let s = ''; new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
export const deB64 = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

export async function derivarLlave(pin, salB64, iteraciones = ITERACIONES) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64(salB64), iterations: iteraciones },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function cifrarLocal(llave, valor) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(JSON.stringify(valor)));
  return { iv: aB64(iv), ct: aB64(ct) };
}

export async function descifrarLocal(llave, caja) {
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(caja.iv) }, llave, deB64(caja.ct));
  return JSON.parse(new TextDecoder().decode(claro));
}

// Crea el PIN: devuelve lo que se guarda (sal, iteraciones y comprobación) y la llave para esta sesión.
export async function crearPin(pin) {
  const sal = aB64(crypto.getRandomValues(new Uint8Array(16)));
  const llave = await derivarLlave(pin, sal);
  return { guardado: { sal, iteraciones: ITERACIONES, comprobacion: await cifrarLocal(llave, COMPROBACION) }, llave };
}

// Devuelve la llave si el PIN es correcto; null si no.
export async function abrirConPin(pin, guardado) {
  const llave = await derivarLlave(pin, guardado.sal, guardado.iteraciones);
  try {
    return (await descifrarLocal(llave, guardado.comprobacion)) === COMPROBACION ? llave : null;
  } catch {
    return null;
  }
}

export const pinValido = pin => /^\d{4,8}$/.test(pin);
