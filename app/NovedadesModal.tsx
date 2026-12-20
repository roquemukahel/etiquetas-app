'use client';

import { useEffect, useState } from 'react';
import { useT } from './lib/idioma';
import { IconoBase } from './Iconos';

// Cartel de "novedades del sistema" — aparece una vez por dispositivo al
// entrar a Inicio (no una vez por usuario: es lo mismo que ya se usa para
// el aviso de prueba por vencer y el saludo de Qovi, vía localStorage). Para
// anunciar la PRÓXIMA tanda de cambios, no reescribas este archivo: cambiá
// la fecha en CLAVE_VISTA (ej. 'qovento:novedades-2026-10') y reemplazá
// ITEMS de más abajo — al ser una clave nueva, todos la vuelven a ver.
const CLAVE_VISTA = 'qovento:novedades-2026-12-19';

type Item = { titulo: string; descripcion: string; donde: string; icono: React.ReactNode };

function useItems(t: (s: string) => string): Item[] {
  return [
    {
      titulo: t('Volvés a donde estabas en Órdenes'),
      descripcion: t('Al salir de ver una venta, la pestaña (Ventas/Servicio técnico/Financiamiento) y la posición en la lista quedan como las dejaste.'),
      donde: t('Órdenes'),
      icono: (
        <IconoBase size={20}>
          <path d="M7 3h10v18l-5-4-5 4V3z" />
        </IconoBase>
      ),
    },
    {
      titulo: t('"Completar con lo que falta" al cobrar'),
      descripcion: t('En el cobro con varios medios de pago, un botón calcula solo el resto exacto.'),
      donde: t('Órdenes → Cobrar'),
      icono: (
        <IconoBase size={20}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12.5l2.5 2.5L16 9" />
        </IconoBase>
      ),
    },
    {
      titulo: t('Permisos más claros'),
      descripcion: t('Se ve en texto simple qué puede y qué no puede hacer cada persona, y se activan con una barrita en vez de tildes.'),
      donde: t('Configuración → Vendedores/Técnicos'),
      icono: (
        <IconoBase size={20}>
          <rect x="3" y="8" width="18" height="8" rx="4" />
          <circle cx="16" cy="12" r="2.3" fill="currentColor" stroke="none" />
        </IconoBase>
      ),
    },
    {
      titulo: t('Lista de espera de clientes'),
      descripcion: t('Anotá a quien está esperando un modelo puntual y avisale por WhatsApp apenas lo consigas.'),
      donde: t('Clientes → Lista de espera'),
      icono: (
        <IconoBase size={20}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </IconoBase>
      ),
    },
    {
      titulo: t('Precio sugerido al cargar stock'),
      descripcion: t('Elegís el margen sobre el costo y la app te sugiere el precio de venta.'),
      donde: t('Stock → Nuevo'),
      icono: (
        <IconoBase size={20}>
          <path d="M3 11.5V4h7.5L21 14.5 13.5 22 3 11.5z" />
          <circle cx="7.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
        </IconoBase>
      ),
    },
    {
      titulo: t('Lista mayorista aparte, con tope de 5 unidades'),
      descripcion: t('Un enlace y QR propios para mayoristas, con los modelos que elijas. Ninguna lista pública muestra más de 5 unidades, aunque tengas más.'),
      donde: t('Configuración → Stock público'),
      icono: (
        <IconoBase size={20}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM19 14v7M14 19h3" />
        </IconoBase>
      ),
    },
    {
      titulo: t('Cartel de promoción con logo grande y redes'),
      descripcion: t('Agrandá el logo a tu gusto y sumá WhatsApp/Instagram/Facebook al cartel.'),
      donde: t('Marketing → Cartel de promoción'),
      icono: (
        <IconoBase size={20}>
          <path d="M3 10v4h3l7 4V6l-7 4H3z" />
          <path d="M14 9a4 4 0 0 1 0 6" />
        </IconoBase>
      ),
    },
  ];
}

export default function NovedadesModal() {
  const [visible, setVisible] = useState(false);
  const t = useT();
  const items = useItems(t);

  useEffect(() => {
    let yaVista = true;
    try {
      yaVista = localStorage.getItem(CLAVE_VISTA) === '1';
    } catch {}
    if (yaVista) return;
    const id = setTimeout(() => setVisible(true), 500);
    return () => clearTimeout(id);
  }, []);

  const cerrar = () => {
    setVisible(false);
    try {
      localStorage.setItem(CLAVE_VISTA, '1');
    } catch {}
  };

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className="nv-overlay fixed inset-0 z-[70] bg-ink/40 dark:bg-black/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="novedades-titulo"
      onClick={cerrar}
    >
      <div
        className="nv-card relative w-full max-w-md max-h-[85vh] flex flex-col rounded-3xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-6 pb-4 border-b border-border dark:border-dark-border shrink-0">
          <button
            onClick={cerrar}
            aria-label={t('Cerrar')}
            className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-muted dark:text-dark-text-secondary hover:bg-canvas dark:hover:bg-dark-bg transition-colors"
          >
            ✕
          </button>
          <span className="inline-block text-[11px] font-bold tracking-wide uppercase bg-accent/10 dark:bg-dark-accent/20 text-accent dark:text-dark-accent rounded-full px-2.5 py-1 mb-2">
            {t('Novedades')}
          </span>
          <h2 id="novedades-titulo" className="text-xl font-display font-semibold tracking-tight pr-8">
            {t('Esto es lo nuevo en Qovento')}
          </h2>
          <p className="mt-1 text-[13px] text-muted dark:text-dark-text-secondary">
            {t('Sumamos varias mejoras al sistema. Un resumen rápido:')}
          </p>
        </div>

        <div className="overflow-y-auto px-6 py-4 flex flex-col gap-3.5">
          {items.map((item, i) => (
            <div key={i} className="flex gap-3">
              <div className="shrink-0 h-9 w-9 rounded-xl bg-accent/10 dark:bg-dark-accent/20 text-accent dark:text-dark-accent flex items-center justify-center">
                {item.icono}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-snug">{item.titulo}</p>
                <p className="text-[13px] text-muted dark:text-dark-text-secondary leading-snug mt-0.5">{item.descripcion}</p>
                <span className="inline-block mt-1 text-[11px] font-medium text-good dark:text-emerald-400">{item.donde}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="px-6 pt-3 pb-6 shrink-0">
          <p className="text-[11px] text-muted dark:text-dark-text-secondary text-center mb-3">
            {t('Ya está todo funcionando — no hay que actualizar nada.')}
          </p>
          <button
            onClick={cerrar}
            className="w-full rounded-2xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2.5 text-center text-sm font-medium text-white"
          >
            {t('Entendido')}
          </button>
        </div>
      </div>

      <style>{`
        .nv-overlay { animation: nvFade 0.2s ease-out; }
        .nv-card { animation: nvPop 0.25s cubic-bezier(0.16, 1, 0.3, 1) both; }
        @keyframes nvFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes nvPop { from { opacity: 0; transform: scale(0.96) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        @media (prefers-reduced-motion: reduce) {
          .nv-overlay, .nv-card { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
