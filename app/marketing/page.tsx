'use client';

// Hub de recursos de marketing: piezas imprimibles con la marca del
// negocio para entregarle o mostrarle a sus propios clientes (no son
// recursos para captar clientes de Qovento, son para que el dueño se
// los dé a los suyos).
import Link from 'next/link';
import { useT } from '../lib/idioma';

export default function Marketing() {
  const t = useT();

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Marketing')}</span>
      </header>

      <p className="text-sm text-muted dark:text-dark-text-secondary">
        {t('Piezas con tu marca, listas para imprimir o compartir con tus clientes.')}
      </p>

      <div className="flex flex-col gap-3">
        <Link
          href="/marketing/cartel"
          className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center gap-3"
        >
          <span className="text-2xl">🏷️</span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{t('Cartel de promoción')}</p>
            <p className="text-xs text-muted dark:text-dark-text-secondary">{t('Armá un cartel con tu oferta del momento, con tu logo, para imprimir o mostrar en pantalla.')}</p>
          </div>
        </Link>

        <Link
          href="/marketing/checklist"
          className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center gap-3"
        >
          <span className="text-2xl">✅</span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{t('Checklist de mantenimiento de celular')}</p>
            <p className="text-xs text-muted dark:text-dark-text-secondary">{t('Una hoja con consejos para entregarle al cliente cuando retira su equipo.')}</p>
          </div>
        </Link>
      </div>
    </main>
  );
}
