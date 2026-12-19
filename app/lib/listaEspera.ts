// ============================================================
// Lista de espera de clientes (idea de un competidor, Gestu): clientes que
// todavía no compraron pero están esperando algo puntual (un modelo que no
// hay en stock, que baje el dólar, etc.) — ver clientes_lista_espera_supabase.sql.
// ============================================================
import type { SupabaseClient } from '@supabase/supabase-js';
import { getActor } from './actor';
import { registrarAuditoria } from './auditoria';

export type EsperaCliente = {
  id: string;
  nombre: string;
  telefono: string | null;
  que_espera: string;
  nota: string | null;
  resuelto: boolean;
  resuelto_en: string | null;
  registrado_por_nombre: string | null;
  created_at: string;
};

export type ParamsEspera = {
  nombre: string;
  telefono?: string;
  queEspera: string;
  nota?: string;
};

const COLUMNAS = 'id, nombre, telefono, que_espera, nota, resuelto, resuelto_en, registrado_por_nombre, created_at';

// Si el negocio todavía no corrió clientes_lista_espera_supabase.sql, la tabla
// no existe: el error se traga y se trata como "sin lista todavía" (no se usa
// obtenerTodasLasFilas() a propósito: esa dispara el aviso global de "datos
// incompletos" cuando una tabla no existe, que acá no corresponde mostrar).
export async function obtenerListaEspera(supabase: SupabaseClient): Promise<EsperaCliente[]> {
  const { data, error } = await supabase.from('clientes_espera').select(COLUMNAS).order('created_at', { ascending: false });
  if (error) return [];
  return (data as EsperaCliente[]) ?? [];
}

export function validar(params: ParamsEspera): string | null {
  if (!params.nombre.trim()) return 'Poné el nombre del cliente.';
  if (!params.queEspera.trim()) return 'Contá qué está esperando.';
  return null;
}

export async function agregarAListaEspera(supabase: SupabaseClient, params: ParamsEspera): Promise<{ id: string } | { error: string }> {
  const problema = validar(params);
  if (problema) return { error: problema };
  const actor = getActor();
  const { data, error } = await supabase
    .from('clientes_espera')
    .insert({
      nombre: params.nombre.trim(),
      telefono: params.telefono?.trim() || null,
      que_espera: params.queEspera.trim(),
      nota: params.nota?.trim() || null,
      registrado_por_nombre: actor?.nombre ?? null,
    })
    .select('id')
    .single();
  if (error) return { error: error.message };
  const id = (data as { id: string }).id;
  await registrarAuditoria(supabase, {
    accion: `agregó a ${params.nombre.trim()} a la lista de espera (esperando: ${params.queEspera.trim()})`,
    entidad: 'cliente_espera',
    entidadId: id,
  });
  return { id };
}

export async function marcarEsperaResuelta(supabase: SupabaseClient, item: EsperaCliente, resuelto: boolean): Promise<{ ok: true } | { error: string }> {
  const { error } = await supabase
    .from('clientes_espera')
    .update({ resuelto, resuelto_en: resuelto ? new Date().toISOString() : null })
    .eq('id', item.id);
  if (error) return { error: error.message };
  await registrarAuditoria(supabase, {
    accion: resuelto
      ? `marcó como resuelta la espera de ${item.nombre} (esperaba: ${item.que_espera})`
      : `reabrió la espera de ${item.nombre} (esperaba: ${item.que_espera})`,
    entidad: 'cliente_espera',
    entidadId: item.id,
  });
  return { ok: true };
}

export async function eliminarDeListaEspera(supabase: SupabaseClient, item: EsperaCliente): Promise<{ ok: true } | { error: string }> {
  const { error } = await supabase.from('clientes_espera').delete().eq('id', item.id);
  if (error) return { error: error.message };
  await registrarAuditoria(supabase, {
    accion: `eliminó de la lista de espera a ${item.nombre} (esperaba: ${item.que_espera})`,
    entidad: 'cliente_espera',
    entidadId: item.id,
  });
  return { ok: true };
}
