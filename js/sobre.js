// FonoGest Móvil · cifrado del sobre con WebCrypto (Plan_FonoGest_Movil_P1 §5).
// AES-256-GCM con una llave nueva por registro; la llave se envuelve con RSA-OAEP (SHA-256) con la llave pública de la laptop.
// El móvil no puede abrir lo que envía. Datos asociados: «fonogest-movil|<schema_ver>|<id>|<kind>» (igual que fonogest/movil_cifrado.py).

export const SCHEMA_VER = 1;

const aBytes = b64 => Uint8Array.from(atob(b64.replace(/\s+/g, '')), c => c.charCodeAt(0));
const aB64 = bytes => { let s = ''; new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };

export async function importarLlavePublica(spkiB64) {
  try {
    return await crypto.subtle.importKey('spki', aBytes(spkiB64), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  } catch {
    throw new Error('La llave pública no es válida. Cópiala de nuevo desde FonoGest en la laptop.');
  }
}

export function datosAsociados(schemaVer, id, kind) {
  return new TextEncoder().encode(`fonogest-movil|${schemaVer}|${id}|${kind}`);
}

// registro: { schema_ver, id, kind, captured_at, device_label, ... }. Devuelve la fila para la tabla inbox.
export async function cerrarSobre(llavePublica, registro) {
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const claro = new TextEncoder().encode(JSON.stringify(registro));
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: datosAsociados(registro.schema_ver, registro.id, registro.kind), tagLength: 128 }, aes, claro);
  const envuelta = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, llavePublica, await crypto.subtle.exportKey('raw', aes));
  return {
    id: registro.id, kind: registro.kind, schema_ver: registro.schema_ver, captured_at: registro.captured_at,
    device_label: registro.device_label || null,
    enc_key: aB64(envuelta), iv: aB64(iv), ciphertext: aB64(cifrado),   // WebCrypto deja la etiqueta GCM al final
  };
}
