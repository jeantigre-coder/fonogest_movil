// FonoGest Móvil · aplicación (Plan_FonoGest_Movil_P1, fase 2). Captura sin conexión, borradores cifrados con el PIN,
// sobres cifrados con la llave pública de la laptop y subida al buzón de Supabase cuando hay internet.
import { leerAjuste, guardarAjuste, borrarAjuste, listar, leer, guardar, borrar, vaciar, pedirPersistencia } from './js/almacen.js';
import { crearPin, abrirConPin, cifrarLocal, descifrarLocal, pinValido } from './js/pin.js';
import { iniciarSesion, renovar, subirSobre, NubeError } from './js/nube.js';
import { importarLlavePublica, cerrarSobre, SCHEMA_VER } from './js/sobre.js';
import { validarCedula } from './js/cedula.js';
import { esc, seccionesHTML, leerRespuestas, leerPregunta, filaTablaHTML, textoRespuesta, MAX_FILAS } from './js/formulario.js';

const BLOQUEO_MS = 5 * 60 * 1000;
const SUBIDO_VIGENCIA_MS = 24 * 3600 * 1000;
const AVISO_COLA_MS = 3 * 24 * 3600 * 1000;
const app = document.getElementById('app');
const est = { config: null, llave: null, sesion: null, ultimoUso: Date.now(), indice: null, forms: {}, intentos: 0, esperaHasta: 0, sincronizando: false };

// --- utilidades ----------------------------------------------------------------------------------------------------------------
const $ = (s, r = app) => r.querySelector(s);
const $$ = (s, r = app) => [...r.querySelectorAll(s)];
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
const ahoraLocal = () => {
  const d = new Date(), z = -d.getTimezoneOffset(), p = n => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${z >= 0 ? '+' : '-'}${p(z / 60)}:${p(z % 60)}`;
};
const fecha = iso => { try { return new Date(iso).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };
const edadAnios = nac => {
  const [a, m, d] = String(nac || '').split('-').map(Number); if (!a) return null;
  const h = new Date(); return h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) ? 1 : 0);
};
function aviso(texto) {
  const t = document.getElementById('aviso');
  t.textContent = texto; t.hidden = false;
  clearTimeout(aviso.reloj); aviso.reloj = setTimeout(() => { t.hidden = true; }, 3500);
}
function mostrar(html, enfoque = 'h1') {
  app.innerHTML = html;
  window.scrollTo(0, 0);
  $(enfoque)?.focus?.({ preventScroll: true });
}
function error(id, texto) { const e = $(`#${id}`); if (e) { e.textContent = texto; e.hidden = !texto; } }
const cabecera = (titulo, extra = '') => `<header class="barra"><div class="marca"><img src="iconos/icono-192.png" alt="" width="36" height="36"><span>FonoGest <b>Móvil</b></span></div>${extra}</header>
  <h1 tabindex="-1">${esc(titulo)}</h1>`;

// --- arranque ------------------------------------------------------------------------------------------------------------------
async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  pedirPersistencia();
  ['pointerdown', 'keydown', 'input', 'touchstart'].forEach(e => document.addEventListener(e, () => { est.ultimoUso = Date.now(); }, { passive: true }));
  setInterval(() => { if (est.llave && Date.now() - est.ultimoUso > BLOQUEO_MS) bloquear(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && est.llave && Date.now() - est.ultimoUso > BLOQUEO_MS) bloquear(); });
  window.addEventListener('online', () => { actualizarConexion(); if (est.llave) sincronizar(); });
  window.addEventListener('offline', actualizarConexion);
  est.config = await leerAjuste('config');
  if (!est.config) return vistaConfigurar();
  if (!(await leerAjuste('pin'))) return vistaLogin();
  vistaDesbloquear();
}

function actualizarConexion() {
  const p = document.getElementById('conexion');
  if (p) { p.textContent = navigator.onLine ? 'En línea' : 'Sin conexión'; p.className = `pastilla ${navigator.onLine ? 'ok' : 'apagado'}`; }
}

function bloquear() {
  est.llave = null; est.sesion = null;
  vistaDesbloquear('Se bloqueó por inactividad. Lo escrito quedó guardado.');
}

// --- configuración inicial -----------------------------------------------------------------------------------------------------
function vistaConfigurar() {
  const c = est.config || {};
  mostrar(`${cabecera('Configurar')}
    <p class="intro">Datos que muestra FonoGest en la laptop (Configuración → Sincronización móvil). Se configuran una sola vez.</p>
    <form id="f" class="tarjeta" novalidate>
      <label>Dirección del buzón (Supabase)<input name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://xxxx.supabase.co" value="${esc(c.url || '')}"></label>
      <label>Llave pública del buzón (anon key)<textarea name="anon" rows="3" spellcheck="false">${esc(c.anon || '')}</textarea></label>
      <label>Llave pública de cifrado de la laptop<textarea name="publica" rows="4" spellcheck="false" placeholder="MIIBojANBgkqhkiG9w0BAQEFAAOCAY8A…">${esc(c.publica || '')}</textarea></label>
      <label>Nombre de este dispositivo<input name="dispositivo" maxlength="60" value="${esc(c.dispositivo || 'iPhone')}"></label>
      <p class="error" id="e" hidden></p>
      <button class="boton" type="submit">Guardar</button>
      ${est.config ? '<button class="boton secundario" type="button" id="volver">Volver</button>' : ''}
    </form>`);
  $('#volver')?.addEventListener('click', () => (est.llave ? vistaInicio() : vistaDesbloquear()));
  $('#f').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, url = f.url.value.trim().replace(/\/+$/, ''), anon = f.anon.value.trim(), publica = f.publica.value.trim().replace(/\s+/g, '');
    if (!/^https:\/\/[^\s/]+$/.test(url)) return error('e', 'Escribe la dirección completa del buzón, empezando por https://');
    if (anon.length < 20) return error('e', 'Pega la anon key del proyecto de Supabase.');
    try { await importarLlavePublica(publica); } catch (e) { return error('e', e.message); }
    est.config = { url, anon, publica, dispositivo: f.dispositivo.value.trim().slice(0, 60) || 'Dispositivo' };
    await guardarAjuste('config', est.config);
    if (est.llave) { aviso('Configuración guardada'); return vistaInicio(); }
    if (await leerAjuste('pin')) return vistaDesbloquear();
    vistaLogin();
  });
}

// --- cuenta y PIN -------------------------------------------------------------------------------------------------------------
function vistaLogin(motivo = '') {
  mostrar(`${cabecera('Iniciar sesión')}
    ${motivo ? `<p class="nota">${esc(motivo)}</p>` : ''}
    <form id="f" class="tarjeta" novalidate>
      <label>Correo<input name="email" type="email" autocomplete="username" inputmode="email"></label>
      <label>Contraseña<input name="clave" type="password" autocomplete="current-password"></label>
      <p class="error" id="e" hidden></p>
      <button class="boton" type="submit">Entrar</button>
      <button class="boton texto" type="button" id="config">Cambiar la configuración</button>
    </form>`);
  $('#config').addEventListener('click', vistaConfigurar);
  $('#f').addEventListener('submit', async ev => {
    ev.preventDefault();
    const boton = $('button[type=submit]'); boton.disabled = true; error('e', '');
    try {
      const sesion = await iniciarSesion(est.config, ev.target.email.value.trim(), ev.target.clave.value);
      if (est.llave) { est.sesion = sesion; await guardarAjuste('sesion', await cifrarLocal(est.llave, sesion)); aviso('Sesión iniciada'); sincronizar(); return vistaInicio(); }
      vistaCrearPin(sesion);
    } catch (e) {
      error('e', e.message);
    } finally { boton.disabled = false; }
  });
}

function vistaCrearPin(sesion) {
  mostrar(`${cabecera('Crea un PIN')}
    <p class="intro">El PIN abre la app y cifra los borradores en este dispositivo. Usa de 4 a 8 números. Si lo olvidas, se pierden los borradores sin terminar.</p>
    <form id="f" class="tarjeta" novalidate>
      <label>PIN<input name="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8"></label>
      <label>Repite el PIN<input name="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8"></label>
      <p class="error" id="e" hidden></p>
      <button class="boton" type="submit">Crear PIN</button>
    </form>`);
  $('#f').addEventListener('submit', async ev => {
    ev.preventDefault();
    const pin = ev.target.pin.value;
    if (!pinValido(pin)) return error('e', 'El PIN tiene de 4 a 8 números.');
    if (pin !== ev.target.pin2.value) return error('e', 'Los dos PIN no coinciden.');
    $('button[type=submit]').disabled = true;
    const { guardado, llave } = await crearPin(pin);
    await guardarAjuste('pin', guardado);
    est.llave = llave; est.sesion = sesion; est.ultimoUso = Date.now();
    await guardarAjuste('sesion', await cifrarLocal(llave, sesion));
    vistaInicio();
    sincronizar();
  });
}

function vistaDesbloquear(motivo = '') {
  mostrar(`${cabecera('Desbloquear')}
    ${motivo ? `<p class="nota">${esc(motivo)}</p>` : ''}
    <form id="f" class="tarjeta" novalidate>
      <label>PIN<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8"></label>
      <p class="error" id="e" hidden></p>
      <button class="boton" type="submit">Abrir</button>
      <button class="boton texto" type="button" id="olvide">Olvidé el PIN</button>
    </form>`, 'input');
  $('#olvide').addEventListener('click', olvidePin);
  $('#f').addEventListener('submit', async ev => {
    ev.preventDefault();
    if (Date.now() < est.esperaHasta) return error('e', `Demasiados intentos. Espera ${Math.ceil((est.esperaHasta - Date.now()) / 1000)} s.`);
    const boton = $('button[type=submit]'); boton.disabled = true; error('e', 'Comprobando…');
    const llave = await abrirConPin(ev.target.pin.value, await leerAjuste('pin'));
    boton.disabled = false;
    if (!llave) {
      est.intentos += 1;
      if (est.intentos >= 5) est.esperaHasta = Date.now() + 30000;
      ev.target.pin.value = '';
      return error('e', 'PIN incorrecto.');
    }
    est.intentos = 0; est.llave = llave; est.ultimoUso = Date.now();
    const caja = await leerAjuste('sesion');
    try { est.sesion = caja ? await descifrarLocal(llave, caja) : null; } catch { est.sesion = null; }
    vistaInicio();
    sincronizar();
  });
}

async function olvidePin() {
  if (!confirm('Se borrarán los borradores sin terminar (están cifrados con el PIN) y tendrás que iniciar sesión de nuevo. Los registros ya finalizados se conservan y se subirán. ¿Continuar?')) return;
  await vaciar('borradores');
  await borrarAjuste('pin'); await borrarAjuste('sesion');
  const cola = await listar('cola');
  for (const item of cola) { delete item.etiqueta; await guardar('cola', item); }   // la etiqueta estaba cifrada con el PIN anterior
  est.llave = null; est.sesion = null;
  vistaLogin('Inicia sesión y crea un PIN nuevo.');
}

// --- inicio ------------------------------------------------------------------------------------------------------------------
async function etiquetaDe(item) {
  if (!item.etiqueta) return { paciente: 'Registro finalizado', formulario: '' };
  try { return await descifrarLocal(est.llave, item.etiqueta); } catch { return { paciente: 'Registro finalizado', formulario: '' }; }
}

async function limpiarSubidos() {
  for (const item of await listar('cola')) {
    if (item.estado === 'subido' && Date.now() - Date.parse(item.subido) > SUBIDO_VIGENCIA_MS) await borrar('cola', item.id);
  }
}

async function vistaInicio() {
  if (!est.llave) return vistaDesbloquear();
  await limpiarSubidos();
  const borradores = [];
  for (const b of await listar('borradores')) {
    try { borradores.push({ ...(await descifrarLocal(est.llave, b.caja)), id: b.id }); } catch { /* de otro PIN: se ignora */ }
  }
  borradores.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  const cola = (await listar('cola')).sort((a, b) => b.creado.localeCompare(a.creado));
  const etiquetas = await Promise.all(cola.map(etiquetaDe));
  const pendientes = cola.filter(c => c.estado !== 'subido');
  const viejos = pendientes.filter(c => Date.now() - Date.parse(c.creado) > AVISO_COLA_MS);
  const ESTADO = { en_cola: 'En cola', subido: 'Subido', error: 'Con error' };
  mostrar(`${cabecera('Inicio', `<span id="conexion" class="pastilla"></span><button class="boton texto chico" id="bloquear" type="button">Bloquear</button>`)}
    ${viejos.length ? `<p class="nota alerta" role="alert">Hay ${viejos.length} registro(s) sin subir desde hace más de 3 días. Conéctate a internet y pulsa «Sincronizar ahora»: el teléfono podría borrar los datos de las páginas web.</p>` : ''}
    ${!est.sesion ? `<p class="nota alerta">Para subir registros tienes que iniciar sesión. <button class="boton texto chico" id="login" type="button">Iniciar sesión</button></p>` : ''}
    <div class="estado-sync" role="status"><span id="resumen">${pendientes.length ? `${pendientes.length} registro(s) sin subir` : 'Todo subido'}</span><span id="detalle-sync"></span></div>
    <div class="acciones">
      <button class="boton grande" id="nuevo" type="button">+ Nuevo registro</button>
      <button class="boton secundario grande" id="sync" type="button" ${pendientes.length ? '' : 'disabled'}>Sincronizar ahora</button>
    </div>
    <div class="columnas">
      <section class="tarjeta" aria-labelledby="h-b"><h2 id="h-b">Borradores</h2>
        ${borradores.length ? `<ul class="lista-registros">${borradores.map(b => `<li><div><b>${esc(`${b.paciente.nombres} ${b.paciente.apellidos}`.trim() || 'Sin nombre')}</b>
          <span class="tenue">${esc(b.titulo)} · ${Object.keys(b.respuestas).length} respondidas · ${esc(fecha(b.actualizado))}</span></div>
          <div class="botones-fila"><button class="boton chico" data-continuar="${b.id}" type="button">Continuar</button>
          <button class="boton texto chico peligro" data-eliminar="${b.id}" type="button">Eliminar</button></div></li>`).join('')}</ul>`
          : '<p class="vacio">No hay borradores.</p>'}</section>
      <section class="tarjeta" aria-labelledby="h-c"><h2 id="h-c">Finalizados</h2>
        ${cola.length ? `<ul class="lista-registros">${cola.map((c, i) => `<li><div><b>${esc(etiquetas[i].paciente)}</b>
          <span class="tenue">${esc(etiquetas[i].formulario)} · ${esc(fecha(c.creado))}</span>${c.mensaje && c.estado !== 'subido' ? `<span class="error">${esc(c.mensaje)}</span>` : ''}</div>
          <span class="pastilla ${c.estado === 'subido' ? 'ok' : c.estado === 'error' ? 'mal' : ''}">${ESTADO[c.estado] || c.estado}</span></li>`).join('')}</ul>`
          : '<p class="vacio">Todavía no hay registros finalizados.</p>'}</section>
    </div>
    <footer class="pie"><button class="boton texto chico" id="ajustes" type="button">Configuración</button>
      ${est.sesion ? '<button class="boton texto chico" id="salir" type="button">Cerrar sesión</button>' : ''}</footer>`);
  actualizarConexion();
  $('#bloquear').addEventListener('click', () => { est.llave = null; est.sesion = null; vistaDesbloquear(); });
  $('#login')?.addEventListener('click', () => vistaLogin());
  $('#nuevo').addEventListener('click', () => vistaPaciente());
  $('#sync').addEventListener('click', () => sincronizar(true));
  $('#ajustes').addEventListener('click', vistaConfigurar);
  $('#salir')?.addEventListener('click', async () => {
    if (!confirm('Se cerrará la sesión del buzón en este dispositivo. Los borradores y la cola se conservan.')) return;
    est.sesion = null; await borrarAjuste('sesion'); vistaInicio();
  });
  $$('[data-continuar]').forEach(b => b.addEventListener('click', () => abrirBorrador(b.dataset.continuar)));
  $$('[data-eliminar]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('¿Eliminar este borrador? No se puede recuperar.')) return;
    await borrar('borradores', b.dataset.eliminar); aviso('Borrador eliminado'); vistaInicio();
  }));
}

// --- sincronización ----------------------------------------------------------------------------------------------------------
async function sincronizar(manual = false) {
  if (est.sincronizando || !est.llave) return;
  const pendientes = (await listar('cola')).filter(c => c.estado !== 'subido');
  const detalle = m => { const d = document.getElementById('detalle-sync'); if (d) d.textContent = m ? ` · ${m}` : ''; };
  if (!pendientes.length) return;
  if (!navigator.onLine) { detalle('Sin conexión'); if (manual) aviso('Sin conexión: se subirán cuando haya internet'); return; }
  if (!est.sesion) { detalle('Inicia sesión para subir'); if (manual) vistaLogin('Inicia sesión para subir los registros.'); return; }
  est.sincronizando = true; detalle('Subiendo…');
  let subidos = 0, problema = '';
  try {
    if (Date.now() > est.sesion.expira) { est.sesion = await renovar(est.config, est.sesion); await guardarAjuste('sesion', await cifrarLocal(est.llave, est.sesion)); }
    for (const item of pendientes) {
      try {
        await subirSobre(est.config, est.sesion, item.fila);
      } catch (e) {
        if (!(e instanceof NubeError) || e.tipo !== 'sesion') throw e;
        est.sesion = await renovar(est.config, est.sesion);
        await guardarAjuste('sesion', await cifrarLocal(est.llave, est.sesion));
        await subirSobre(est.config, est.sesion, item.fila);
      }
      await guardar('cola', { ...item, estado: 'subido', subido: new Date().toISOString(), mensaje: '' });
      subidos += 1;
    }
  } catch (e) {
    problema = e.message || 'No se pudo subir.';
    if (e instanceof NubeError && e.tipo === 'sesion') { est.sesion = null; await borrarAjuste('sesion'); }
    if (e instanceof NubeError && e.tipo === 'otro') {
      const siguiente = pendientes[subidos];
      if (siguiente) await guardar('cola', { ...siguiente, estado: 'error', mensaje: problema });
    }
  } finally {
    est.sincronizando = false;
  }
  if (subidos) aviso(`${subidos} registro(s) subido(s)`);
  else if (problema && manual) aviso(problema);
  if (document.getElementById('resumen')) vistaInicio().then(() => detalle(problema));
}

// --- nuevo registro: paciente y formulario -------------------------------------------------------------------------------------
async function cargarIndice() {
  if (!est.indice) est.indice = await (await fetch('forms/index.json')).json();
  return est.indice;
}
async function cargarForm(id) {
  if (!est.forms[id]) est.forms[id] = await (await fetch(`forms/${encodeURIComponent(id)}.json`)).json();
  return est.forms[id];
}

async function vistaPaciente() {
  let indice;
  try { indice = await cargarIndice(); } catch { return aviso('No se pudieron cargar los formularios. Abre la app una vez con internet.'); }
  mostrar(`${cabecera('Datos del paciente', '<button class="boton texto chico" id="cancelar" type="button">Cancelar</button>')}
    <form id="f" class="tarjeta formulario-paciente" novalidate>
      <label>Cédula<input name="cedula" inputmode="numeric" maxlength="10" autocomplete="off"></label>
      <p class="aviso-campo" id="e-cedula" hidden></p>
      <label>Nombres<input name="nombres" maxlength="80" autocomplete="off" required></label>
      <label>Apellidos<input name="apellidos" maxlength="80" autocomplete="off" required></label>
      <label>Fecha de nacimiento<input name="fecha_nacimiento" type="date" max="${new Date().toISOString().slice(0, 10)}"></label>
      <fieldset><legend>Sexo</legend><div class="opciones">${[['F', 'Femenino'], ['M', 'Masculino'], ['Otro', 'Otro']].map(([v, t]) => `<label class="opcion"><input type="radio" name="sexo" value="${v}"><span>${t}</span></label>`).join('')}</div></fieldset>
      <label>Institución<input name="institucion" maxlength="120" autocomplete="off"></label>
      <label>Grado / curso<input name="curso" maxlength="60" autocomplete="off"></label>
      <label>Representante (opcional)<input name="representante" maxlength="120" autocomplete="off"></label>
      <label>Teléfono (opcional)<input name="telefono" type="tel" maxlength="20" autocomplete="off"></label>
      <label class="ancho">Observaciones<textarea name="notas" rows="2" maxlength="2000"></textarea></label>
      <fieldset class="ancho"><legend>Formulario</legend><div class="lista-formularios" id="formularios">${indice.formularios.map(f => `<label class="opcion formulario">
        <input type="radio" name="form" value="${esc(f.form_id)}"><span><b>${esc(f.titulo.replace(/^Anamnesis · /, ''))}</b><small>${esc(f.grupo)} · ${f.preguntas} preguntas</small></span></label>`).join('')}</div>
        <p class="ayuda" id="sugerido"></p></fieldset>
      <p class="error ancho" id="e" hidden></p>
      <button class="boton grande ancho" type="submit">Empezar</button>
    </form>`);
  const f = $('#f');
  $('#cancelar').addEventListener('click', vistaInicio);
  const sugerir = () => {
    const anios = edadAnios(f.fecha_nacimiento.value);
    const s = anios === null ? null : indice.formularios.find(x => x.edades && anios >= x.edades.desde && (x.edades.hasta === null || anios <= x.edades.hasta));
    $('#sugerido').textContent = s ? `Por la edad (${anios} años) corresponde «${s.titulo.replace(/^Anamnesis · /, '')}».` : '';
    if (s && !f.querySelector('input[name=form]:checked')) f.querySelector(`input[name=form][value="${CSS.escape(s.form_id)}"]`).checked = true;
  };
  f.fecha_nacimiento.addEventListener('change', sugerir);
  f.cedula.addEventListener('input', () => { const v = validarCedula(f.cedula.value); const e = $('#e-cedula'); e.hidden = v.valida || v.vacia; e.textContent = v.mensaje || ''; });
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    error('e', '');
    const d = Object.fromEntries(['cedula', 'nombres', 'apellidos', 'fecha_nacimiento', 'institucion', 'curso', 'representante', 'telefono', 'notas'].map(k => [k, f[k].value.trim()]));
    d.sexo = f.querySelector('input[name=sexo]:checked')?.value || '';
    if (!d.nombres || !d.apellidos) return error('e', 'Escribe los nombres y los apellidos.');
    const ced = validarCedula(d.cedula);
    if (!ced.valida && !confirm(ced.vacia ? 'No escribiste la cédula. En la laptop tendrás que emparejar el registro a mano. ¿Continuar?' : `${ced.mensaje} ¿Guardar así de todos modos?`)) return;
    const formId = f.querySelector('input[name=form]:checked')?.value;
    if (!formId) return error('e', 'Elige el formulario.');
    let form;
    try { form = await cargarForm(formId); } catch { return error('e', 'No se pudo cargar el formulario. Abre la app una vez con internet.'); }
    const notas = d.notas; delete d.notas;
    const ahora = new Date().toISOString();
    const borrador = { id: uuid(), creado: ahora, actualizado: ahora, form_id: form.form_id, form_version: form.form_version, kind: form.kind,
      titulo: form.titulo, paciente: d, notas, respuestas: {}, seccion: 0 };
    await guardarBorrador(borrador);
    vistaFormulario(borrador, form);
  });
}

async function guardarBorrador(b) {
  b.actualizado = new Date().toISOString();
  await guardar('borradores', { id: b.id, caja: await cifrarLocal(est.llave, b) });
}

async function abrirBorrador(id) {
  const fila = await leer('borradores', id);
  if (!fila) return vistaInicio();
  let b, form;
  try { b = await descifrarLocal(est.llave, fila.caja); } catch { return aviso('No se pudo abrir el borrador.'); }
  try { form = await cargarForm(b.form_id); } catch { return aviso('No se pudo cargar el formulario. Abre la app una vez con internet.'); }
  if (form.form_version !== b.form_version) aviso('El formulario cambió desde que empezaste; se conservan las respuestas que siguen existiendo.');
  vistaFormulario(b, form);
}

// --- llenado del formulario --------------------------------------------------------------------------------------------------
function vistaFormulario(b, form) {
  const total = form.secciones.length;
  mostrar(`${cabecera(`${b.paciente.nombres} ${b.paciente.apellidos}`.trim(), '<button class="boton texto chico" id="salir" type="button">Inicio</button>')}
    <p class="subtitulo">${esc(form.titulo)}</p>
    <div class="progreso"><progress id="prog" max="1" value="0"></progress><span id="prog-texto"></span></div>
    <div class="formulario-cuerpo">
      <nav class="indice" aria-label="Secciones"><label class="oculto" for="ir">Sección</label><select id="ir">${form.secciones.map((s, i) => `<option value="${i}">${i + 1} de ${total} · ${esc(s.titulo)}</option>`).join('')}</select>
        <ol class="indice-lista">${form.secciones.map((s, i) => `<li><button type="button" data-ir="${i}"><span>${esc(s.titulo)}</span><span class="cuenta" data-cuenta="${i}"></span></button></li>`).join('')}</ol></nav>
      <form id="f" novalidate>${seccionesHTML(form, b.respuestas)}</form>
    </div>
    <div class="pasos"><button class="boton secundario" id="ant" type="button">Anterior</button>
      <span class="guardado" id="guardado" role="status">Guardado en el dispositivo</span>
      <button class="boton secundario" id="sig" type="button">Siguiente</button></div>
    <button class="boton grande" id="finalizar" type="button">Finalizar</button>`, '#f h2');
  const formEl = $('#f');
  let actual = Math.min(b.seccion || 0, total - 1), reloj = null;
  const contar = () => {
    let respondidas = 0, preguntas = 0;
    form.secciones.forEach((s, i) => {
      const nodo = formEl.querySelector(`[data-seccion="${i}"]`);
      const n = s.preguntas.filter(q => leerPregunta(q, nodo.querySelector(`[data-pregunta="${CSS.escape(q.id)}"]`))).length;
      respondidas += n; preguntas += s.preguntas.length;
      const c = $(`[data-cuenta="${i}"]`); if (c) c.textContent = `${n}/${s.preguntas.length}`;
    });
    $('#prog').max = preguntas || 1; $('#prog').value = respondidas;
    $('#prog-texto').textContent = `${respondidas} de ${preguntas} preguntas respondidas`;
  };
  const ir = (i, enfocar = true) => {
    actual = Math.max(0, Math.min(total - 1, i));
    $$('.seccion', formEl).forEach((s, k) => { s.hidden = k !== actual; });
    $('#ir').value = String(actual);
    $$('[data-ir]').forEach(x => x.toggleAttribute('aria-current', Number(x.dataset.ir) === actual));
    $('#ant').disabled = actual === 0; $('#sig').disabled = actual === total - 1;
    if (enfocar) { formEl.querySelector(`[data-seccion="${actual}"] h2`).focus({ preventScroll: true }); window.scrollTo(0, 0); }
  };
  const guardarYa = async () => {
    clearTimeout(reloj); reloj = null;
    b.respuestas = leerRespuestas(form, formEl); b.seccion = actual;
    await guardarBorrador(b);
    $('#guardado').textContent = 'Guardado en el dispositivo';
  };
  const programar = () => { $('#guardado').textContent = 'Guardando…'; clearTimeout(reloj); reloj = setTimeout(() => { guardarYa(); contar(); }, 600); };
  formEl.addEventListener('input', programar);
  formEl.addEventListener('change', programar);
  formEl.addEventListener('click', ev => {
    const parte = ev.target.closest('[data-tipo="tabla"]');
    if (parte && ev.target.closest('[data-anadir-fila]')) {
      const q = form.secciones.flatMap(s => s.preguntas).find(x => x.id === parte.closest('[data-pregunta]').dataset.pregunta);
      const def = q.partes.find(p => p.clave === parte.dataset.parte);
      if ($$('tbody tr', parte).length >= MAX_FILAS) return aviso(`La tabla admite hasta ${MAX_FILAS} filas`);
      parte.querySelector('tbody').insertAdjacentHTML('beforeend', filaTablaHTML(def.columnas));
      parte.querySelector('tbody tr:last-child input').focus();
    }
    const quitar = ev.target.closest('[data-quitar-fila]');
    if (quitar) {
      const tr = quitar.closest('tr'), cuerpo = tr.parentElement;
      if (cuerpo.children.length > 1) tr.remove(); else tr.querySelectorAll('input').forEach(i => { i.value = ''; });
      programar();
    }
  });
  $('#ir').addEventListener('change', e => ir(Number(e.target.value)));
  $$('[data-ir]').forEach(x => x.addEventListener('click', () => ir(Number(x.dataset.ir))));
  $('#ant').addEventListener('click', () => ir(actual - 1));
  $('#sig').addEventListener('click', () => ir(actual + 1));
  $('#salir').addEventListener('click', async () => { await guardarYa(); vistaInicio(); });
  $('#finalizar').addEventListener('click', async () => { await guardarYa(); vistaResumen(b, form); });
  window.addEventListener('pagehide', () => { if (reloj) guardarYa(); }, { once: true });
  ir(actual, false); contar();
}

// --- finalizar ---------------------------------------------------------------------------------------------------------------
function vistaResumen(b, form) {
  const p = b.paciente, n = Object.keys(b.respuestas).length;
  const secciones = form.secciones.map(s => {
    const filas = s.preguntas.filter(q => b.respuestas[q.id]).map(q => `<div class="leida"><dt>${esc(q.texto)}</dt><dd>${esc(textoRespuesta(q, b.respuestas[q.id]))}</dd></div>`).join('');
    return filas ? `<section class="tarjeta"><h2>${esc(s.titulo)}</h2><dl>${filas}</dl></section>` : '';
  }).join('');
  mostrar(`${cabecera('Revisar y finalizar', '<button class="boton texto chico" id="volver" type="button">Seguir editando</button>')}
    <section class="tarjeta"><h2>Paciente</h2><dl>
      ${[['Cédula', p.cedula || 'Sin cédula'], ['Nombres', p.nombres], ['Apellidos', p.apellidos], ['Fecha de nacimiento', p.fecha_nacimiento], ['Sexo', p.sexo],
        ['Institución', p.institucion], ['Grado / curso', p.curso], ['Representante', p.representante], ['Teléfono', p.telefono], ['Observaciones', b.notas]]
        .filter(([, v]) => v).map(([k, v]) => `<div class="leida"><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>
    <p class="nota">${esc(form.titulo)} · ${n} pregunta(s) respondida(s). Lo no respondido queda pendiente en la laptop. Después de enviar, este registro ya no se edita en el teléfono.</p>
    ${secciones}
    <button class="boton grande" id="enviar" type="button">Confirmar y enviar</button>`);
  $('#volver').addEventListener('click', () => vistaFormulario(b, form));
  $('#enviar').addEventListener('click', async ev => {
    ev.target.disabled = true;
    try {
      const registro = { schema_ver: SCHEMA_VER, id: b.id, kind: b.kind, form_id: b.form_id, form_version: b.form_version, captured_at: ahoraLocal(),
        device_label: est.config.dispositivo, patient: b.paciente, answers: b.respuestas, notes: b.notas || '' };
      const fila = await cerrarSobre(await importarLlavePublica(est.config.publica), registro);
      const etiqueta = await cifrarLocal(est.llave, { paciente: `${p.nombres} ${p.apellidos}`.trim(), formulario: form.titulo.replace(/^Anamnesis · /, '') });
      await guardar('cola', { id: b.id, fila, estado: 'en_cola', creado: new Date().toISOString(), etiqueta, mensaje: '' });
      await borrar('borradores', b.id);
      aviso(navigator.onLine ? 'Registro cifrado. Subiendo…' : 'Registro cifrado y en cola: se subirá cuando haya internet');
      await vistaInicio();
      sincronizar();
    } catch (e) {
      ev.target.disabled = false;
      aviso(e.message || 'No se pudo cifrar el registro.');
    }
  });
}

iniciar().catch(e => { app.innerHTML = `<p class="error">${esc(e.message || 'No se pudo abrir la app.')}</p>`; });
