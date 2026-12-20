'use client';

// Cartel con QR al catálogo público de Stock (/stock-publico/[token]),
// para pegar en el local o en el mostrador: el cliente escanea y ve el
// stock disponible desde su celular, sin preguntar nada.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { useT } from '../../lib/idioma';

type Negocio = {
  nombre: string;
  telefono: string | null;
  logo_url: string | null;
  token_stock_publico: string | null;
  stock_publico_activo: boolean;
  stock_publico_mayorista_activo?: boolean;
  token_stock_publico_mayorista?: string | null;
};

export default function QrCatalogo() {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [negocio, setNegocio] = useState<Negocio | null>(null);
  const [lista, setLista] = useState<'minorista' | 'mayorista'>('minorista');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }
      const { data: perfil, error } = await supabase
        .from('perfiles')
        .select(
          'negocios ( nombre, telefono, logo_url, token_stock_publico, stock_publico_activo, stock_publico_mayorista_activo, token_stock_publico_mayorista )'
        )
        .eq('id', user.id)
        .single();
      const n = error ? null : ((perfil as any)?.negocios ?? null);
      setNegocio(n);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (async () => {
      if (typeof window === 'undefined' || !negocio) return;
      const activa = lista === 'minorista' ? negocio.stock_publico_activo : negocio.stock_publico_mayorista_activo;
      const token = lista === 'minorista' ? negocio.token_stock_publico : negocio.token_stock_publico_mayorista;
      if (!activa || !token) {
        setQrDataUrl(null);
        return;
      }
      const ruta = lista === 'minorista' ? 'stock-publico' : 'stock-publico-mayorista';
      const url = `${window.location.origin}/${ruta}/${token}`;
      const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: 'M' });
      setQrDataUrl(dataUrl);
    })();
  }, [negocio, lista]);

  if (loading) return <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('Cargando...')}</p>;

  const activaListaActual = lista === 'minorista' ? negocio?.stock_publico_activo : negocio?.stock_publico_mayorista_activo;

  if (!negocio?.stock_publico_activo && !negocio?.stock_publico_mayorista_activo) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary bg-canvas dark:bg-dark-bg rounded-lg px-4 py-3 max-w-sm">
          {t('Para generar este cartel primero activá el enlace de Stock público en Configuración.')}
        </p>
        <Link href="/configuracion/stock-publico" className="text-sm text-accent dark:text-dark-accent underline">
          {t('Ir a Stock público')}
        </Link>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 print:p-0 print:gap-0">
      <header className="no-print flex items-center gap-3 flex-wrap">
        <Link href="/marketing" className="text-2xl leading-none text-ink">
          &larr;
        </Link>
        <span className="text-lg font-medium flex-1">{t('QR del catálogo')}</span>
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
        >
          🖨️ {t('Imprimir')}
        </button>
      </header>

      {negocio?.stock_publico_mayorista_activo && (
        <div className="no-print flex gap-2">
          {(['minorista', 'mayorista'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLista(l)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium border ${
                lista === l
                  ? 'bg-accent dark:bg-dark-accent text-white border-transparent'
                  : 'bg-white dark:bg-dark-surface border-border dark:border-dark-border text-ink dark:text-dark-text'
              }`}
            >
              {l === 'minorista' ? t('Lista minorista') : t('Lista mayorista')}
            </button>
          ))}
        </div>
      )}

      {!activaListaActual ? (
        <p className="text-sm text-muted dark:text-dark-text-secondary bg-canvas dark:bg-dark-bg rounded-lg px-4 py-3">
          {t('Esta lista todavía no está activa. Activala en Configuración > Stock público.')}
        </p>
      ) : (
        <div className="rounded-2xl border-4 border-accent dark:border-dark-accent print:border-ink px-8 py-10 flex flex-col items-center gap-5 text-center print:min-h-[90vh] print:justify-center">
          {negocio.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={negocio.logo_url} alt="" className="h-16 w-16 object-contain rounded-xl" />
          )}
          <p className="text-base font-display font-semibold">{negocio.nombre}</p>
          <p className="text-3xl font-display font-bold">
            {lista === 'mayorista' ? t('Escaneá y mirá nuestra lista mayorista') : t('Escaneá y mirá nuestro stock')}
          </p>
          {qrDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrDataUrl} alt="QR" className="h-56 w-56" />
          )}
          <p className="text-base text-muted dark:text-dark-text-secondary print:text-ink">{t('Modelos disponibles, actualizado al instante')}</p>
          {negocio.telefono && <p className="text-sm text-muted dark:text-dark-text-secondary print:text-ink mt-2">{negocio.telefono}</p>}
        </div>
      )}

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
