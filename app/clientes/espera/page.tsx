'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { useActor } from '../../lib/actor';
import { tienePermiso } from '../../lib/permisos';
import { armarLinkWhatsApp, mensajeListaEspera } from '../../lib/whatsapp';
import { eliminarDeListaEspera, marcarEsperaResuelta, obtenerListaEspera, type EsperaCliente } from '../../lib/listaEspera';
import { Boton } from '../../Boton';
import { useT } from '../../lib/idioma';
import ModalEspera from './ModalEspera';

export default function ListaEspera() {
  const supabase = crearClienteNavegador();
  const actor = useActor();
  const t = useT();
  const puedeEliminar = tienePermiso(actor, 'eliminar');

  const [items, setItems] = useState<EsperaCliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalNuevo, setModalNuevo] = useState(false);
  const [verResueltos, setVerResueltos] = useState(false);

  const cargar = async () => {
    setLoading(true);
    setItems(await obtenerListaEspera(supabase));
    setLoading(false);
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const esperando = useMemo(() => items.filter((i) => !i.resuelto), [items]);
  const resueltos = useMemo(() => items.filter((i) => i.resuelto), [items]);

  const alternarResuelto = async (item: EsperaCliente) => {
    const resultado = await marcarEsperaResuelta(supabase, item, !item.resuelto);
    if ('error' in resultado) {
      alert(resultado.error);
      return;
    }
    cargar();
  };

  const eliminar = async (item: EsperaCliente) => {
    if (!confirm(`${t('¿Eliminar a')} ${item.nombre} ${t('de la lista de espera?')}`)) return;
    const resultado = await eliminarDeListaEspera(supabase, item);
    if ('error' in resultado) {
      alert(resultado.error);
      return;
    }
    cargar();
  };

  const Fila = ({ item }: { item: EsperaCliente }) => (
    <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex flex-col gap-1.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{item.nombre}</p>
          <p className="text-sm text-muted dark:text-dark-text-secondary">{item.que_espera}</p>
          {item.nota && <p className="text-xs text-muted dark:text-dark-text-secondary mt-0.5">{item.nota}</p>}
          <p className="text-[11px] text-muted dark:text-dark-text-secondary mt-1">
            {new Date(item.created_at).toLocaleDateString('es-AR')}
            {item.registrado_por_nombre ? ` · ${item.registrado_por_nombre}` : ''}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-1">
        {item.telefono && (
          <a
            href={armarLinkWhatsApp(item.telefono, mensajeListaEspera(item.nombre, item.que_espera, t))}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-border dark:border-dark-border px-3 py-1.5 text-xs font-medium"
          >
            💬 {t('Avisar por WhatsApp')}
          </a>
        )}
        <button onClick={() => alternarResuelto(item)} className="rounded-lg border border-border dark:border-dark-border px-3 py-1.5 text-xs font-medium">
          {item.resuelto ? t('Reabrir') : t('Marcar resuelto')}
        </button>
        {puedeEliminar && (
          <button onClick={() => eliminar(item)} className="rounded-lg border border-bad/30 text-bad px-3 py-1.5 text-xs font-medium">
            {t('Eliminar')}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4 max-w-3xl mx-auto w-full">
      <header className="flex items-center gap-3">
        <Link href="/clientes" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Lista de espera')}</span>
      </header>

      <p className="text-xs text-muted dark:text-dark-text-secondary">
        {t('Clientes que todavía no compraron pero están esperando algo puntual (un modelo que no hay en stock, que baje el dólar...), para no perderlos de vista y avisarles cuando se resuelva.')}
      </p>

      <Boton variante="primario" tamano="md" onClick={() => setModalNuevo(true)} className="self-start">
        + {t('Agregar a la lista de espera')}
      </Boton>

      {loading ? (
        <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('Cargando...')}</p>
      ) : esperando.length === 0 ? (
        <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('No hay nadie esperando por ahora.')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {esperando.map((i) => (
            <Fila key={i.id} item={i} />
          ))}
        </div>
      )}

      {resueltos.length > 0 && (
        <div className="flex flex-col gap-2 mt-2">
          <button onClick={() => setVerResueltos((v) => !v)} className="text-xs text-accent dark:text-dark-accent underline self-start">
            {verResueltos ? t('Ocultar resueltos') : `${t('Ver resueltos')} (${resueltos.length})`}
          </button>
          {verResueltos && (
            <div className="flex flex-col gap-2 opacity-70">
              {resueltos.map((i) => (
                <Fila key={i.id} item={i} />
              ))}
            </div>
          )}
        </div>
      )}

      {modalNuevo && (
        <ModalEspera
          onClose={() => setModalNuevo(false)}
          onGuardado={() => {
            setModalNuevo(false);
            cargar();
          }}
        />
      )}
    </main>
  );
}
