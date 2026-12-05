# FonoGest Móvil

App para el iPhone o la tablet: llenas la anamnesis en la institución (aunque no haya internet), queda cifrada y, cuando hay
conexión, se sube a un buzón en la nube. La laptop la descarga y la abre. Plan completo: `Plan_FonoGest_Movil_P1.md`.

Estado: fases 1 (cifrado) y 2 (app móvil) listas. La bandeja en la laptop (importar al expediente) es la fase 3.

## Qué hay en esta carpeta

| Archivo | Para qué |
|---|---|
| `index.html`, `app.css`, `app.js`, `js/` | La app |
| `sw.js`, `manifest.webmanifest`, `iconos/` | Que funcione sin conexión y se pueda instalar en la pantalla de inicio |
| `forms/` | Las 4 anamnesis por edad. Las genera FonoGest: `py -3 herramientas/formularios_movil.py` (desde `FonoGest_Prototipo`) |
| `supabase/schema.sql` | La tabla del buzón (se ejecuta una vez en Supabase) |
| `prueba/` | Herramientas de prueba: cifrado suelto y buzón simulado |

---

## A. Probar en la computadora, sin cuenta de Supabase (10 minutos)

Sirve para ver la app funcionando antes de crear cuentas. Todo con datos ficticios.

1. **Crear las llaves de la laptop.** Abre una terminal (PowerShell) en la carpeta `FonoGest_Prototipo` y escribe:
   ```
   py -3 herramientas/movil_llaves.py generar
   ```
   Aparece un texto largo que empieza por `MIIB…`: es la **llave pública**. Cópialo.
   (Si ya las creaste antes, `py -3 herramientas/movil_llaves.py publica` la vuelve a mostrar.)
2. **Encender el buzón simulado.** Abre otra terminal en la carpeta `fonogest_movil` y escribe:
   ```
   py -3 prueba/buzon_simulado.py . buzon_prueba.json 8767
   ```
   Deja esa ventana abierta.
3. **Abrir la app.** En Chrome o Edge entra a `http://127.0.0.1:8767/prueba/simulado.html`, pega la llave pública y pulsa
   «Usar el buzón simulado».
4. **Iniciar sesión:** cualquier correo y la contraseña `clave-prueba`. Crea un PIN (por ejemplo, 1234).
5. **Nuevo registro:** llena los datos del paciente ficticio, elige la anamnesis (se sugiere por la edad) y responde algunas preguntas.
6. **Probar sin internet:** en el navegador pulsa F12 → pestaña «Red» → cambia «Sin limitación» por «Sin conexión». Recarga la
   página: la app abre igual, pide el PIN y el borrador sigue ahí. Pulsa «Continuar» → «Finalizar» → «Confirmar y enviar»: queda
   «En cola».
7. **Volver a conectar:** cambia «Sin conexión» por «Sin limitación». El registro pasa a «Subido».
8. **Comprobar que la laptop lo abre:** en la terminal de `FonoGest_Prototipo`:
   ```
   py -3 herramientas/movil_llaves.py abrir ..\fonogest_movil\buzon_prueba.json
   ```
   (Si hay varios registros, la herramienta abre el último.) En `buzon_prueba.json` solo verás texto cifrado.

Para cerrar el buzón simulado, pulsa Ctrl+C en su ventana.

---

## B. Ponerlo en marcha de verdad (una sola vez)

### 1. Supabase (el buzón)
1. Crea una cuenta gratuita en https://supabase.com y un proyecto nuevo (región: la más cercana, por ejemplo São Paulo).
   Guarda la contraseña de la base que te pide (no se usa en la app, pero no la pierdas).
2. Menú **SQL Editor** → «New query» → pega todo el contenido de `supabase/schema.sql` → **Run**.
3. Menú **Authentication → Users** → «Add user» → «Create new user»: tu correo y una contraseña. Marca «Auto Confirm User».
4. Menú **Authentication → Sign In / Providers** (o «Settings»): desactiva **«Allow new users to sign up»**. Así nadie más puede crear cuenta.
5. Menú **Project Settings → API**: copia la **Project URL** (`https://xxxx.supabase.co`) y la clave **anon public**.
   Nunca uses ni copies la clave `service_role`.

### 2. GitHub Pages (dónde vive la app)
1. Crea una cuenta en https://github.com y un repositorio nuevo, por ejemplo `fonogest-movil` (puede ser público: no lleva datos ni claves).
2. Sube el contenido de esta carpeta **excepto** `buzon_prueba.json` y cualquier archivo de prueba con datos (el `.gitignore` ya los excluye).
3. En el repositorio: **Settings → Pages** → «Deploy from a branch» → rama `main`, carpeta `/ (root)` → Save.
   En un par de minutos queda en `https://<tu-usuario>.github.io/fonogest-movil/`.

### 3. En el iPhone
1. Abre ese enlace en **Safari** (no en otro navegador).
2. Botón Compartir → **Agregar a pantalla de inicio**. Abre FonoGest desde el ícono.
3. Configurar: pega la Project URL, la clave anon, la llave pública de la laptop (paso A.1) y pon un nombre al dispositivo.
   Para pasar textos largos al iPhone puedes enviártelos por correo o por una nota compartida y borrarlos después: la llave pública
   y la anon key no son secretas; tu contraseña sí.
4. Inicia sesión con el usuario del paso B.1.3 y crea tu PIN.
5. Haz la prueba en modo avión (Fase 2 del plan): crea un registro, cierra la app, vuelve a abrirla, finaliza sin conexión
   (queda «En cola») y activa el wifi: al abrir la app se sube.
6. En Supabase (**Table Editor → inbox**) solo verás columnas con texto cifrado.

## Seguridad, en breve
- Lo que se sube va cifrado con la llave pública de la laptop (RSA-OAEP 3072 + AES-256-GCM). El teléfono no puede abrirlo y Supabase tampoco.
- Los borradores se guardan en el teléfono cifrados con una llave que sale del PIN. Sin PIN no se leen. Si olvidas el PIN, se borran
  los borradores sin terminar; lo ya finalizado se conserva.
- La app se bloquea sola tras 5 minutos sin uso.
- iPhone puede borrar los datos de las páginas web si pasan días sin abrirlas: la app avisa si hay registros sin subir de más de 3 días.
