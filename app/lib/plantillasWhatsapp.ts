'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

// Plantillas de WhatsApp editables por negocio (ver plantillas_whatsapp_supabase.sql). Si el negocio
// no personalizó una clave, se sigue usando el texto predeterminado que ya arma cada mensaje* de
// whatsapp.ts — por eso cada call site le pasa ese texto a textoMensaje() como "por defecto".
export type ClavePlantilla =
  | 'seguimiento_servicio'
  | 'listo_servicio'
  | 'presupuesto_servicio'
  | 'esperando_repuesto'
  | 'comprobante_plan_ahorro'
  | 'recordatorio_cobranza'
  | 'cuenta_corriente';

export type DefinicionPlantilla = {
  clave: ClavePlantilla;
  titulo: string;
  descripcion: string;
  placeholders: string[];
  ejemplo: string;
};

export const PLANTILLAS: DefinicionPlantilla[] = [
  {
    clave: 'seguimiento_servicio',
    titulo: 'Orden de Servicio Técnico registrada',
    descripcion: 'Se ofrece enviar al abrir una orden nueva en Servicio Técnico.',
    placeholders: ['cliente', 'modelo', 'link', 'codigo'],
    ejemplo:
      'Hola {cliente}! Gracias por elegirnos 🙌 Ya registramos tu {modelo} para el servicio técnico. Tu código de seguimiento es {codigo}. Podés seguir el estado de tu reparación en este link: {link}',
  },
  {
    clave: 'listo_servicio',
    titulo: 'Equipo listo para retirar',
    descripcion: 'Se ofrece enviar cuando una orden de Servicio Técnico pasa a "Listo".',
    placeholders: ['cliente', 'modelo', 'link'],
    ejemplo: 'Hola {cliente}! Te contamos que tu {modelo} ya está listo ✅ Podés pasar a retirarlo cuando quieras. Más detalles acá: {link}',
  },
  {
    clave: 'presupuesto_servicio',
    titulo: 'Presupuesto listo',
    descripcion: 'Se ofrece enviar cuando se diagnostica un equipo y queda un monto por aprobar.',
    placeholders: ['cliente', 'modelo', 'monto', 'link'],
    ejemplo: 'Hola {cliente}! Ya diagnosticamos tu {modelo}. El presupuesto es de {monto}. Avisanos si lo aprobás para arrancar con la reparación. Más detalles acá: {link}',
  },
  {
    clave: 'esperando_repuesto',
    titulo: 'Esperando repuesto',
    descripcion: 'Se ofrece enviar cuando una orden de Servicio Técnico queda a la espera de un repuesto.',
    placeholders: ['cliente', 'modelo', 'link'],
    ejemplo: 'Hola {cliente}! Te contamos que tu {modelo} está esperando un repuesto para poder terminar la reparación. Te avisamos apenas llegue. Más detalles acá: {link}',
  },
  {
    clave: 'comprobante_plan_ahorro',
    titulo: 'Comprobante de pago (Plan de ahorro)',
    descripcion: 'Se ofrece enviar al confirmar un pago de Plan de ahorro.',
    placeholders: ['cliente', 'monto', 'modelo', 'link'],
    ejemplo: 'Hola {cliente}! Te confirmamos tu pago de {monto} para el plan de ahorro de {modelo}. Acá tenés tu comprobante: {link}',
  },
  {
    clave: 'recordatorio_cobranza',
    titulo: 'Recordatorio de cobranza',
    descripcion: 'Se ofrece enviar desde Cuentas por cobrar para avisar un pago pendiente.',
    placeholders: ['cliente', 'monto', 'fecha'],
    ejemplo: 'Hola {cliente}! Te recordamos que tenés un pago pendiente de {monto} con vencimiento el {fecha}. ¡Gracias!',
  },
  {
    clave: 'cuenta_corriente',
    titulo: 'Comprobante de cuenta corriente',
    descripcion: 'Se ofrece enviar al registrar un pago o un movimiento en la cuenta corriente de un cliente.',
    placeholders: ['cliente', 'monto', 'link'],
    ejemplo: 'Hola {cliente}! Te confirmamos el movimiento en tu cuenta por {monto}. Podés ver el detalle acá: {link}',
  },
];

export function aplicarPlantilla(texto: string, variables: Record<string, string>): string {
  return texto.replace(/\{(\w+)\}/g, (coincidencia, clave) => variables[clave] ?? coincidencia);
}

// El call site siempre arma igual el texto predeterminado (con mensaje* de whatsapp.ts, que ya
// trae el idioma de quien lo mira) y lo pasa como "porDefecto" — así si el negocio no personalizó
// esta clave, el comportamiento es idéntico al de antes de que existieran las plantillas.
export function textoMensaje(
  plantillas: Record<string, string>,
  clave: ClavePlantilla,
  variables: Record<string, string>,
  porDefecto: string
): string {
  const personalizado = plantillas[clave];
  return personalizado ? aplicarPlantilla(personalizado, variables) : porDefecto;
}

export async function cargarPlantillas(supabase: SupabaseClient): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('plantillas_whatsapp').select('clave, texto');
  if (error || !data) return {};
  const mapa: Record<string, string> = {};
  for (const fila of data as { clave: string; texto: string }[]) mapa[fila.clave] = fila.texto;
  return mapa;
}

// Carga una vez las plantillas personalizadas del negocio. Si la tabla todavía no existe (falta
// correr plantillas_whatsapp_supabase.sql) o no hay permiso, devuelve vacío y todo sigue con los
// textos predeterminados — ningún mensaje deja de poder enviarse por esto.
export function usePlantillasWhatsapp(supabase: SupabaseClient): Record<string, string> {
  const [plantillas, setPlantillas] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivo = true;
    cargarPlantillas(supabase).then((m) => {
      if (vivo) setPlantillas(m);
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return plantillas;
}
