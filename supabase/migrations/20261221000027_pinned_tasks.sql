-- ════════════════════════════════════════════════════════════════════════════
-- Lex Calendário — Tarefas fixadas (sem data): ficam no painel de Tarefas até serem concluídas
-- ════════════════════════════════════════════════════════════════════════════
create table public.pinned_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 1 and 500),
  is_done boolean not null default false,
  completed_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pinned_tasks_org_idx on public.pinned_tasks (organization_id, is_done, position);
create trigger set_updated_at before update on public.pinned_tasks for each row execute function public.set_updated_at();

alter table public.pinned_tasks enable row level security;
create policy "fixadas: membros leem" on public.pinned_tasks for select using (public.is_member(organization_id));
create policy "fixadas: membros escrevem" on public.pinned_tasks for insert with check (public.is_member(organization_id));
create policy "fixadas: membros alteram" on public.pinned_tasks for update using (public.is_member(organization_id));
create policy "fixadas: membros removem" on public.pinned_tasks for delete using (public.is_member(organization_id));
