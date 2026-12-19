'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { registrarAuditoria } from '../../lib/auditoria';
import { ICONOS } from '../../Iconos';
import { useT } from '../../lib/idioma';
import { PLANTILLAS, aplicarPlantilla, type ClavePlantilla } from '../../lib/plantillasWhatsapp';

// Variables de ejemplo solo para la vista previa — no se guardan ni se envían a nadie.
const VARIABLES_DE_EJEMPLO: Record<string, string> = {
  cliente: 'Juan Pérez',
  modelo: 'iPhone 13',
  link: 'https://qovento.app/...',
  codigo: 'AB12',
  monto: '$45.000',
  fecha: '15/01',
};

type FilaPlantilla = { clave: string; texto: string };

export default function PlantillasWhatsApp() {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [guardadas, setGuardadas] = useState<Record<string, string> | null>(null);
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState<ClavePlantilla | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('plantillas_whatsapp').select('clave, texto');
      if (error) {
        setErrorCarga(error.message);
        return;
      }
      const mapa: Record<string, string> = {};
      for (const fila of (data ?? []) as FilaPlantilla[]) mapa[fila.clave] = fila.texto;
      setGuardadas(mapa);
    })();
  }, [supabase]);

  if (errorCarga) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('No pudimos cargar la configuración.')}</p>
        <p className="text-xs text-bad bg-bad/10 rounded-lg px-3 py-2 max-w-sm break-words">
          {errorCarga.includes('relation') || errorCarga.includes('does not exist') || errorCarga.includes('Could not find the table')
            ? t('Parece que falta correr la migración SQL de Plantillas de WhatsApp (plantillas_whatsapp_supabase.sql).')
            : errorCarga}
        </p>
        <Link href="/configuracion" className="text-sm text-accent dark:text-dark-accent underline">
          {t('Volver')}
        </Link>
      </main>
    );
  }

  if (!guardadas) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('Cargando...')}</p>
      </main>
    );
  }

  const valorActual = (clave: ClavePlantilla) => borradores[clave] ?? guardadas[clave] ?? '';
  const esPersonalizada = (clave: ClavePlantilla) => guardadas[clave] != null;
  const tieneCambios = (clave: ClavePlantilla) => borradores[clave] != null && borradores[clave] !== (guardadas[clave] ?? '');

  const guardar = async (clave: ClavePlantilla) => {
    const texto = (borradores[clave] ?? '').trim();
    if (!texto) return;
    setGuardando(clave);
    const { error } = await supabase
      .from('plantillas_whatsapp')
      .upsert({ clave, texto, updated_at: new Date().toISOString() }, { onConflict: 'negocio_id,clave' });
    setGuardando(null);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setGuardadas((prev) => ({ ...(prev ?? {}), [clave]: texto }));
    setBorradores((prev) => {
      const { [clave]: _quitado, ...resto } = prev;
      return resto;
    });
    await registrarAuditoria(supabase, { accion: `personalizó la plantilla de WhatsApp "${clave}"`, entidad: 'negocio' });
  };

  const restablecer = async (clave: ClavePlantilla) => {
    if (!confirm(t('¿Volver este mensaje al texto predeterminado?'))) return;
    setGuardando(clave);
    const { error } = await supabase.from('plantillas_whatsapp').delete().eq('clave', clave);
    setGuardando(null);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setGuardadas((prev) => {
      const { [clave]: _quitado, ...resto } = prev ?? {};
      return resto;
    });
    setBorradores((prev) => {
      const { [clave]: _quitado, ...resto } = prev;
      return resto;
    });
    await registrarAuditoria(supabase, { accion: `restableció la plantilla de WhatsApp "${clave}" al texto predeterminado`, entidad: 'negocio' });
  };

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/configuracion" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Plantillas de WhatsApp')}</span>
      </header>

      <p className="text-xs text-muted dark:text-dark-text-secondary -mt-2">
        {t('El texto que el sistema te ofrece mandar por WhatsApp en cada momento clave. Podés reescribirlo a tu manera — lo que esté entre llaves (como {cliente}) se reemplaza solo por el dato real al enviar.')}
      </p>

      <div className="flex flex-col gap-4">
        {PLANTILLAS.map((p) => {
          const valor = valorActual(p.clave);
          const vistaPrevia = aplicarPlantilla(valor || p.ejemplo, VARIABLES_DE_EJEMPLO);
          return (
            <div key={p.clave} className="rounded-2xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border shadow-card p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{t(p.titulo)}</p>
                  <p className="text-xs text-muted dark:text-dark-text-secondary">{t(p.descripcion)}</p>
                </div>
                {esPersonalizada(p.clave) && (
                  <span className="shrink-0 text-[10px] font-semibold text-accent dark:text-dark-accent bg-accent/10 rounded-full px-2 py-0.5">
                    {t('Personalizada')}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                {p.placeholders.map((ph) => (
                  <span key={ph} className="text-[10px] font-mono text-muted dark:text-dark-text-secondary bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-full px-2 py-0.5">
                    {`{${ph}}`}
                  </span>
                ))}
              </div>

              <textarea
                value={valor || p.ejemplo}
                onChange={(e) => setBorradores((prev) => ({ ...prev, [p.clave]: e.target.value }))}
                rows={3}
                className="w-full rounded-xl border border-border dark:border-dark-border bg-canvas dark:bg-dark-bg px-3 py-2 text-sm"
              />

              <div className="rounded-xl bg-good/5 border border-good/20 px-3 py-2 text-xs text-ink dark:text-dark-text whitespace-pre-wrap">
                💬 {vistaPrevia}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => guardar(p.clave)}
                  disabled={!tieneCambios(p.clave) || guardando === p.clave}
                  className="rounded-lg bg-ink dark:bg-dark-accent text-white dark:text-dark-bg px-3 py-2 text-xs font-medium disabled:opacity-40"
                >
                  <span className="inline-flex items-center gap-1">
                    <span aria-hidden="true" className="[&_svg]:h-3.5 [&_svg]:w-3.5 inline-flex shrink-0">{ICONOS.check}</span>
                    {t('Guardar')}
                  </span>
                </button>
                {esPersonalizada(p.clave) && (
                  <button
                    onClick={() => restablecer(p.clave)}
                    disabled={guardando === p.clave}
                    className="rounded-lg border border-border dark:border-dark-border px-3 py-2 text-xs font-medium disabled:opacity-40"
                  >
                    {t('Restablecer')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
