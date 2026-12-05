// FonoGest Móvil · renderizador de formularios desde forms/<id>.json (formato 1, ver herramientas/formularios_movil.py).
// Las respuestas tienen la forma que guarda FonoGest: {estado: 'Registrado', texto, valores: {clave: valor}}.
// Solo se incluyen las preguntas respondidas; lo demás queda «Pendiente de confirmar» en la laptop.

export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MAX_FILAS = 30;

function valorDe(respuesta, parte) {
  return parte.clave === 'texto' ? (respuesta?.texto ?? '') : (respuesta?.valores?.[parte.clave] ?? '');
}

export function filaTablaHTML(columnas, fila = {}) {
  return `<tr>${columnas.map(c => `<td><input type="text" data-celda="${esc(c)}" aria-label="${esc(c)}" maxlength="300" value="${esc(fila[c] || '')}"></td>`).join('')}
    <td><button type="button" class="icono-boton" data-quitar-fila aria-label="Quitar fila">×</button></td></tr>`;
}

function parteHTML(q, parte, respuesta, n) {
  const nombre = `${q.id}__${parte.clave}`, valor = valorDe(respuesta, parte);
  const etiqueta = parte.etiqueta ? `<span class="parte-etiqueta">${esc(parte.etiqueta)}</span>` : '';
  const id = `c-${n}`;
  switch (parte.tipo) {
    case 'yesno': case 'radio': case 'checkbox': {
      const tipo = parte.tipo === 'checkbox' ? 'checkbox' : 'radio';
      const elegido = o => (Array.isArray(valor) ? valor.includes(o) : valor === o);
      return `<fieldset class="parte" data-parte="${esc(parte.clave)}" data-tipo="${parte.tipo}">${parte.etiqueta ? `<legend class="parte-etiqueta">${esc(parte.etiqueta)}</legend>` : ''}
        <div class="opciones">${parte.opciones.map(o => `<label class="opcion"><input type="${tipo}" name="${esc(nombre)}" value="${esc(o)}" ${elegido(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`;
    }
    case 'text':
      return `<label class="parte" data-parte="${esc(parte.clave)}" data-tipo="text">${etiqueta || '<span class="parte-etiqueta">Edad, fecha o período</span>'}
        <input type="text" maxlength="200" autocomplete="off" value="${esc(valor)}" placeholder="Por ejemplo: a los 2 años, marzo de 2024"></label>`;
    case 'number':
      return `<div class="parte numero" data-parte="${esc(parte.clave)}" data-tipo="number">${etiqueta}
        <input type="text" inputmode="decimal" maxlength="12" aria-label="Cantidad${parte.etiqueta ? ` · ${esc(parte.etiqueta)}` : ''}" data-numero value="${esc(valor?.numero || '')}" placeholder="Cantidad">
        <input type="text" maxlength="40" aria-label="Unidad" data-unidad value="${esc(valor?.unidad || '')}" placeholder="Unidad"></div>`;
    case 'lista':
      return `<div class="parte" data-parte="${esc(parte.clave)}" data-tipo="lista">${etiqueta}<div class="lista">${parte.opciones.map((item, i) => `<label class="item">
        <span>${esc(item)}</span><input type="text" maxlength="80" data-item="${i}" value="${esc(valor?.[item] || '')}"></label>`).join('')}</div></div>`;
    case 'tabla': {
      const filas = Array.isArray(valor) && valor.length ? valor : [{}];
      return `<div class="parte" data-parte="${esc(parte.clave)}" data-tipo="tabla">${etiqueta}<div class="tabla-desliza"><table class="tabla">
        <thead><tr>${parte.columnas.map(c => `<th scope="col">${esc(c)}</th>`).join('')}<th><span class="oculto">Quitar</span></th></tr></thead>
        <tbody>${filas.map(f => filaTablaHTML(parte.columnas, f)).join('')}</tbody></table></div>
        <button type="button" class="boton secundario chico" data-anadir-fila>+ Añadir fila</button></div>`;
    }
    default:   // textarea
      return `<label class="parte" data-parte="${esc(parte.clave)}" data-tipo="textarea" for="${id}">${etiqueta}<textarea id="${id}" rows="2" maxlength="6000">${esc(valor)}</textarea></label>`;
  }
}

export function preguntaHTML(q, respuesta, contador) {
  return `<div class="pregunta" data-pregunta="${esc(q.id)}"><p class="pregunta-texto">${esc(q.texto)}</p>
    ${q.partes.map(p => parteHTML(q, p, respuesta, contador.n++)).join('')}</div>`;
}

export function seccionesHTML(form, respuestas) {
  const contador = { n: 0 };
  return form.secciones.map((s, i) => `<section class="seccion" data-seccion="${i}" ${i ? 'hidden' : ''} aria-labelledby="s-${i}">
    <h2 id="s-${i}" tabindex="-1">${esc(s.titulo)}</h2>${s.ayuda ? `<p class="ayuda">${esc(s.ayuda)}</p>` : ''}
    ${s.preguntas.map(q => preguntaHTML(q, respuestas[q.id], contador)).join('')}</section>`).join('');
}

function leerParte(el, parte) {
  switch (parte.tipo) {
    case 'yesno': case 'radio': return el.querySelector('input:checked')?.value || '';
    case 'checkbox': return [...el.querySelectorAll('input:checked')].map(i => i.value);
    case 'number': {
      const numero = el.querySelector('[data-numero]').value.trim().replace(',', '.'), unidad = el.querySelector('[data-unidad]').value.trim();
      return numero || unidad ? { numero, unidad } : {};
    }
    case 'lista': return Object.fromEntries(parte.opciones.map((item, i) => [item, el.querySelector(`[data-item="${i}"]`).value.trim()]).filter(([, v]) => v));
    case 'tabla': return [...el.querySelectorAll('tbody tr')].map(tr => Object.fromEntries([...tr.querySelectorAll('[data-celda]')]
      .map(c => [c.dataset.celda, c.value.trim()]).filter(([, v]) => v))).filter(f => Object.keys(f).length);
    default: return (el.querySelector('textarea, input')?.value || '').trim();
  }
}

const lleno = v => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.keys(v).length > 0 : Boolean(v));

export function leerPregunta(q, nodo) {
  const r = { estado: 'Registrado' };
  let algo = false;
  for (const parte of q.partes) {
    const el = nodo.querySelector(`[data-parte="${CSS.escape(parte.clave)}"]`);
    const valor = leerParte(el, parte);
    if (!lleno(valor)) continue;
    algo = true;
    if (parte.clave === 'texto') r.texto = valor; else (r.valores ||= {})[parte.clave] = valor;
  }
  return algo ? r : null;
}

export function leerRespuestas(form, raiz) {
  const salida = {};
  for (const s of form.secciones) {
    for (const q of s.preguntas) {
      const nodo = raiz.querySelector(`[data-pregunta="${CSS.escape(q.id)}"]`);
      const r = nodo && leerPregunta(q, nodo);
      if (r) salida[q.id] = r;
    }
  }
  return salida;
}

export function textoRespuesta(q, r) {
  const partes = [];
  for (const parte of q.partes) {
    const v = valorDe(r, parte);
    if (!lleno(v)) continue;
    let t;
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') t = v.map(f => Object.entries(f).map(([c, x]) => `${c}: ${x}`).join(', ')).join(' / ');
    else if (Array.isArray(v)) t = v.join(', ');
    else if (typeof v === 'object') t = 'numero' in v || 'unidad' in v ? `${v.numero || ''} ${v.unidad || ''}`.trim() : Object.entries(v).map(([i, x]) => `${i}: ${x}`).join(' · ');
    else t = String(v);
    partes.push(parte.etiqueta ? `${parte.etiqueta}: ${t}` : t);
  }
  return partes.join(' · ');
}

export { MAX_FILAS };
