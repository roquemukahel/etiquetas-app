-- ============================================================
-- QOVENTO — Checklist de mantenimiento editable: el dueño puede
-- reescribir la lista de consejos del cartel de Marketing. Si no
-- personalizó nada, el sistema sigue usando la lista predeterminada.
-- Migración ADITIVA e IDEMPOTENTE.
-- ============================================================
create table if not exists negocio_checklist_mantenimiento (
  negocio_id uuid primary key references negocios(id) on delete cascade default negocio_actual(),
  consejos jsonb not null,
  updated_at timestamptz not null default now()
);

alter table negocio_checklist_mantenimiento enable row level security;
drop policy if exists "checklist_mantenimiento de mi negocio" on negocio_checklist_mantenimiento;
create policy "checklist_mantenimiento de mi negocio" on negocio_checklist_mantenimiento
  for all using (negocio_id = negocio_actual()) with check (negocio_id = negocio_actual());
