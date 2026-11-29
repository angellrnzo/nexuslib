-- client_errors: beacon de errores JS del frontend (web launch checklist)
-- Insert: cualquier usuario autenticado. Select: solo service_role (dashboard).

create table if not exists public.client_errors (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  message text not null,
  source text,
  stack text,
  user_agent text,
  path text
);

create index if not exists client_errors_created_idx on public.client_errors (created_at desc);

alter table public.client_errors enable row level security;

drop policy if exists client_errors_insert on public.client_errors;
create policy client_errors_insert on public.client_errors
  for insert to authenticated
  with check (user_id = auth.uid() or user_id is null);

-- sin policy de select: solo service_role (dashboard/SQL editor) lee.
