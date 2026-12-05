// FonoGest Móvil · buzón en Supabase por su API REST (sin librerías: más liviano y funciona igual en Safari).
// Solo inicia sesión y deja sobres cifrados en la tabla «inbox». Nunca lee ni borra: eso lo hace la laptop.

const TIEMPO = 15000;

export class NubeError extends Error {
  constructor(mensaje, tipo) { super(mensaje); this.tipo = tipo; }   // tipo: 'red', 'sesion', 'pausado', 'otro'
}

async function pedir(url, opciones) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TIEMPO);
  try {
    return await fetch(url, { ...opciones, signal: control.signal, cache: 'no-store' });
  } catch {
    throw new NubeError(navigator.onLine ? 'No se pudo conectar con el buzón. Si persiste, revisa en supabase.com que el proyecto no esté pausado.'
      : 'Sin conexión.', navigator.onLine ? 'pausado' : 'red');
  } finally {
    clearTimeout(reloj);
  }
}

const base = url => String(url || '').replace(/\/+$/, '');

async function mensajeDe(respuesta) {
  try { const j = await respuesta.json(); return j.error_description || j.msg || j.message || j.error || ''; } catch { return ''; }
}

function sesionDe(j) {
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60000,
    email: j.user?.email || '' };
}

export async function iniciarSesion(config, email, contrasena) {
  const r = await pedir(`${base(config.url)}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: config.anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: contrasena }) });
  if (r.status === 400 || r.status === 401) throw new NubeError('Correo o contraseña incorrectos.', 'sesion');
  if (!r.ok) throw new NubeError(`El buzón respondió con un error (${r.status}). ${await mensajeDe(r)}`.trim(), r.status >= 500 ? 'pausado' : 'otro');
  return sesionDe(await r.json());
}

export async function renovar(config, sesion) {
  const r = await pedir(`${base(config.url)}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: { apikey: config.anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: sesion.refresh_token }) });
  if (r.status === 400 || r.status === 401) throw new NubeError('La sesión venció. Vuelve a iniciar sesión.', 'sesion');
  if (!r.ok) throw new NubeError(`El buzón respondió con un error (${r.status}).`, r.status >= 500 ? 'pausado' : 'otro');
  return sesionDe(await r.json());
}

// Sube un sobre. Si ya estaba (reintento), el buzón lo ignora: el id es la llave.
export async function subirSobre(config, sesion, fila) {
  const r = await pedir(`${base(config.url)}/rest/v1/inbox`, {
    method: 'POST',
    headers: { apikey: config.anon, Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(fila) });
  if (r.ok || r.status === 409) return true;
  if (r.status === 401) throw new NubeError('La sesión venció.', 'sesion');
  throw new NubeError(`El buzón no aceptó el registro (${r.status}). ${await mensajeDe(r)}`.trim(), r.status >= 500 ? 'pausado' : 'otro');
}
