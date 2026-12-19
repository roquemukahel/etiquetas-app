-- ============================================================
-- QOVENTO — Lista de espera de clientes (idea de un competidor, Gestu):
-- clientes que todavía no compraron pero están esperando algo puntual (un
-- modelo que no hay en stock, que baje el dólar, etc.), para no perderlos
-- de vista y poder avisarles por WhatsApp cuando se resuelva.
-- Migración ADITIVA e IDEMPOTENTE: se puede correr más de una vez.
-- ============================================================

create table if not exists clientes_espera (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references negocios(id) on delete cascade default negocio_actual(),
  nombre text not null,
  telefono text,
  que_espera text not null,
  nota text,
  resuelto boolean not null default false,
  resuelto_en timestamptz,
  registrado_por_nombre text,
  created_at timestamptz not null default now(),
  constraint clientes_espera_nombre_no_vacio check (length(trim(nombre)) > 0),
  constraint clientes_espera_que_espera_no_vacio check (length(trim(que_espera)) > 0)
);
create index if not exists idx_clientes_espera_negocio on clientes_espera(negocio_id, resuelto, created_at desc);

alter table clientes_espera enable row level security;
drop policy if exists "lista de espera de mi negocio" on clientes_espera;
create policy "lista de espera de mi negocio" on clientes_espera
  for all using (negocio_id = negocio_actual()) with check (negocio_id = negocio_actual());
