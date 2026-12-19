'use client';

// Carnet de cuotas imprimible en A4: un cupón por cuota del plan de
// financiación, para entregarle en papel al cliente (nombre, cuota,
// monto y vencimiento de cada una). Pensado para negocios que venden en
// cuotas de manera informal y quieren dejarle algo físico al cliente,
// no solo un link.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { crearClienteNavegador } from '../../../lib/supabase/client';
import { useT } from '../../../lib/idioma';
import { simboloMoneda } from '../../../lib/monedas';
import { formatearMonto } from '../../../lib/numeros';
import type { PlanFinanciacion, CuotaFinanciacion } from '../../../lib/financiacion/servicio';

type Cliente = { nombre: string; apellido: string | null };
type Negocio = { nombre: string; telefono: string | null };

export default function CarnetFinanciacion() {
  const { id } = useParams<{ id: string }>();
  const supabase = crearClienteNavegador();
  const t = useT();

  const [plan, setPlan] = useState<PlanFinanciacion | null>(null);
  const [cuotas, setCuotas] = useState<CuotaFinanciacion[]>([]);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [negocio, setNegocio] = useState<Negocio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: planData, error: planError } = await supabase
        .from('financiacion_planes')
        .select('id, cliente_id, orden_id, moneda, importe_original, entrega_inicial, importe_financiado, cantidad_cuotas, primera_cuota_fecha, estado, observaciones, creado_por, plan_anterior_id, created_at')
        .eq('id', id)
        .maybeSingle();
      if (planError || !planData) {
        setError(planError?.message ?? t('No encontramos ese plan de financiación.'));
        setLoading(false);
        return;
      }
      const p = planData as PlanFinanciacion;
      setPlan(p);

      const [{ data: cuotasData }, { data: cli }] = await Promise.all([
        supabase
          .from('financiacion_cuotas')
          .select('id, plan_id, numero, fecha_vencimiento, importe_original, importe_pagado, estado, fecha_pago_completo')
          .eq('plan_id', p.id)
          .order('numero', { ascending: true }),
        supabase.from('clientes').select('nombre, apellido').eq('id', p.cliente_id).maybeSingle(),
      ]);
      setCuotas((cuotasData as CuotaFinanciacion[]) ?? []);
      setCliente((cli as Cliente) ?? null);

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        // El nombre/teléfono del negocio es solo decorativo en el carnet: si falla, se imprime igual sin esos datos.
        const { data: perfil, error: errorPerfil } = await supabase.from('perfiles').select('negocios ( nombre, telefono )').eq('id', user.id).single();
        if (!errorPerfil) setNegocio((perfil as any)?.negocios ?? null);
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('Cargando...')}</p>;

  if (error || !plan) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{error}</p>
        <Link href="/clientes" className="text-sm text-accent dark:text-dark-accent underline">
          {t('Volver')}
        </Link>
      </main>
    );
  }

  const moneda = simboloMoneda(plan.moneda);
  const nombreCliente = cliente ? `${cliente.nombre} ${cliente.apellido || ''}`.trim() : '';
  const cuotasAImprimir = cuotas.filter((c) => c.estado !== 'anulada');

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 print:p-0 print:gap-0">
      <header className="no-print flex items-center gap-3 flex-wrap">
        <Link href={`/clientes/${plan.cliente_id}`} className="text-2xl leading-none text-ink">
          &larr;
        </Link>
        <span className="text-lg font-medium flex-1">{t('Carnet de cuotas')}</span>
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
        >
          🖨️ {t('Imprimir')}
        </button>
      </header>

      <p className="no-print text-xs text-muted dark:text-dark-text-secondary">
        {t('Una hoja A4 con un cupón por cuota, para cortar y entregarle al cliente en papel.')}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 print:grid-cols-2 print:gap-[0.4cm]">
        {cuotasAImprimir.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-dashed border-border dark:border-dark-border print:border-ink px-4 py-3 flex flex-col gap-1.5 print:rounded-none print:break-inside-avoid"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-display font-semibold">{negocio?.nombre || 'Qovento'}</span>
              <span className="text-xs text-muted dark:text-dark-text-secondary print:text-ink">
                {t('Cuota')} {c.numero}/{plan.cantidad_cuotas}
              </span>
            </div>
            <div className="h-px bg-border dark:bg-dark-border print:bg-ink" />
            {nombreCliente && <p className="text-sm">{t('Cliente:')} {nombreCliente}</p>}
            <p className="text-2xl font-display font-semibold">
              {moneda}
              {formatearMonto(c.importe_original)}
            </p>
            <p className="text-sm">
              {t('Vence el')} {new Date(c.fecha_vencimiento + 'T00:00:00').toLocaleDateString('es-AR')}
            </p>
            {c.estado === 'pagada' ? (
              <p className="text-sm font-medium text-good">✓ {t('Pagada')}</p>
            ) : (
              negocio?.telefono && <p className="text-xs text-muted dark:text-dark-text-secondary print:text-ink">{t('Consultas:')} {negocio.telefono}</p>
            )}
          </div>
        ))}
      </div>

      <style jsx global>{`
        @media print {
          body {
            background: white;
          }
          @page {
            size: A4;
            margin: 1cm;
          }
        }
      `}</style>
    </main>
  );
}
