-- 26_pricedrop_kind.sql
-- notify-users registra kind='pricedrop' para la alerta de mínimo
-- histórico (precio wishlist <= min ITAD). El CHECK original de
-- notification_log (18) no lo incluía -> el upsert de logs fallaba y
-- se perdía el dedup de TODOS los kinds del usuario.

alter table public.notification_log
  drop constraint if exists notification_log_kind_check;

alter table public.notification_log
  add constraint notification_log_kind_check
  check (kind in ('release', 'reminder', 'partner', 'pricedrop'));
