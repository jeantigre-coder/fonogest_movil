# Plan de implementación — FonoGest Móvil (Fase 1: captura en tablet/iPhone → bandeja en la laptop)

> Documento para Claude Code. Léelo completo antes de escribir código.
> Autor del pedido: Jean Carlos (único usuario de FonoGest por ahora).

---

## 0. Contexto

FonoGest IA es una app de escritorio para Windows (Python + **pywebview**, base de datos local, cifrado propio, exportador a Word) para gestionar expedientes fonoaudiológicos: pacientes, anamnesis modulares por área, tests, planificaciones e informes.

**Problema:** Jean Carlos atiende pacientes en instituciones y allí solo lleva una tablet (para las pruebas iniciales, un **iPhone**). Quiere llenar anamnesis y tests en el dispositivo móvil y que, al abrir FonoGest en la laptop, esos registros aparezcan listos para revisar e importar al expediente.

**Restricciones:**
- Uso personal, un solo usuario. Sin servidor propio: solo servicios gratuitos en la nube.
- Debe funcionar **sin internet** en la institución y sincronizar después.
- Tiene que funcionar en **iOS (Safari)** y en Android. Pruebas iniciales en iPhone.
- Son datos de salud: **todo lo que se sube a la nube va cifrado**, y la nube nunca ve texto legible.
- Solo texto: nada de imágenes, audio ni archivos pesados.
- El diseño tiene que dejar la puerta abierta para el futuro (más usuarios, roles, padres llenando formularios), pero **nada de eso se implementa ahora**.

---

## 1. Reglas para Claude Code

1. **Primero inspecciona el repositorio** y hazme un resumen antes de programar: estructura, cómo se guardan los pacientes y expedientes, cómo están definidas las anamnesis y los tests (¿JSON, Python, BD?), qué librería de cifrado se usa y cómo está montada la interfaz pywebview.
2. **No modifiques** el núcleo clínico (cálculo de puntajes e interpretación), el cifrado actual de la BD ni el exportador Word. Lo nuevo se monta encima, como módulos aparte.
3. Si algo de este plan choca con lo que ya existe en el código, **detente y pregúntame** antes de decidir.
4. Nunca subas al repositorio claves privadas, contraseñas ni la `service_role` key de Supabase. Usa `.gitignore` y un archivo de configuración local.
5. Trabaja por fases (sección 7) y al cerrar cada una dime cómo probarla.
6. Todo el texto visible para el usuario va en español.

---

## 2. Arquitectura general

```
[iPhone / tablet]                      [Nube]                       [Laptop Windows]
FonoGest Móvil (PWA)  ──cifrado──►  Supabase (buzón)  ──descarga──►  FonoGest (pywebview)
- funciona offline                  - tabla "inbox"                  - módulo sync al iniciar
- guarda en IndexedDB               - auth (1 usuario)               - descifra con llave privada
- cifra con llave pública           - RLS por usuario                - "Pendientes de la tablet"
- sube cuando hay internet          - solo ve texto cifrado          - importa al expediente
                                                                     - borra del buzón
```

- **FonoGest Móvil**: PWA estática (HTML + CSS + JS), alojada gratis en **GitHub Pages** (o Netlify) y servida por HTTPS (obligatorio para Service Worker y WebCrypto).
- **Supabase** (plan gratuito): funciona solo como **buzón temporal**. No es la base de datos principal. Los registros se borran cuando la laptop los importa.
- **FonoGest en la laptop** sigue siendo la **única fuente de verdad** del expediente.

---

## 3. Componente A — FonoGest Móvil (PWA)

### 3.1 Tecnología
- **JavaScript sin framework** (o Vite + vanilla si hace falta empaquetar). Prioridad: liviano, fácil de mantener y sin un build complejo.
- `manifest.webmanifest` con nombre, íconos y `display: standalone`, para instalarla desde Safari con *Compartir → Agregar a pantalla de inicio*.
- **Service Worker** que cachea todo el app shell y las definiciones de formularios, para que abra y funcione en modo avión.
- **IndexedDB** para borradores y la cola de envíos.
- Cliente `supabase-js` para la autenticación y para insertar en `inbox`.
- **WebCrypto** para el cifrado (ver sección 5).
- El estilo visual sigue a FonoGest de escritorio (paleta azul / turquesa / morado, tarjetas), adaptado a pantalla táctil: botones grandes, una columna en el iPhone y dos columnas en la tablet.

### 3.2 Pantallas
1. **Desbloqueo**: login de Supabase la primera vez (email y contraseña). Después, un **PIN local** para abrir la app y desbloquear los borradores (ver 5.3).
2. **Inicio**:
   - Botón "Nuevo registro".
   - Lista de **borradores** y de registros **pendientes de subir**.
   - Indicador de conexión y de sincronización: "3 registros sin subir · Sin conexión".
   - Botón "Sincronizar ahora".
3. **Datos del paciente** (formulario corto): cédula, nombres, apellidos, fecha de nacimiento, sexo, institución, grado/curso, representante y teléfono (estos dos opcionales), más un campo de observaciones. Valida la cédula ecuatoriana (10 dígitos + dígito verificador), pero deja guardar con una advertencia si no hay cédula.
4. **Elegir formulario**: lista de anamnesis y tests disponibles, agrupados por área.
5. **Llenado del formulario**: generado dinámicamente desde la definición JSON (sección 6). Autoguardado del borrador en cada cambio. Progreso por secciones. Botón "Finalizar".
6. **Finalizar**: resumen de solo lectura → al confirmar, el registro se **cifra**, se encola y se intenta subir.

### 3.3 Sincronización (lado móvil)
- Al finalizar, al abrir la app, al volver el evento `online` y con el botón manual: intenta subir la cola.
- **iOS no soporta Background Sync**: no dependas de él. Sí puedes usarlo en Android como mejora opcional.
- Cada registro lleva un `id` UUID generado en el dispositivo. Si se reintenta, el insert es idempotente (`upsert` por id o ignorar el duplicado).
- Cuando Supabase confirma la subida, el registro se marca como "subido" y se borra del dispositivo pasadas 24 h. Cada registro muestra su estado: borrador / en cola / subido.
- Si hay registros sin subir con más de 3 días, la app muestra un aviso visible (iOS puede limpiar el almacenamiento de las páginas web).

### 3.4 Lo que el móvil NO hace en la fase 1
- No calcula puntajes ni interpretaciones: solo captura las respuestas en bruto.
- No descarga la lista de pacientes de la laptop: cada registro lleva los datos del paciente tal como se escribieron, y el emparejamiento lo hace la laptop.
- No edita registros ya enviados.

---

## 4. Componente B — Supabase (buzón)

### 4.1 Configuración
- Proyecto gratuito. Auth con email y contraseña, con **un solo usuario** (Jean Carlos). Desactivar el registro público de usuarios.
- En la PWA solo va la **anon key**. La seguridad se garantiza con RLS.

### 4.2 Tabla `inbox`
```sql
create table public.inbox (
  id            uuid primary key,              -- generado en el dispositivo
  user_id       uuid not null default auth.uid() references auth.users(id),
  created_at    timestamptz not null default now(),
  captured_at   timestamptz not null,          -- cuándo se llenó en el dispositivo
  kind          text not null check (kind in ('anamnesis','test')),
  schema_ver    int  not null,                 -- versión del formato del sobre cifrado
  device_label  text,                          -- ej. "iPhone Jean"
  enc_key       text not null,                 -- llave AES envuelta con RSA-OAEP (base64)
  iv            text not null,                 -- IV de AES-GCM (base64)
  ciphertext    text not null                  -- payload cifrado (base64)
);

alter table public.inbox enable row level security;

create policy "dueño inserta" on public.inbox
  for insert with check (user_id = auth.uid());
create policy "dueño lee"     on public.inbox
  for select using (user_id = auth.uid());
create policy "dueño borra"   on public.inbox
  for delete using (user_id = auth.uid());
```
- **En texto plano no va ningún dato del paciente** (ni nombre, ni cédula, ni institución). `kind` es el único metadato visible.
- Deja el SQL en `supabase/schema.sql` dentro del repo.

### 4.3 Nota operativa
El plan gratuito de Supabase **pausa el proyecto tras un periodo de inactividad**. FonoGest en la laptop debe detectar ese error y mostrar un mensaje claro ("El buzón en la nube está pausado; reactívalo en supabase.com"), sin romperse.

---

## 5. Cifrado (extremo a extremo)

### 5.1 Esquema
- **Cifrado híbrido:** AES-256-GCM para el contenido + **RSA-OAEP (SHA-256, 3072 bits)** para envolver la llave AES.
  - Se elige porque está soportado por **WebCrypto** (Safari, Chrome) y por la librería `cryptography` de Python, sin dependencias raras.
- **La laptop genera el par de llaves** la primera vez que se configura la sincronización:
  - La **llave privada** se guarda en la laptop, protegida con el mecanismo de cifrado que FonoGest ya usa (reutilízalo; no inventes otro).
  - La **llave pública** se exporta (SPKI, base64) y se incluye en la configuración de la PWA (`config.js` o JSON), o se muestra como código QR o texto para pegarla en la PWA en su primera configuración. Elige lo más simple y dime cuál.
- El móvil **no puede descifrar** lo que envía. Es intencional.

### 5.2 Sobre (payload) antes de cifrar
```json
{
  "schema_ver": 1,
  "id": "uuid",
  "kind": "anamnesis",
  "form_id": "anamnesis_voz",
  "form_version": 3,
  "captured_at": "2026-12-05T10:42:00-05:00",
  "device_label": "iPhone Jean",
  "patient": {
    "cedula": "0102030405",
    "nombres": "…",
    "apellidos": "…",
    "fecha_nacimiento": "2018-04-12",
    "sexo": "M",
    "institucion": "…",
    "curso": "…",
    "representante": "…",
    "telefono": "…"
  },
  "answers": { "<question_id>": "<valor>" },
  "notes": "observaciones libres"
}
```

### 5.3 Borradores en el dispositivo
- Mientras se llena el formulario, el borrador vive en IndexedDB **cifrado con una llave derivada del PIN local** (PBKDF2-SHA256, mínimo 310 000 iteraciones → AES-GCM). La llave solo existe en memoria mientras la app está desbloqueada.
- Al finalizar, el registro se vuelve a cifrar con la llave pública (5.1) y se borra el borrador.
- Bloqueo automático tras 5 minutos sin uso.

---

## 6. Definiciones de formularios (una sola fuente)

- Las anamnesis y los tests ya definidos en FonoGest son la **fuente de verdad**.
- Crear un **exportador** en la laptop (script o botón "Publicar formularios para el móvil") que genere `forms/index.json` y `forms/<form_id>.json` en la carpeta de la PWA, con un `form_version`.
- Si las definiciones actuales no son JSON, Claude Code propone un formato intermedio y me lo muestra antes de implementarlo.
- Tipos de campo mínimos para el renderizador: `text`, `textarea`, `number`, `date`, `select`, `radio`, `checkbox` (múltiple), `yesno`, `scale` (por ejemplo, 0–3) y `section` (agrupador/título), con `required`, `help` y condiciones simples de visibilidad (`show_if`).
- Para los tests: cada ítem se captura en bruto (`correcto/incorrecto/no responde`, respuesta textual, observación). **El puntaje lo calcula la laptop** con el núcleo clínico que ya existe.
- **Formulario piloto:** la anamnesis de **voz**. Si en el repo ya hay una definición, úsala; si no, créala con los campos habituales de una anamnesis de voz y yo la reviso.

---

## 7. Componente C — FonoGest escritorio (módulo de sincronización)

### 7.1 Módulo `sync_movil` (Python)
- Se ejecuta **al iniciar la app**, en segundo plano (hilo), con timeout corto. Si no hay internet o Supabase falla, **no bloquea ni muestra errores molestos**: deja un indicador discreto.
- Pasos:
  1. Se autentica en Supabase con las credenciales guardadas localmente (cifradas con el mecanismo existente).
  2. Descarga los registros de `inbox`.
  3. Los guarda **primero en la BD local** (tabla nueva, por ejemplo `bandeja_movil`, con el ciphertext o ya descifrado y protegido por el cifrado de la BD), con su `id` como clave para evitar duplicados.
  4. **Solo después** de confirmar el guardado local, borra esos ids de Supabase.
- También hay un botón manual "Sincronizar ahora".
- Librerías: `supabase` (supabase-py) o `httpx` directo contra la API REST, y `cryptography` para RSA-OAEP y AES-GCM.

### 7.2 Pantalla "Pendientes del móvil"
- Un contador o badge en el menú lateral: "Móvil (3)".
- Lista: fecha de captura, formulario, nombre del paciente y estado del emparejamiento.
- Emparejamiento por **cédula**:
  - Si coincide con un paciente existente → propone "Agregar al expediente de X". Si nombre o fecha de nacimiento difieren, muestra las diferencias.
  - Si no existe → propone "Crear paciente nuevo" con los datos precargados (editables).
  - Si no hay cédula → permite buscar el paciente a mano o crearlo.
- Vista de detalle con todas las respuestas, en solo lectura y con opción de corregir antes de importar.
- Acciones: **Importar** (crea la anamnesis o el test en el expediente usando las funciones existentes; si es un test, dispara el cálculo de puntaje del núcleo clínico) y **Descartar** (pide confirmación).
- Lo importado queda trazado: origen "móvil", `device_label`, `captured_at` e `id` del registro.

### 7.3 Configuración (una sola vez)
Pantalla "Configurar sincronización móvil" en Ajustes:
- URL del proyecto Supabase, anon key, email y contraseña.
- Botón "Generar llaves de cifrado" → crea el par de llaves y muestra la llave pública para la PWA.
- Botón "Publicar formularios para el móvil" (sección 6).
- Botón "Probar conexión".

---

## 8. Fases y criterios de aceptación

### Fase 0 — Reconocimiento
- Resumen del repo (sección 1.1) y propuesta de dónde encaja cada módulo.
- ✅ Jean Carlos aprueba antes de seguir.

### Fase 1 — Buzón y cifrado
- `supabase/schema.sql`, generación de llaves en la laptop y una prueba de ida y vuelta: un script de prueba cifra como lo haría el móvil (o una página de prueba con WebCrypto) → la laptop descifra correctamente.
- ✅ Un registro cifrado desde el navegador se descifra en Python sin errores.

### Fase 2 — PWA mínima
- Login + PIN, datos del paciente, anamnesis de voz renderizada desde JSON, borrador cifrado, finalizar, cola y subida.
- Instalable en iPhone desde Safari.
- ✅ En **modo avión**: se crea el paciente, se llena la anamnesis completa, se cierra la app, se vuelve a abrir y el borrador sigue ahí. Al finalizar sin conexión queda "en cola"; al activar el wifi y abrir la app, se sube.
- ✅ En Supabase solo se ve texto cifrado.

### Fase 3 — Bandeja en la laptop
- Módulo `sync_movil`, tabla local, pantalla "Pendientes del móvil" e importación al expediente.
- ✅ Al abrir FonoGest aparece el registro. Se importa a un paciente nuevo y a uno existente (por cédula). Desaparece de Supabase. Si se sincroniza dos veces, no se duplica.
- ✅ Sin internet, FonoGest abre normal.

### Fase 4 — Pulido
- Exportador de formularios desde la app, avisos de registros viejos sin subir, aviso de Supabase pausado y estilos alineados con FonoGest.
- Agregar un **test** piloto (el que yo indique) para validar el flujo de los tests con puntaje en la laptop.

---

## 9. Fuera de alcance (por ahora)
- Varios usuarios, roles y permisos.
- Padres o representantes llenando formularios.
- Ver o editar en el móvil los expedientes existentes.
- Imágenes, audio y adjuntos.
- Publicar en App Store o Play Store.

Todo esto debe quedar **posible** con esta arquitectura (Supabase ya soporta usuarios y RLS), pero no se implementa.

---

## 10. Lo que Jean Carlos tiene que hacer (Claude Code lo guía paso a paso)
1. Crear una cuenta gratuita en **supabase.com** y un proyecto nuevo, ejecutar `schema.sql`, crear el usuario y desactivar el registro público.
2. Crear una cuenta en **github.com** y un repositorio para la PWA, y activar GitHub Pages.
3. En FonoGest: Ajustes → Configurar sincronización móvil.
4. En el iPhone: abrir el enlace en **Safari** → Compartir → Agregar a pantalla de inicio → iniciar sesión → crear PIN.
5. Prueba en modo avión (criterios de la Fase 2).
