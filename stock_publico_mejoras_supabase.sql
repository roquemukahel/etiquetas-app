-- ============================================================
-- QOVENTO — Catálogo público de Stock, versión "épica": precio opcional,
-- foto real del equipo, batería y moneda/país para armar el link de
-- WhatsApp con el código correcto. Migración ADITIVA e IDEMPOTENTE.
-- ============================================================

-- Apagado por defecto: el dueño decide si quiere mostrar precio en el link
-- público (antes nunca se mostraba). Mismo criterio que stock_publico_activo.
alter table negocios add column if not exists stock_publico_mostrar_precio boolean not null default false;

create or replace function stock_publico(token uuid)
returns jsonb
language sql
security definer
stable
as $$
  select jsonb_build_object(
    'nombre', n.nombre,
    'logo_url', n.logo_url,
    'telefono', n.telefono,
    'pais', n.pais,
    'moneda', n.moneda,
    'mostrar_precio', n.stock_publico_mostrar_precio,
    'modelos', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'modelo', t.modelo,
        'capacidad_gb', t.capacidad_gb,
        'color', t.color,
        'estado', t.estado,
        'salud_bateria', t.salud_bateria,
        'precio', case when n.stock_publico_mostrar_precio then t.precio else null end,
        'cantidad', t.cantidad,
        'foto_url', t.foto_url
      ) order by t.modelo, t.capacidad_gb), '[]'::jsonb)
      from (
        select
          d.modelo, d.capacidad_gb, d.color, d.estado, d.salud_bateria, d.precio,
          count(*) as cantidad,
          -- min(uuid) no existe en Postgres, por eso la foto de un equipo
          -- representante del grupo sale de un LATERAL (por fila, antes de
          -- agrupar) y se agrega con min(text), que sí existe. Da el mismo
          -- resultado práctico: todos los equipos del grupo son idénticos
          -- (mismo modelo/capacidad/color/estado/batería/precio), así que
          -- cualquiera de sus fotos sirve como representativa.
          min(df.foto_url) as foto_url
        from dispositivos d
        left join lateral (
          select df2.miniatura_url as foto_url
          from dispositivo_fotos df2
          where df2.dispositivo_id = d.id
          order by df2.orden
          limit 1
        ) df on true
        where d.negocio_id = n.id
          and d.en_stock = true
          and d.mostrar_en_stock_publico = true
        group by d.modelo, d.capacidad_gb, d.color, d.estado, d.salud_bateria, d.precio
      ) t
    )
  )
  from negocios n
  where n.token_stock_publico = token and n.stock_publico_activo = true
$$;

grant execute on function stock_publico(uuid) to anon, authenticated;
