-- ============================================================
-- QOVENTO — Catálogo público de Stock: lista MAYORISTA aparte de la
-- minorista, y tope de 5 unidades visibles en AMBAS listas. El cliente o
-- mayorista nunca ve la cantidad real de stock (ej. 673 unidades): el
-- tope se aplica ACÁ, adentro de la función, para que el número real
-- jamás salga de la base. Migración ADITIVA e IDEMPOTENTE.
-- ============================================================

alter table negocios add column if not exists stock_publico_mayorista_activo boolean not null default false;
alter table negocios add column if not exists token_stock_publico_mayorista uuid not null default gen_random_uuid();
create unique index if not exists negocios_token_stock_publico_mayorista_idx on negocios(token_stock_publico_mayorista);

-- Apagado por defecto a propósito: a diferencia de mostrar_en_stock_publico
-- (que arranca prendido — "todo lo que tengo en stock, salvo lo que oculte
-- puntualmente"), la lista mayorista es una selección activa: el dueño
-- elige qué modelos ofrece a mayoristas desde
-- Configuración > Stock público > Armar listas, no "todo por defecto".
alter table dispositivos add column if not exists mostrar_en_stock_publico_mayorista boolean not null default false;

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
          d.modelo, d.capacidad_gb, d.color, d.estado,
          -- Tope de 5: aunque haya 673 unidades reales, nunca se muestra
          -- más que esto. Se calcula ACÁ (no en el frontend) para que el
          -- número real ni siquiera viaje al navegador del cliente.
          --
          -- No se agrupa por salud_bateria/precio: si no, varias unidades
          -- del mismo modelo/color/estado con batería o precio apenas
          -- distintos (típico en usados) aparecían como filas separadas,
          -- cada una con su propio tope de 5, y entre todas terminaban
          -- revelando más de 5 unidades reales del mismo producto.
          least(count(*), 5) as cantidad,
          max(d.salud_bateria) as salud_bateria,
          min(d.precio) as precio,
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
        group by d.modelo, d.capacidad_gb, d.color, d.estado
      ) t
    )
  )
  from negocios n
  where n.token_stock_publico = token and n.stock_publico_activo = true
$$;

grant execute on function stock_publico(uuid) to anon, authenticated;

-- Mismo RPC que arriba pero para la lista mayorista: otro token, otro
-- flag de activación del negocio, otro flag por dispositivo — mismo tope
-- de 5 unidades.
create or replace function stock_publico_mayorista(token uuid)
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
          d.modelo, d.capacidad_gb, d.color, d.estado,
          -- Mismo criterio que stock_publico(): no agrupar por
          -- salud_bateria/precio para que el tope de 5 sea real.
          least(count(*), 5) as cantidad,
          max(d.salud_bateria) as salud_bateria,
          min(d.precio) as precio,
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
          and d.mostrar_en_stock_publico_mayorista = true
        group by d.modelo, d.capacidad_gb, d.color, d.estado
      ) t
    )
  )
  from negocios n
  where n.token_stock_publico_mayorista = token and n.stock_publico_mayorista_activo = true
$$;

grant execute on function stock_publico_mayorista(uuid) to anon, authenticated;
