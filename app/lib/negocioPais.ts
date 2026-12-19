'use client';

import { useEffect, useState } from 'react';
import { crearClienteNavegador } from './supabase/client';

// País del negocio actual, para mostrar medios de pago u otras opciones que
// solo tienen sentido en un país puntual (ej. Pago Móvil/Zelle en Venezuela).
// Cacheado a nivel de módulo: todas las pantallas que lo usan en la misma
// carga de página comparten una sola consulta (mismo criterio que el caché
// de auth.getUser() de Rendimiento fase 3).
let cachePais: Promise<string | null> | null = null;
let listenerDeAuthRegistrado = false;

async function cargarPais(): Promise<string | null> {
  const supabase = crearClienteNavegador();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.from('perfiles').select('negocios ( pais )').eq('id', user.id).single();
  if (error) return null;
  return (data as any)?.negocios?.pais ?? null;
}

export function usePaisNegocio(): string | null {
  const [pais, setPais] = useState<string | null>(null);
  useEffect(() => {
    const supabase = crearClienteNavegador();
    // Invalida el caché ante cualquier evento de auth (login/logout) — sin
    // esto, cerrar sesión y entrar con otra cuenta en la misma pestaña
    // seguiría mostrando el país del negocio anterior.
    if (!listenerDeAuthRegistrado) {
      listenerDeAuthRegistrado = true;
      supabase.auth.onAuthStateChange(() => {
        cachePais = null;
      });
    }
    if (!cachePais) cachePais = cargarPais();
    let vivo = true;
    cachePais.then((p) => {
      if (vivo) setPais(p);
    });
    return () => {
      vivo = false;
    };
  }, []);
  return pais;
}
