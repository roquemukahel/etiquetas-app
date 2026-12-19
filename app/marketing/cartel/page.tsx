'use client';

// Cartel de promoción con la marca del negocio: el dueño escribe su
// oferta del momento y la app arma un cartel grande listo para imprimir
// o mostrar en una pantalla/tablet en el local. No se guarda en ningún
// lado — se arma al vuelo con lo que el dueño escribe.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { useT } from '../../lib/idioma';

type Negocio = { nombre: string; telefono: string | null; logo_url: string | null };

// Puntos de partida para no arrancar con la hoja en blanco — el dueño los
// toca y los adapta a su promo real. "Personalizado" no toca los campos.
const PRESETS = [
  { id: 'promocion', label: 'Promoción', titulo: '20% OFF', texto: 'en cambio de pantalla, todo este mes' },
  { id: 'canje', label: 'Compramos tu usado', titulo: '¡Compramos tu celular!', texto: 'Te lo tasamos al toque y te lo pagamos en el momento' },
  { id: 'garantia', label: 'Garantía', titulo: 'Garantía incluida', texto: 'en todas nuestras reparaciones' },
  { id: 'personalizado', label: 'Personalizado', titulo: '', texto: '' },
] as const;

export default function CartelPromocion() {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [negocio, setNegocio] = useState<Negocio | null>(null);
  const [preset, setPreset] = useState<(typeof PRESETS)[number]['id']>('promocion');
  const [titulo, setTitulo] = useState('20% OFF');
  const [texto, setTexto] = useState('en cambio de pantalla, todo este mes');
  const [vigencia, setVigencia] = useState('');

  const elegirPreset = (p: (typeof PRESETS)[number]) => {
    setPreset(p.id);
    if (p.id !== 'personalizado') {
      setTitulo(p.titulo);
      setTexto(p.texto);
    }
  };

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
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 print:p-0 print:gap-0">
      <header className="no-print flex items-center gap-3 flex-wrap">
        <Link href="/marketing" className="text-2xl leading-none text-ink">
          &larr;
        </Link>
        <span className="text-lg font-medium flex-1">{t('Cartel de promoción')}</span>
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
        >
          🖨️ {t('Imprimir')}
        </button>
      </header>

      <div className="no-print flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => elegirPreset(p)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium border ${
              preset === p.id
                ? 'bg-accent dark:bg-dark-accent text-white border-transparent'
                : 'bg-white dark:bg-dark-surface border-border dark:border-dark-border text-ink dark:text-dark-text'
            }`}
          >
            {t(p.label)}
          </button>
        ))}
      </div>

      <div className="no-print grid sm:grid-cols-3 gap-3">
        <div>
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Título (ej. "20% OFF")')}</label>
          <input
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Detalle de la promoción')}</label>
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Válido hasta (opcional)')}</label>
          <input
            value={vigencia}
            onChange={(e) => setVigencia(e.target.value)}
            placeholder={t('ej. 31/12')}
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="rounded-2xl border-4 border-accent dark:border-dark-accent print:border-ink px-8 py-10 flex flex-col items-center gap-5 text-center print:min-h-[90vh] print:justify-center">
        {negocio?.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={negocio.logo_url} alt="" className="h-16 w-16 object-contain rounded-xl" />
        )}
        <p className="text-base font-display font-semibold">{negocio?.nombre || 'Qovento'}</p>

        <p className="text-6xl font-display font-bold text-accent dark:text-dark-accent print:text-ink leading-none">{titulo || '—'}</p>
        {texto && <p className="text-2xl max-w-lg">{texto}</p>}
        {vigencia && <p className="text-sm text-muted dark:text-dark-text-secondary print:text-ink">{t('Válido hasta')} {vigencia}</p>}
        {negocio?.telefono && <p className="text-sm text-muted dark:text-dark-text-secondary print:text-ink mt-2">{negocio.telefono}</p>}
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
