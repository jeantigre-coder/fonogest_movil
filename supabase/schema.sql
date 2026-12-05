-- FonoGest Móvil · buzón temporal en Supabase (Plan_FonoGest_Movil_P1 §4).
-- Ejecutar una sola vez en Supabase → SQL Editor. Solo guarda sobres cifrados: ningún dato del paciente va en texto plano.
-- La laptop descarga cada sobre, lo guarda en su base cifrada y después lo borra de aquí.

create table if not exists public.inbox (
  id            uuid primary key,                                   -- generado en el dispositivo (reintentos idempotentes)
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  captured_at   timestamptz not null,                               -- cuándo se llenó en el dispositivo
  kind          text not null check (kind in ('anamnesis', 'test')),
  schema_ver    int  not null check (schema_ver = 1),                -- versión del formato del sobre
  device_label  text check (device_label is null or length(device_label) <= 60),
  enc_key       text not null check (length(enc_key) <= 1024),      -- llave AES envuelta con RSA-OAEP (base64)
  iv            text not null check (length(iv) <= 32),             -- IV de AES-GCM (base64)
  ciphertext    text not null check (length(ciphertext) <= 3000000) -- registro cifrado (base64), solo texto
);

alter table public.inbox enable row level security;

-- Solo el dueño (el único usuario) inserta, lee y borra sus propios sobres. No hay política de actualización:
-- un sobre enviado no se modifica.
drop policy if exists "dueño inserta" on public.inbox;
drop policy if exists "dueño lee" on public.inbox;
drop policy if exists "dueño borra" on public.inbox;
create policy "dueño inserta" on public.inbox for insert to authenticated with check (user_id = auth.uid());
create policy "dueño lee"     on public.inbox for select to authenticated using (user_id = auth.uid());
create policy "dueño borra"   on public.inbox for delete to authenticated using (user_id = auth.uid());

-- Sin acceso para visitantes no autenticados (la anon key sola no basta para nada).
revoke all on public.inbox from anon;
grant select, insert, delete on public.inbox to authenticated;
