'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { registrarFallo } from '../../lib/escritura';
import CatalogoPublico, { type StockPublico } from '../CatalogoPublico';

export default function StockPublico() {
  const { token } = useParams<{ token: string }>();
  const supabase = crearClienteNavegador();
  const [datos, setDatos] = useState<StockPublico | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('stock_publico', { token });
      // No hay una UI de error aparte en esta página pública (siempre cae en
      // "no encontramos este stock" si no hay datos) — pero un fallo real
      // (RPC caída, etc.) sí se reporta, para no confundirlo en silencio con
      // "el link no existe".
      if (error) registrarFallo(error, 'stock_publico (catálogo público)');
      setDatos((data as StockPublico) ?? null);
      setLoading(false);
    })();
  }, [token]);

  return <CatalogoPublico datos={datos} loading={loading} />;
}
