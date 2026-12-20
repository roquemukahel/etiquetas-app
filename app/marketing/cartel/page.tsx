'use client';

// Cartel de promoción con la marca del negocio: el dueño escribe su
// oferta del momento y la app arma un cartel grande listo para imprimir
// o mostrar en una pantalla/tablet en el local. No se guarda en ningún
// lado — se arma al vuelo con lo que el dueño escribe.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { useT } from '../../lib/idioma';

type Negocio = {
  nombre: string;
  telefono: string | null;
  logo_url: string | null;
  instagram: string | null;
  mostrar_instagram: boolean;
  facebook: string | null;
  mostrar_facebook: boolean;
};

function IconoWhatsappCartel({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm0 1.8a8.2 8.2 0 0 1 6.9 12.6l-.3.5.6 2.2-2.3-.6-.5.3A8.2 8.2 0 1 1 12 3.8Zm-3.2 3.7c-.2 0-.5 0-.7.3-.3.3-.9.9-.9 2.1s.9 2.5 1 2.6c.1.2 1.7 2.7 4.2 3.7 2.1.9 2.5.7 3 .6.4 0 1.3-.5 1.5-1.1.2-.5.2-1 .1-1.1-.1-.1-.3-.2-.5-.3l-1.9-.9c-.3-.1-.5-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.6-1.5-1.8-.1-.3 0-.4.1-.5l.3-.4.2-.3c.1-.2.1-.3 0-.5l-.9-2.2c-.2-.5-.4-.4-.6-.4Z" />
    </svg>
  );
}

function IconoInstagramCartel({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconoFacebookCartel({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M14 13.5h2.5l.5-3H14V8.5c0-.9.25-1.5 1.6-1.5H17V4.3c-.28-.04-1.25-.12-2.37-.12-2.35 0-3.96 1.4-3.96 4V10.5H8v3h2.67V21h3.33v-7.5Z" />
    </svg>
  );
}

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
  // Porcentaje de escala del logo (100 = tamaño original h-16/w-16). Pedido
  // real: poder agrandarlo para que se vea mejor en carteles grandes.
  const [logoEscala, setLogoEscala] = useState(100);
  const [mostrarWhatsapp, setMostrarWhatsapp] = useState(false);
  const [mostrarInstagramCartel, setMostrarInstagramCartel] = useState(false);
  const [mostrarFacebookCartel, setMostrarFacebookCartel] = useState(false);
  const tamanoLogo = Math.round(64 * (logoEscala / 100));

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
      const { data: perfil, error } = await supabase
        .from('perfiles')
        .select('negocios ( nombre, telefono, logo_url, instagram, mostrar_instagram, facebook, mostrar_facebook )')
        .eq('id', user.id)
        .single();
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

      {negocio?.logo_url && (
        <div className="no-print">
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">
            {t('Tamaño del logo')} ({logoEscala}%)
          </label>
          <input
            type="range"
            min={50}
            max={300}
            step={10}
            value={logoEscala}
            onChange={(e) => setLogoEscala(Number(e.target.value))}
            className="w-full max-w-xs accent-accent dark:accent-dark-accent"
          />
        </div>
      )}

      {(negocio?.telefono || (negocio?.mostrar_instagram && negocio?.instagram) || (negocio?.mostrar_facebook && negocio?.facebook)) && (
        <div className="no-print flex flex-wrap gap-3 text-xs">
          {negocio?.telefono && (
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={mostrarWhatsapp} onChange={(e) => setMostrarWhatsapp(e.target.checked)} className="h-4 w-4 accent-ink" />
              {t('Mostrar WhatsApp en el cartel')}
            </label>
          )}
          {negocio?.mostrar_instagram && negocio?.instagram && (
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={mostrarInstagramCartel}
                onChange={(e) => setMostrarInstagramCartel(e.target.checked)}
                className="h-4 w-4 accent-ink"
              />
              {t('Mostrar Instagram en el cartel')}
            </label>
          )}
          {negocio?.mostrar_facebook && negocio?.facebook && (
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={mostrarFacebookCartel}
                onChange={(e) => setMostrarFacebookCartel(e.target.checked)}
                className="h-4 w-4 accent-ink"
              />
              {t('Mostrar Facebook en el cartel')}
            </label>
          )}
        </div>
      )}

      <div className="rounded-2xl border-4 border-accent dark:border-dark-accent print:border-ink px-8 py-10 flex flex-col items-center gap-5 text-center print:min-h-[90vh] print:justify-center">
        {negocio?.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={negocio.logo_url}
            alt=""
            style={{ height: `${tamanoLogo}px`, width: `${tamanoLogo}px` }}
            className="object-contain rounded-xl"
          />
        )}
        <p className="text-base font-display font-semibold">{negocio?.nombre || 'Qovento'}</p>

        <p className="text-6xl font-display font-bold text-accent dark:text-dark-accent print:text-ink leading-none">{titulo || '—'}</p>
        {texto && <p className="text-2xl max-w-lg">{texto}</p>}
        {vigencia && <p className="text-sm text-muted dark:text-dark-text-secondary print:text-ink">{t('Válido hasta')} {vigencia}</p>}
        {negocio?.telefono && !mostrarWhatsapp && <p className="text-sm text-muted dark:text-dark-text-secondary print:text-ink mt-2">{negocio.telefono}</p>}

        {(mostrarWhatsapp || mostrarInstagramCartel || mostrarFacebookCartel) && (
          <div className="flex items-center gap-4 text-sm text-muted dark:text-dark-text-secondary print:text-ink">
            {mostrarWhatsapp && negocio?.telefono && (
              <span className="flex items-center gap-1.5">
                <IconoWhatsappCartel size={20} />
                {negocio.telefono}
              </span>
            )}
            {mostrarInstagramCartel && negocio?.instagram && (
              <span className="flex items-center gap-1.5">
                <IconoInstagramCartel size={20} />@{negocio.instagram}
              </span>
            )}
            {mostrarFacebookCartel && negocio?.facebook && (
              <span className="flex items-center gap-1.5">
                <IconoFacebookCartel size={20} />
                {negocio.facebook}
              </span>
            )}
          </div>
        )}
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
