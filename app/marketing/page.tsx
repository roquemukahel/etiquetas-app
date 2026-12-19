'use client';

// Hub de recursos de marketing: piezas imprimibles con la marca del
// negocio para entregarle o mostrarle a sus propios clientes (no son
// recursos para captar clientes de Qovento, son para que el dueño se
// los dé a los suyos).
import Link from 'next/link';
import { useT } from '../lib/idioma';

function TarjetaMarketing({
  href,
  emoji,
  titulo,
  desc,
}: {
  href: string;
  emoji: string;
  titulo: string;
  desc: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center gap-3"
    >
      <span className="text-2xl">{emoji}</span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{titulo}</p>
        <p className="text-xs text-muted dark:text-dark-text-secondary">{desc}</p>
      </div>
    </Link>
  );
}

export default function Marketing() {
  const t = useT();

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-6">
      <header className="flex items-center gap-3">
        <Link href="/" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Marketing')}</span>
      </header>

      <p className="text-sm text-muted dark:text-dark-text-secondary -mt-3">
        {t('Piezas con tu marca, listas para imprimir o compartir con tus clientes.')}
      </p>

      <section className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted dark:text-dark-text-secondary px-1">
          {t('Carteles y promociones')}
        </p>
        <div className="flex flex-col gap-3">
          <TarjetaMarketing
            href="/marketing/cartel"
            emoji="🏷️"
            titulo={t('Cartel de promoción')}
            desc={t('Armá un cartel con tu oferta del momento — descuentos, compra de usados, garantía — con tu logo, para imprimir o mostrar en pantalla.')}
          />
          <TarjetaMarketing
            href="/marketing/qr-catalogo"
            emoji="📱"
            titulo={t('QR de tu catálogo')}
            desc={t('Un cartel con código QR que lleva directo a tu stock disponible, para pegar en el mostrador.')}
          />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted dark:text-dark-text-secondary px-1">
          {t('Para tus clientes')}
        </p>
        <div className="flex flex-col gap-3">
          <TarjetaMarketing
            href="/marketing/checklist"
            emoji="✅"
            titulo={t('Checklist de mantenimiento de celular')}
            desc={t('Una hoja con consejos para entregarle al cliente cuando retira su equipo — vos elegís los consejos.')}
          />
          <p className="text-xs text-muted dark:text-dark-text-secondary px-1">
            🛡️ {t('El comprobante de garantía se imprime desde cada orden de Servicio Técnico entregada que tenga garantía cargada.')}
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted dark:text-dark-text-secondary px-1">
          {t('Comunicación')}
        </p>
        <TarjetaMarketing
          href="/configuracion/plantillas-whatsapp"
          emoji="💬"
          titulo={t('Plantillas de WhatsApp')}
          desc={t('Editá el texto de los mensajes automáticos que manda el sistema a tus clientes.')}
        />
      </section>
    </main>
  );
}
