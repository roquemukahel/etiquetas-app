-- ============================================================
-- QOVENTO — Plantillas de WhatsApp: el dueño puede reescribir el texto de
-- los mensajes automáticos (seguimiento de Servicio Técnico, listo para
-- retirar, presupuesto, comprobantes, recordatorio de cobranza). Si no
-- personalizó una clave, el sistema sigue usando el texto predeterminado.
-- Migración ADITIVA e IDEMPOTENTE.
-- ============================================================
create table if not exists plantillas_whatsapp (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references negocios(id) on delete cascade default negocio_actual(),
  clave text not null,
  texto text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (negocio_id, clave)
);

alter table plantillas_whatsapp enable row level security;
drop policy if exists "plantillas_whatsapp de mi negocio" on plantillas_whatsapp;
create policy "plantillas_whatsapp de mi negocio" on plantillas_whatsapp
  for all using (negocio_id = negocio_actual()) with check (negocio_id = negocio_actual());
