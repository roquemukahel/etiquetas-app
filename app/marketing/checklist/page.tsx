'use client';

// Checklist de mantenimiento de celular, con la marca del negocio, para
// entregarle en papel al cliente (por ejemplo al retirar un equipo del
// Servicio Técnico). El dueño puede editar la lista de consejos; si nunca
// la tocó, se usa la lista predeterminada (ver negocio_checklist_mantenimiento,
// checklist_mantenimiento_supabase.sql).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { registrarAuditoria } from '../../lib/auditoria';
import { useT } from '../../lib/idioma';

type Negocio = { id: string; nombre: string; telefono: string | null; logo_url: string | null };

const CONSEJOS_DEFECTO = [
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
  const [consejos, setConsejos] = useState<string[] | null>(null);
  const [personalizado, setPersonalizado] = useState(false);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: perfil, error: errPerfil } = await supabase
        .from('perfiles')
        .select('negocios ( id, nombre, telefono, logo_url )')
        .eq('id', user.id)
        .single();
      if (!errPerfil) setNegocio((perfil as any)?.negocios ?? null);

      const { data, error } = await supabase.from('negocio_checklist_mantenimiento').select('consejos').maybeSingle();
      if (error) {
        setErrorCarga(error.message);
        setConsejos(CONSEJOS_DEFECTO);
        return;
      }
      if (data?.consejos) {
        setConsejos(data.consejos as string[]);
        setPersonalizado(true);
      } else {
        setConsejos(CONSEJOS_DEFECTO);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guardar = async () => {
    const limpios = (consejos ?? []).map((c) => c.trim()).filter(Boolean);
    if (limpios.length === 0) return;
    setGuardando(true);
    const { error } = await supabase
      .from('negocio_checklist_mantenimiento')
      .upsert({ consejos: limpios, updated_at: new Date().toISOString() });
    setGuardando(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setConsejos(limpios);
    setPersonalizado(true);
    setEditando(false);
    await registrarAuditoria(supabase, { accion: 'personalizó el checklist de mantenimiento de Marketing', entidad: 'negocio' });
  };

  const restablecer = async () => {
    if (!confirm(t('¿Volver esta lista a los consejos predeterminados?'))) return;
    if (!negocio) return;
    setGuardando(true);
    const { error } = await supabase.from('negocio_checklist_mantenimiento').delete().eq('negocio_id', negocio.id);
    setGuardando(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setConsejos(CONSEJOS_DEFECTO);
    setPersonalizado(false);
    setEditando(false);
    await registrarAuditoria(supabase, { accion: 'restableció el checklist de mantenimiento de Marketing al predeterminado', entidad: 'negocio' });
  };

  if (!consejos) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('Cargando...')}</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 print:p-0 print:gap-0 max-w-2xl mx-auto">
      <header className="no-print flex items-center gap-3 flex-wrap">
        <Link href="/marketing" className="text-2xl leading-none text-ink">
          &larr;
        </Link>
        <span className="text-lg font-medium flex-1">{t('Checklist de mantenimiento')}</span>
        {!editando && (
          <button
            onClick={() => setEditando(true)}
            className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
          >
            ✏️ {t('Editar')}
          </button>
        )}
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
        >
          🖨️ {t('Imprimir')}
        </button>
      </header>

      {errorCarga && (
        <p className="no-print text-xs text-bad bg-bad/10 rounded-lg px-3 py-2">
          {errorCarga.includes('relation') || errorCarga.includes('does not exist') || errorCarga.includes('Could not find the table')
            ? t('Todavía no podés personalizar esta lista — falta correr la migración SQL del checklist de mantenimiento. Mientras tanto se usa la lista predeterminada.')
            : errorCarga}
        </p>
      )}

      {editando && (
        <div className="no-print rounded-2xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-4 flex flex-col gap-3">
          <p className="text-xs text-muted dark:text-dark-text-secondary">
            {t('Escribí los consejos como quieras que aparezcan. Podés borrar los que no te sirvan y agregar los tuyos.')}
          </p>
          {consejos.map((c, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="shrink-0 mt-2 text-xs text-muted dark:text-dark-text-secondary w-5 text-right">{i + 1}.</span>
              <textarea
                value={c}
                onChange={(e) =>
                  setConsejos((prev) => (prev ?? []).map((x, idx) => (idx === i ? e.target.value : x)))
                }
                rows={2}
                className="flex-1 rounded-xl border border-border dark:border-dark-border bg-canvas dark:bg-dark-bg px-3 py-2 text-sm"
              />
              <button
                onClick={() => setConsejos((prev) => (prev ?? []).filter((_, idx) => idx !== i))}
                className="shrink-0 mt-1 text-bad text-sm px-2"
                title={t('Quitar')}
                type="button"
              >
                ✕
              </button>
            </div>
          ))}
          <button
            onClick={() => setConsejos((prev) => [...(prev ?? []), ''])}
            className="self-start rounded-lg border border-border dark:border-dark-border px-3 py-1.5 text-xs font-medium"
          >
            + {t('Agregar consejo')}
          </button>
          <div className="flex gap-2">
            <button
              onClick={guardar}
              disabled={guardando}
              className="rounded-lg bg-ink dark:bg-dark-accent text-white dark:text-dark-bg px-3 py-2 text-xs font-medium disabled:opacity-40"
            >
              {t('Guardar')}
            </button>
            <button
              onClick={() => setEditando(false)}
              disabled={guardando}
              className="rounded-lg border border-border dark:border-dark-border px-3 py-2 text-xs font-medium"
            >
              {t('Cancelar')}
            </button>
            {personalizado && (
              <button
                onClick={restablecer}
                disabled={guardando}
                className="rounded-lg border border-border dark:border-dark-border px-3 py-2 text-xs font-medium ml-auto"
              >
                {t('Restablecer a los consejos originales')}
              </button>
            )}
          </div>
        </div>
      )}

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

        <h1 className="text-xl font-display font-semibold text-center">
          {consejos.length} {t('consejos para cuidar tu celular')}
        </h1>

        <ol className="flex flex-col gap-2.5 text-sm">
          {consejos.map((c, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="shrink-0 h-5 w-5 rounded-full bg-accent/10 dark:bg-dark-accent/20 text-accent dark:text-dark-accent text-xs font-medium flex items-center justify-center print:border print:border-ink">
                {i + 1}
              </span>
              <span>{personalizado ? c : t(c)}</span>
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
