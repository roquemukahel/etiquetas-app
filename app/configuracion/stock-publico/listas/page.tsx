'use client';

// Armar las listas minorista/mayorista del catálogo público: en vez de ir
// equipo por equipo (ficha a ficha en Stock), acá se eligen de una los
// MODELOS/variantes que van a cada lista — un toggle por variante aplica
// a todas las unidades de ese grupo (modelo + capacidad + color + estado)
// de un saque. Pedido real: "uno puede elegir qué dispositivos colocar en
// una, en la otra o en ambas".
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../../../lib/supabase/client';
import { obtenerTodasLasFilas, porLotes } from '../../../lib/db';
import { compararModelosPorSalida } from '../../../lib/catalogosMarcas';
import { imagenColorDeModelo, imagenCualquieraDeModelo } from '../../../lib/coloresModelo';
import { formatearGB } from '../../../lib/almacenamiento';
import ToggleSwitch from '../../../ToggleSwitch';
import { useT } from '../../../lib/idioma';

type FilaDispositivo = {
  id: string;
  modelo: string | null;
  capacidad_gb: number | null;
  color: string | null;
  estado: string | null;
  mostrar_en_stock_publico: boolean;
  mostrar_en_stock_publico_mayorista: boolean | null;
};

type Grupo = {
  clave: string;
  modelo: string | null;
  capacidad_gb: number | null;
  color: string | null;
  estado: string | null;
  cantidad: number;
  ids: string[];
  minorista: boolean;
  mayorista: boolean;
};

export default function ArmarListasStockPublico() {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [filas, setFilas] = useState<FilaDispositivo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  // Set (no un string suelto) para que guardar un grupo no reactive por error
  // los switches de otro grupo que ya estaba guardando en paralelo.
  const [guardandoClaves, setGuardandoClaves] = useState<Set<string>>(new Set());

  const COLUMNAS = 'id, modelo, capacidad_gb, color, estado, mostrar_en_stock_publico, mostrar_en_stock_publico_mayorista';

  const cargar = async () => {
    setLoading(true);
    setErrorCarga(null);
    // Chequeo liviano aparte: obtenerTodasLasFilas() nunca devuelve el
    // error real (ver app/lib/db.ts) — dispara el aviso global de "datos
    // incompletos" en vez de explicar qué pasó. Acá interesa el mensaje
    // real (típicamente "la migración no se corrió todavía").
    const { error } = await supabase.from('dispositivos').select(COLUMNAS).eq('en_stock', true).limit(1);
    if (error) {
      setErrorCarga(error.message);
      setLoading(false);
      return;
    }
    const todas = await obtenerTodasLasFilas<FilaDispositivo>(supabase, 'dispositivos', COLUMNAS, [{ columna: 'modelo' }], (q) => q.eq('en_stock', true));
    setFilas(todas);
    setLoading(false);
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Grupo>();
    for (const f of filas) {
      const clave = `${f.modelo ?? ''}|${f.capacidad_gb ?? ''}|${f.color ?? ''}|${f.estado ?? ''}`;
      let g = mapa.get(clave);
      if (!g) {
        g = { clave, modelo: f.modelo, capacidad_gb: f.capacidad_gb, color: f.color, estado: f.estado, cantidad: 0, ids: [], minorista: true, mayorista: true };
        mapa.set(clave, g);
      }
      g.cantidad += 1;
      g.ids.push(f.id);
      // "Marcado" solo si TODAS las unidades del grupo lo están — si están
      // mezcladas, se muestra como apagado (clickear prende todas parejo).
      if (!(f.mostrar_en_stock_publico ?? true)) g.minorista = false;
      if (!(f.mostrar_en_stock_publico_mayorista ?? false)) g.mayorista = false;
    }
    const q = busqueda.trim().toLowerCase();
    return Array.from(mapa.values())
      .filter((g) => !q || (g.modelo ?? '').toLowerCase().includes(q))
      .sort((a, b) => compararModelosPorSalida(a.modelo ?? '', b.modelo ?? '') || (a.capacidad_gb ?? 0) - (b.capacidad_gb ?? 0) || (a.color ?? '').localeCompare(b.color ?? ''));
  }, [filas, busqueda]);

  const alternar = async (g: Grupo, lista: 'minorista' | 'mayorista') => {
    const columna = lista === 'minorista' ? 'mostrar_en_stock_publico' : 'mostrar_en_stock_publico_mayorista';
    const nuevoValor = !g[lista];
    setGuardandoClaves((prev) => new Set(prev).add(g.clave));
    const { error } = await porLotes(g.ids, (lote) => supabase.from('dispositivos').update({ [columna]: nuevoValor }).in('id', lote));
    setGuardandoClaves((prev) => {
      const siguiente = new Set(prev);
      siguiente.delete(g.clave);
      return siguiente;
    });
    if (error) {
      alert(t('No pudimos guardar:') + ' ' + error.message);
      return;
    }
    setFilas((prev) => prev.map((f) => (g.ids.includes(f.id) ? { ...f, [columna]: nuevoValor } : f)));
  };

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/configuracion/stock-publico" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Armar listas de stock público')}</span>
      </header>

      <p className="text-xs text-muted dark:text-dark-text-secondary -mt-2">
        {t(
          'Elegí qué modelos aparecen en la lista minorista y cuáles en la mayorista (podés poner el mismo en las dos). La cantidad real nunca se muestra: en ambas listas se ve como máximo 5 unidades disponibles, aunque tengas más.'
        )}
      </p>

      <input
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder={t('Buscar modelo...')}
        className="w-full max-w-sm bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
      />

      {loading ? (
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('Cargando...')}</p>
      ) : errorCarga ? (
        <p className="text-xs text-bad bg-bad/10 rounded-lg px-3 py-2 max-w-sm break-words">
          {errorCarga.includes('column') || errorCarga.includes('does not exist')
            ? t('Parece que falta correr la migración SQL (stock_publico_mayorista_supabase.sql).')
            : errorCarga}
        </p>
      ) : grupos.length === 0 ? (
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('No hay equipos en stock.')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="hidden sm:grid grid-cols-[1fr_auto_auto] gap-4 px-3 text-[11px] font-medium text-muted dark:text-dark-text-secondary">
            <span>{t('Modelo')}</span>
            <span className="w-20 text-center">{t('Minorista')}</span>
            <span className="w-20 text-center">{t('Mayorista')}</span>
          </div>
          {grupos.map((g) => {
            const detalle = [g.capacidad_gb ? formatearGB(g.capacidad_gb) : null, g.color].filter(Boolean).join(' · ');
            return (
              <div
                key={g.clave}
                className="rounded-xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border shadow-card px-3 py-2.5 grid grid-cols-[1fr_auto_auto] items-center gap-4"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagenColorDeModelo(g.modelo, g.color) || imagenCualquieraDeModelo(g.modelo) || undefined}
                    alt=""
                    className="h-9 w-9 rounded-lg object-cover shrink-0 border border-border dark:border-dark-border bg-canvas dark:bg-dark-bg"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{g.modelo || t('Otro')}</p>
                    <p className="text-xs text-muted dark:text-dark-text-secondary truncate">
                      {detalle || '—'} · {g.cantidad} {g.cantidad === 1 ? t('unidad') : t('unidades')}
                    </p>
                  </div>
                </div>
                <div className="w-20 flex justify-center">
                  <ToggleSwitch checked={g.minorista} disabled={guardandoClaves.has(g.clave)} onChange={() => alternar(g, 'minorista')} />
                </div>
                <div className="w-20 flex justify-center">
                  <ToggleSwitch checked={g.mayorista} disabled={guardandoClaves.has(g.clave)} onChange={() => alternar(g, 'mayorista')} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
