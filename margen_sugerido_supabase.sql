-- ============================================================
-- Margen sugerido al cargar stock (2026-12-19)
--
-- Correr en Supabase > SQL Editor > Run. Seguro de correr las veces que quieras.
--
-- Idea sacada de un competidor (Gestu): al cargar un equipo nuevo en Stock
-- con su costo, si el negocio configuró un margen (%) en Configuración →
-- Financiación en cuotas, se ofrece un precio de venta sugerido para no
-- tener que calcularlo a mano. Opcional: si queda sin configurar (null),
-- no se sugiere nada y todo sigue exactamente igual que antes.
-- ============================================================

alter table negocios add column if not exists margen_sugerido_pct numeric;
