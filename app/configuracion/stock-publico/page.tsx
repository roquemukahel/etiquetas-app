'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { registrarAuditoria } from '../../lib/auditoria';
import { ICONOS } from '../../Iconos';
import { useT } from '../../lib/idioma';

type Negocio = {
  id: string;
  stock_publico_activo: boolean;
  token_stock_publico: string;
  stock_publico_mostrar_precio: boolean;
  // Solo vienen si el negocio corrió stock_publico_mayorista_supabase.sql.
  stock_publico_mayorista_activo?: boolean;
  token_stock_publico_mayorista?: string;
};
// Enlace aparte para otra app (stock en JSON). Sus columnas vienen de stock_publico_json_supabase.sql.
type EnlaceJson = { stock_json_activo: boolean; token_stock_json: string };

export default function StockPublicoConfig() {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [negocio, setNegocio] = useState<Negocio | null>(null);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  // null = todavía cargando; false = el negocio no corrió stock_publico_json_supabase.sql.
  const [jsonDisponible, setJsonDisponible] = useState<boolean | null>(null);
  const [enlaceJson, setEnlaceJson] = useState<EnlaceJson | null>(null);
  const [guardandoJson, setGuardandoJson] = useState(false);
  const [copiadoJson, setCopiadoJson] = useState(false);
  // null = todavía cargando; false = el negocio no corrió stock_publico_mayorista_supabase.sql.
  const [mayoristaDisponible, setMayoristaDisponible] = useState<boolean | null>(null);
  const [copiadoMayorista, setCopiadoMayorista] = useState(false);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: perfil, error } = await supabase
        .from('perfiles')
        .select('negocios ( id, stock_publico_activo, token_stock_publico, stock_publico_mostrar_precio )')
        .eq('id', user.id)
        .single();
      // El error más común acá es "la columna no existe" — falta correr
      // stock_publico_supabase.sql. Mostramos el mensaje real de Supabase en
      // vez de un genérico, para no tener que adivinar la próxima vez.
      if (error) setErrorCarga(error.message);
      setNegocio((perfil as any)?.negocios ?? null);
      setLoading(false);
      // El enlace para otra app se lee aparte: si falta su migración, esta pantalla sigue funcionando igual que antes.
      const { data: perfilJson, error: errorJson } = await supabase
        .from('perfiles')
        .select('negocios ( stock_json_activo, token_stock_json )')
        .eq('id', user.id)
        .single();
      const datosJson = (perfilJson as any)?.negocios as EnlaceJson | null | undefined;
      if (errorJson || !datosJson) setJsonDisponible(false);
      else {
        setEnlaceJson(datosJson);
        setJsonDisponible(true);
      }
      // Lista mayorista: igual que el enlace JSON, se lee aparte para que
      // esta pantalla siga funcionando igual si todavía no se corrió
      // stock_publico_mayorista_supabase.sql.
      const { data: perfilMay, error: errorMay } = await supabase
        .from('perfiles')
        .select('negocios ( stock_publico_mayorista_activo, token_stock_publico_mayorista )')
        .eq('id', user.id)
        .single();
      const datosMay = (perfilMay as any)?.negocios;
      if (errorMay || !datosMay) setMayoristaDisponible(false);
      else {
        setNegocio((prev) => (prev ? { ...prev, ...datosMay } : prev));
        setMayoristaDisponible(true);
      }
    })();
  }, []);

  const toggleJson = async () => {
    if (!negocio || !enlaceJson) return;
    const nuevoValor = !enlaceJson.stock_json_activo;
    setGuardandoJson(true);
    const { error } = await supabase.from('negocios').update({ stock_json_activo: nuevoValor }).eq('id', negocio.id);
    setGuardandoJson(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setEnlaceJson({ ...enlaceJson, stock_json_activo: nuevoValor });
    await registrarAuditoria(supabase, {
      accion: nuevoValor ? 'activó el enlace de stock en JSON para otra app' : 'desactivó el enlace de stock en JSON para otra app',
      entidad: 'negocio',
    });
  };

  // Un enlace nuevo deja sin servicio al anterior: sirve si el enlace se compartió con quien no debía.
  const regenerarJson = async () => {
    if (!negocio || !enlaceJson) return;
    if (!confirm(t('¿Generar un enlace nuevo? El anterior deja de funcionar y la otra app tiene que usar el nuevo.'))) return;
    const nuevoToken = crypto.randomUUID();
    setGuardandoJson(true);
    const { error } = await supabase.from('negocios').update({ token_stock_json: nuevoToken }).eq('id', negocio.id);
    setGuardandoJson(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setEnlaceJson({ ...enlaceJson, token_stock_json: nuevoToken });
    await registrarAuditoria(supabase, { accion: 'generó un enlace nuevo de stock en JSON para otra app', entidad: 'negocio' });
  };

  const toggleActivo = async () => {
    if (!negocio) return;
    const nuevoValor = !negocio.stock_publico_activo;
    setGuardando(true);
    const { error } = await supabase.from('negocios').update({ stock_publico_activo: nuevoValor }).eq('id', negocio.id);
    setGuardando(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setNegocio((prev) => (prev ? { ...prev, stock_publico_activo: nuevoValor } : prev));
    await registrarAuditoria(supabase, {
      accion: nuevoValor ? 'activó el enlace público de stock' : 'desactivó el enlace público de stock',
      entidad: 'negocio',
    });
  };

  const [guardandoMayorista, setGuardandoMayorista] = useState(false);
  const toggleActivoMayorista = async () => {
    if (!negocio) return;
    const nuevoValor = !negocio.stock_publico_mayorista_activo;
    setGuardandoMayorista(true);
    const { error } = await supabase.from('negocios').update({ stock_publico_mayorista_activo: nuevoValor }).eq('id', negocio.id);
    setGuardandoMayorista(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setNegocio((prev) => (prev ? { ...prev, stock_publico_mayorista_activo: nuevoValor } : prev));
    await registrarAuditoria(supabase, {
      accion: nuevoValor ? 'activó el enlace público de stock mayorista' : 'desactivó el enlace público de stock mayorista',
      entidad: 'negocio',
    });
  };

  const toggleMostrarPrecio = async () => {
    if (!negocio) return;
    const nuevoValor = !negocio.stock_publico_mostrar_precio;
    setGuardando(true);
    const { error } = await supabase.from('negocios').update({ stock_publico_mostrar_precio: nuevoValor }).eq('id', negocio.id);
    setGuardando(false);
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setNegocio((prev) => (prev ? { ...prev, stock_publico_mostrar_precio: nuevoValor } : prev));
    await registrarAuditoria(supabase, {
      accion: nuevoValor ? 'activó el precio en el catálogo público' : 'desactivó el precio en el catálogo público',
      entidad: 'negocio',
    });
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('Cargando...')}</p>
      </main>
    );
  }

  if (!negocio) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('No pudimos cargar la configuración.')}</p>
        {errorCarga && (
          <p className="text-xs text-bad bg-bad/10 rounded-lg px-3 py-2 max-w-sm break-words">
            {errorCarga.includes('column') || errorCarga.includes('does not exist')
              ? t('Parece que falta correr la migración SQL de Stock público (stock_publico_supabase.sql).')
              : errorCarga}
          </p>
        )}
        <Link href="/configuracion" className="text-sm text-accent dark:text-dark-accent underline">
          {t('Volver')}
        </Link>
      </main>
    );
  }

  const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/stock-publico/${negocio.token_stock_publico}`;
  const linkJson = enlaceJson ? `${typeof window !== 'undefined' ? window.location.origin : ''}/stock-publico/${enlaceJson.token_stock_json}/json` : '';
  const linkMayorista =
    mayoristaDisponible && negocio.token_stock_publico_mayorista
      ? `${typeof window !== 'undefined' ? window.location.origin : ''}/stock-publico-mayorista/${negocio.token_stock_publico_mayorista}`
      : '';

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/configuracion" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Stock público')}</span>
      </header>

      <p className="text-xs text-muted dark:text-dark-text-secondary -mt-2">
        {t('Un enlace que le podés mandar a cualquier cliente para que vea, sin necesidad de cuenta, qué equipos tenés disponibles en este momento, con foto y un botón para consultarte por WhatsApp. Se actualiza solo, en tiempo real. El IMEI y el costo nunca se muestran; el precio es opcional, vos decidís.')}
      </p>

      <div className="rounded-2xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border shadow-card p-4 flex flex-col gap-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-sm font-medium">{t('Enlace activo')}</span>
          <input
            type="checkbox"
            checked={negocio.stock_publico_activo}
            disabled={guardando}
            onChange={toggleActivo}
            className="h-5 w-9 accent-ink"
          />
        </label>

        {negocio.stock_publico_activo && (
          <>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm font-medium">{t('Mostrar el precio')}</span>
              <input
                type="checkbox"
                checked={negocio.stock_publico_mostrar_precio}
                disabled={guardando}
                onChange={toggleMostrarPrecio}
                className="h-5 w-9 accent-ink"
              />
            </label>
            <p className="text-xs text-muted dark:text-dark-text-secondary -mt-2">
              {t('Si lo activás, cada equipo del catálogo público muestra su precio de venta. Por defecto está apagado.')}
            </p>

            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted dark:text-dark-text-secondary break-all bg-canvas dark:bg-dark-bg rounded-lg px-3 py-2 font-mono">
                {link}
              </p>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(link);
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 2000);
                }}
                className="self-start rounded-lg border border-border dark:border-dark-border px-3 py-2 text-xs font-medium"
              >
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden="true" className="[&_svg]:h-3.5 [&_svg]:w-3.5 inline-flex shrink-0">
                    {ICONOS[copiado ? 'check' : 'enlace']}
                  </span>
                  {copiado ? t('Link copiado') : t('Copiar link')}
                </span>
              </button>
            </div>
          </>
        )}
      </div>

      <Link
        href="/configuracion/stock-publico/listas"
        className="self-start rounded-xl border border-border dark:border-dark-border px-3 py-2 text-xs font-medium text-accent dark:text-dark-accent underline"
      >
        {t('Armar listas (elegir qué modelos van en cada una)')}
      </Link>

      {mayoristaDisponible === false ? (
        <p className="text-xs text-bad bg-bad/10 rounded-lg px-3 py-2">
          {t('Para usar la lista mayorista falta correr la migración SQL (stock_publico_mayorista_supabase.sql).')}
        </p>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border shadow-card p-4 flex flex-col gap-3">
          <p className="text-sm font-medium">{t('Lista mayorista')}</p>
          <p className="text-xs text-muted dark:text-dark-text-secondary -mt-2">
            {t('Un enlace aparte para mayoristas, con los modelos que elijas en "Armar listas". Igual que el de arriba, nunca muestra más de 5 unidades disponibles aunque tengas más en stock.')}
          </p>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-sm font-medium">{t('Enlace activo')}</span>
            <input
              type="checkbox"
              checked={negocio.stock_publico_mayorista_activo ?? false}
              disabled={guardandoMayorista}
              onChange={toggleActivoMayorista}
              className="h-5 w-9 accent-ink"
            />
          </label>
          {negocio.stock_publico_mayorista_activo && linkMayorista && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted dark:text-dark-text-secondary break-all bg-canvas dark:bg-dark-bg rounded-lg px-3 py-2 font-mono">
                {linkMayorista}
              </p>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(linkMayorista);
                  setCopiadoMayorista(true);
                  setTimeout(() => setCopiadoMayorista(false), 2000);
                }}
                className="self-start rounded-lg border border-border dark:border-dark-border px-3 py-2 text-xs font-medium"
              >
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden="true" className="[&_svg]:h-3.5 [&_svg]:w-3.5 inline-flex shrink-0">
                    {ICONOS[copiadoMayorista ? 'check' : 'enlace']}
                  </span>
                  {copiadoMayorista ? t('Link copiado') : t('Copiar link')}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border shadow-card p-4 flex flex-col gap-3">
        <p className="text-sm font-medium">{t('Enlace para otra app (datos en JSON)')}</p>
        <p className="text-xs text-muted dark:text-dark-text-secondary">
          {t('Un enlace aparte para que otra aplicación lea tu stock en vivo. Trae modelo, capacidad, color, estado, batería, cantidad y precio; no trae costos, IMEI ni datos de clientes. No se lo des a tus clientes: ese es el enlace de arriba.')}
        </p>
        {jsonDisponible === false ? (
          <p className="text-xs text-bad bg-bad/10 rounded-lg px-3 py-2">
            {t('Para usar este enlace falta correr la migración SQL (stock_publico_json_supabase.sql).')}
          </p>
        ) : enlaceJson ? (
          <>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm font-medium">{t('Enlace activo')}</span>
              <input type="checkbox" checked={enlaceJson.stock_json_activo} disabled={guardandoJson} onChange={toggleJson} className="h-5 w-9 accent-ink" />
            </label>
            {enlaceJson.stock_json_activo && (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-muted dark:text-dark-text-secondary break-all bg-canvas dark:bg-dark-bg rounded-lg px-3 py-2 font-mono">{linkJson}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(linkJson);
                      setCopiadoJson(true);
                      setTimeout(() => setCopiadoJson(false), 2000);
                    }}
                    className="rounded-lg border border-border dark:border-dark-border px-3 py-2 text-xs font-medium"
                  >
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="[&_svg]:h-3.5 [&_svg]:w-3.5 inline-flex shrink-0">
                        {ICONOS[copiadoJson ? 'check' : 'enlace']}
                      </span>
                      {copiadoJson ? t('Link copiado') : t('Copiar link')}
                    </span>
                  </button>
                  <button
                    onClick={regenerarJson}
                    disabled={guardandoJson}
                    className="rounded-lg border border-bad/30 text-bad px-3 py-2 text-xs font-medium disabled:opacity-50"
                  >
                    {t('Generar enlace nuevo')}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-muted dark:text-dark-text-secondary">{t('Cargando...')}</p>
        )}
      </div>

      <p className="text-xs text-muted dark:text-dark-text-secondary">
        {t('Por defecto se muestran todos los equipos "en stock". Para ocultar uno puntual (ej. uno reservado), entrá a su ficha en Stock y destildá "Mostrar en el stock público".')}
      </p>
    </main>
  );
}
