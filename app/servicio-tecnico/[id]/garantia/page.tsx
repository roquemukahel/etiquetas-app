'use client';

// Comprobante de garantía de Servicio Técnico, imprimible en A4, para
// entregarle en papel al cliente cuando retira el equipo: qué se
// reparó, hasta cuándo cubre la garantía y qué excepciones tiene.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { crearClienteNavegador } from '../../../lib/supabase/client';
import { useT } from '../../../lib/idioma';

type Reparacion = {
  id: string;
  numero_orden: string | null;
  modelo: string | null;
  capacidad_gb: number | null;
  color: string | null;
  imei: string | null;
  trabajos_realizados: string[] | null;
  garantia_dias: number | null;
  garantia_excepcion_manual: string | null;
  fecha_entrega: string | null;
  clientes: { nombre: string; apellido: string | null } | null;
};

type Negocio = { nombre: string; telefono: string | null; direccion: string | null; logo_url: string | null };

export default function ComprobanteGarantia() {
  const { id } = useParams<{ id: string }>();
  const supabase = crearClienteNavegador();
  const t = useT();

  const [r, setR] = useState<Reparacion | null>(null);
  const [negocio, setNegocio] = useState<Negocio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error: repError } = await supabase
        .from('reparaciones')
        .select('id, numero_orden, modelo, capacidad_gb, color, imei, trabajos_realizados, garantia_dias, garantia_excepcion_manual, fecha_entrega, clientes ( nombre, apellido )')
        .eq('id', id)
        .maybeSingle();
      if (repError || !data) {
        setError(repError?.message ?? t('No encontramos esa orden de Servicio Técnico.'));
        setLoading(false);
        return;
      }
      setR(data as unknown as Reparacion);

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: perfil, error: errorPerfil } = await supabase.from('perfiles').select('negocios ( nombre, telefono, direccion, logo_url )').eq('id', user.id).single();
        if (!errorPerfil) setNegocio((perfil as any)?.negocios ?? null);
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('Cargando...')}</p>;

  if (error || !r || r.garantia_dias == null || !r.fecha_entrega) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">
          {error ?? t('Esta orden todavía no tiene garantía ni fecha de entrega cargadas.')}
        </p>
        <Link href={r ? `/servicio-tecnico/${r.id}` : '/servicio-tecnico'} className="text-sm text-accent dark:text-dark-accent underline">
          {t('Volver')}
        </Link>
      </main>
    );
  }

  const nombreCliente = r.clientes ? `${r.clientes.nombre} ${r.clientes.apellido || ''}`.trim() : '';
  const fechaEntrega = new Date(r.fecha_entrega);
  const fechaVencimiento = new Date(fechaEntrega.getTime() + r.garantia_dias * 86400000);
  const detalleEquipo = [r.modelo, r.capacidad_gb ? `${r.capacidad_gb}GB` : null, r.color].filter(Boolean).join(' · ');

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 print:p-0 print:gap-0 max-w-2xl mx-auto">
      <header className="no-print flex items-center gap-3 flex-wrap">
        <Link href={`/servicio-tecnico/${r.id}`} className="text-2xl leading-none text-ink">
          &larr;
        </Link>
        <span className="text-lg font-medium flex-1">{t('Comprobante de garantía')}</span>
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
        >
          🖨️ {t('Imprimir')}
        </button>
      </header>

      <div className="rounded-2xl border border-border dark:border-dark-border print:border-ink px-6 py-6 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {negocio?.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={negocio.logo_url} alt="" className="h-12 w-12 object-contain rounded-lg" />
            )}
            <div>
              <p className="text-lg font-display font-semibold">{negocio?.nombre || 'Qovento'}</p>
              {negocio?.direccion && <p className="text-xs text-muted dark:text-dark-text-secondary print:text-ink">{negocio.direccion}</p>}
              {negocio?.telefono && <p className="text-xs text-muted dark:text-dark-text-secondary print:text-ink">{negocio.telefono}</p>}
            </div>
          </div>
          {r.numero_orden && <span className="text-sm font-mono text-muted dark:text-dark-text-secondary print:text-ink">{r.numero_orden}</span>}
        </div>

        <div className="h-px bg-border dark:bg-dark-border print:bg-ink" />

        <h1 className="text-xl font-display font-semibold text-center">{t('Comprobante de garantía')}</h1>

        <div className="flex flex-col gap-1.5 text-sm">
          {nombreCliente && (
            <p>
              <span className="text-muted dark:text-dark-text-secondary print:text-ink">{t('Cliente:')} </span>
              {nombreCliente}
            </p>
          )}
          {detalleEquipo && (
            <p>
              <span className="text-muted dark:text-dark-text-secondary print:text-ink">{t('Equipo:')} </span>
              {detalleEquipo}
            </p>
          )}
          {r.imei && (
            <p>
              <span className="text-muted dark:text-dark-text-secondary print:text-ink">IMEI: </span>
              <span className="font-mono">{r.imei}</span>
            </p>
          )}
          {r.trabajos_realizados && r.trabajos_realizados.length > 0 && (
            <p>
              <span className="text-muted dark:text-dark-text-secondary print:text-ink">{t('Trabajo realizado:')} </span>
              {r.trabajos_realizados.join(', ')}
            </p>
          )}
          <p>
            <span className="text-muted dark:text-dark-text-secondary print:text-ink">{t('Fecha de entrega:')} </span>
            {fechaEntrega.toLocaleDateString('es-AR')}
          </p>
        </div>

        <div className="rounded-xl bg-good/10 px-4 py-3 flex flex-col gap-1 items-center text-center">
          <p className="text-sm font-medium">{t('Esta reparación tiene garantía de')} {r.garantia_dias} {t('días')}</p>
          <p className="text-2xl font-display font-semibold text-good">
            {t('Válida hasta el')} {fechaVencimiento.toLocaleDateString('es-AR')}
          </p>
        </div>

        {r.garantia_excepcion_manual && (
          <p className="text-xs text-muted dark:text-dark-text-secondary print:text-ink">
            <span className="font-medium">{t('Excepciones de esta garantía:')} </span>
            {r.garantia_excepcion_manual}
          </p>
        )}

        <p className="text-[11px] text-muted dark:text-dark-text-secondary print:text-ink text-center mt-2">
          {t('La garantía cubre exclusivamente el trabajo detallado arriba. No cubre golpes, humedad ni fallas no relacionadas con esta reparación.')}
        </p>
      </div>

      <style jsx global>{`
        @media print {
          body {
            background: white;
          }
          @page {
            size: A4;
            margin: 1.5cm;
          }
        }
      `}</style>
    </main>
  );
}
