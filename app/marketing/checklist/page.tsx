'use client';

// Checklist de mantenimiento de celular, con la marca del negocio, para
// entregarle en papel al cliente (por ejemplo al retirar un equipo del
// Servicio Técnico). Contenido fijo, no depende de ningún dato cargado.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { useT } from '../../lib/idioma';

type Negocio = { nombre: string; telefono: string | null; logo_url: string | null };

const CONSEJOS = [
  'Usá siempre un cargador y cable originales o certificados — uno trucho puede dañar la batería.',
  'Evitá dejar el celular cargando toda la noche todos los días: acorta la vida útil de la batería.',
  'No lo uses mientras carga si lo notás caliente.',
  'Protegelo con funda y vidrio templado: la mayoría de las roturas de pantalla son evitables.',
  'No lo expongas a humedad ni lo uses con las manos mojadas, aunque sea "resistente al agua".',
  'Limpiá el conector de carga con aire cada tanto: la pelusa ahí adentro es la causa más común de que "no cargue".',
  'Reinicialo una vez por semana: libera memoria y evita que se ponga lento.',
  'Hacé backup de tus fotos y contactos en la nube — así nunca perdés nada si se rompe o se pierde.',
  'No lo dejes al sol ni en el auto cerrado: el calor extremo daña la batería.',
  'Actualizá el sistema operativo cuando te lo ofrezca: trae parches de seguridad y de batería.',
];

export default function ChecklistMantenimiento() {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [negocio, setNegocio] = useState<Negocio | null>(null);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: perfil, error } = await supabase.from('perfiles').select('negocios ( nombre, telefono, logo_url )').eq('id', user.id).single();
      if (!error) setNegocio((perfil as any)?.negocios ?? null);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 print:p-0 print:gap-0 max-w-2xl mx-auto">
      <header className="no-print flex items-center gap-3 flex-wrap">
        <Link href="/marketing" className="text-2xl leading-none text-ink">
          &larr;
        </Link>
        <span className="text-lg font-medium flex-1">{t('Checklist de mantenimiento')}</span>
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
        >
          🖨️ {t('Imprimir')}
        </button>
      </header>

      <div className="rounded-2xl border border-border dark:border-dark-border print:border-ink px-6 py-6 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {negocio?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={negocio.logo_url} alt="" className="h-12 w-12 object-contain rounded-lg" />
          )}
          <div>
            <p className="text-lg font-display font-semibold">{negocio?.nombre || 'Qovento'}</p>
            {negocio?.telefono && <p className="text-xs text-muted dark:text-dark-text-secondary print:text-ink">{negocio.telefono}</p>}
          </div>
        </div>

        <div className="h-px bg-border dark:bg-dark-border print:bg-ink" />

        <h1 className="text-xl font-display font-semibold text-center">{t('10 consejos para cuidar tu celular')}</h1>

        <ol className="flex flex-col gap-2.5 text-sm">
          {CONSEJOS.map((c, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="shrink-0 h-5 w-5 rounded-full bg-accent/10 dark:bg-dark-accent/20 text-accent dark:text-dark-accent text-xs font-medium flex items-center justify-center print:border print:border-ink">
                {i + 1}
              </span>
              <span>{t(c)}</span>
            </li>
          ))}
        </ol>

        <p className="text-[11px] text-muted dark:text-dark-text-secondary print:text-ink text-center mt-2">
          {t('Ante cualquier duda, consultanos.')} {negocio?.telefono}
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
