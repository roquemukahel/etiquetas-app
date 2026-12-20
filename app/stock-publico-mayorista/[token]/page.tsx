'use client';

// Mismo catálogo público que app/stock-publico/[token]/page.tsx (mismo
// render, ver CatalogoPublico.tsx) pero para la lista MAYORISTA: otro
// token, otro RPC (stock_publico_mayorista) — ver
// stock_publico_mayorista_supabase.sql.
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { registrarFallo } from '../../lib/escritura';
import CatalogoPublico, { type StockPublico } from '../../stock-publico/CatalogoPublico';

export default function StockPublicoMayorista() {
  const { token } = useParams<{ token: string }>();
  const supabase = crearClienteNavegador();
  const [datos, setDatos] = useState<StockPublico | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('stock_publico_mayorista', { token });
      if (error) registrarFallo(error, 'stock_publico_mayorista (catálogo público)');
      setDatos((data as StockPublico) ?? null);
      setLoading(false);
    })();
  }, [token]);

  return <CatalogoPublico datos={datos} loading={loading} mayorista />;
}
