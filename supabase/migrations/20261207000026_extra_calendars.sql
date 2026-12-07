-- ════════════════════════════════════════════════════════════════════════════
-- Lex Calendário — Outras agendas do Google (pós-graduação, feriados, agendas compartilhadas)
-- Cada agenda escolhida vira uma conexão própria, só de leitura (nada é enviado a ela).
-- ════════════════════════════════════════════════════════════════════════════
alter table public.calendar_connections add column calendar_name text;
alter table public.calendar_connections add column calendar_color text;
grant select (calendar_name, calendar_color) on public.calendar_connections to authenticated;

create or replace view public.calendar_connections_public with (security_invoker = true) as
  select id, organization_id, user_id, provider, account_email, external_calendar_id,
         last_synced_at, last_error, is_active, created_at, last_push_error, last_push_error_at, scopes,
         calendar_name, calendar_color
  from public.calendar_connections;
