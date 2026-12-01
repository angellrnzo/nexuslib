-- 20_push_subscriptions.sql — suscripciones Web Push por usuario
--
-- El frontend se suscribe via pushManager.subscribe() y registra la
-- suscripcion en public.push_subscriptions a traves de la Edge Function
-- `push-subscribe`. La funcion `notify-users` (cron) envia el resumen
-- diario por Web Push a estas suscripciones (VAPID).
--
-- RLS: cada usuario solo ve/gestiona sus propias filas. El service role
-- (Edge Functions) las lee para enviar.

create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists push_subscriptions_profile_idx
  on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subs_own_select" on public.push_subscriptions;
create policy "push_subs_own_select" on public.push_subscriptions
  for select to authenticated
  using (profile_id = auth.uid());

drop policy if exists "push_subs_own_insert" on public.push_subscriptions;
create policy "push_subs_own_insert" on public.push_subscriptions
  for insert to authenticated
  with check (profile_id = auth.uid());

drop policy if exists "push_subs_own_delete" on public.push_subscriptions;
create policy "push_subs_own_delete" on public.push_subscriptions
  for delete to authenticated
  using (profile_id = auth.uid());

drop policy if exists "push_subs_own_update" on public.push_subscriptions;
create policy "push_subs_own_update" on public.push_subscriptions
  for update to authenticated
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());
