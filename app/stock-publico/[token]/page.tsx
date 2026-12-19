'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { ESLOGAN } from '../../lib/eslogan';
import { imagenColorDeModelo, imagenCualquieraDeModelo } from '../../lib/coloresModelo';
import { compararModelosPorSalida } from '../../lib/catalogosMarcas';
import { useT } from '../../lib/idioma';
import SelectorIdiomaFlotante from '../../SelectorIdiomaFlotante';
import { formatearGB } from '../../lib/almacenamiento';
import { simboloMoneda } from '../../lib/monedas';
import { formatearMonto } from '../../lib/numeros';
import { codigoLlamada } from '../../lib/paises';
import { armarLinkWhatsApp, mensajeConsultaStockPublico } from '../../lib/whatsapp';

type ModeloDisponible = {
  modelo: string | null;
  capacidad_gb: number | null;
  color: string | null;
  estado: string | null;
  salud_bateria: number | null;
  precio: number | string | null;
  cantidad: number;
  foto_url: string | null;
};

type StockPublico = {
  nombre: string;
  logo_url: string | null;
  telefono: string | null;
  pais: string | null;
  moneda: string | null;
  mostrar_precio: boolean;
  modelos: ModeloDisponible[];
};

export default function StockPublico() {
  const { token } = useParams<{ token: string }>();
  const t = useT();
  const supabase = crearClienteNavegador();
  const [datos, setDatos] = useState<StockPublico | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.rpc('stock_publico', { token });
      setDatos((data as StockPublico) ?? null);
      setLoading(false);
    })();
  }, [token]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas">
        <SelectorIdiomaFlotante />
        <p className="text-sm text-muted">{t('Cargando...')}</p>
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center bg-canvas">
        <SelectorIdiomaFlotante />
        <p className="text-2xl">🔍</p>
        <p className="text-sm text-muted">
          {t('No encontramos este stock. Puede que el link esté mal o que el local haya desactivado esta página.')}
        </p>
      </main>
    );
  }

  // Agrupa por nombre de modelo, para mostrar cada iPhone (o lo que sea)
  // como una sección con sus variantes de capacidad/color adentro — más
  // fácil de escanear que una lista plana.
  const porModelo = new Map<string, ModeloDisponible[]>();
  for (const m of datos.modelos) {
    const clave = m.modelo || t('Otro');
    if (!porModelo.has(clave)) porModelo.set(clave, []);
    porModelo.get(clave)!.push(m);
  }
  // El RPC trae los modelos en orden alfabético (order by t.modelo en el
  // SQL) — eso deja gama baja como "iPhone 7" o "iPhone 8 Plus" al final,
  // después de "iPhone 11/12/13...", porque como texto "7" ordena después
  // que "1". Se reordena acá por fecha real de salida (mismo criterio que
  // ya usa el resto de la app, ver catalogosMarcas.ts) en vez de tocar el
  // SQL, porque ese orden cronológico es un dato del catálogo de marcas de
  // esta app, no algo que la base de datos pueda saber.
  const modelosOrdenados = Array.from(porModelo.entries()).sort(([a], [b]) => compararModelosPorSalida(a, b));

  // bg-canvas/text-ink fijos (sin variantes dark:) en TODO este componente a
  // propósito: es una página PÚBLICA que ve cualquier cliente con el link, no
  // tiene por qué heredar el modo oscuro de la cuenta del negocio que la
  // generó. Eso era justo el bug reportado: si quien mira el link tiene una
  // sesión propia en modo oscuro, el texto (claro, pensado para fondo oscuro)
  // quedaba prácticamente invisible sobre las tarjetas blancas de acá.
  const moneda = simboloMoneda(datos.moneda);
  const codigoPais = codigoLlamada(datos.pais);

  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-10 gap-6 bg-canvas">
      <SelectorIdiomaFlotante />
      <div className="w-full max-w-2xl flex flex-col gap-6 text-ink">
        <div className="flex flex-col items-center gap-2 text-center rounded-3xl bg-gradient-to-b from-ink/5 to-transparent px-6 py-8">
          {datos.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={datos.logo_url} alt={datos.nombre} className="h-20 w-20 rounded-2xl object-contain bg-white border border-border shadow-card" />
          ) : (
            <span className="text-4xl">🏪</span>
          )}
          <p className="text-2xl font-display font-semibold">{datos.nombre}</p>
          <p className="text-sm text-muted">{t('Stock disponible en tiempo real')}</p>
          {datos.telefono && <p className="text-xs text-muted">📞 {datos.telefono}</p>}
        </div>

        {porModelo.size === 0 ? (
          <p className="text-sm text-muted text-center bg-white rounded-2xl border border-border shadow-card p-6">
            {t('No hay equipos disponibles en este momento.')}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {modelosOrdenados.map(([modelo, variantes]) => (
              <div key={modelo} className="rounded-2xl bg-white border border-border shadow-card p-4 flex flex-col gap-3">
                <p className="text-base font-semibold">{modelo}</p>
                <div className="flex flex-col gap-3">
                  {variantes.map((v, idx) => {
                    const detalle = [v.capacidad_gb ? formatearGB(v.capacidad_gb) : null, v.color].filter(Boolean).join(' · ');
                    const linkConsulta = datos.telefono
                      ? armarLinkWhatsApp(datos.telefono, mensajeConsultaStockPublico(datos.nombre, modelo, detalle), codigoPais)
                      : null;
                    return (
                      <div key={idx} className="flex items-center gap-3 border-t border-border first:border-t-0 pt-3 first:pt-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={v.foto_url || imagenColorDeModelo(v.modelo, v.color) || imagenCualquieraDeModelo(v.modelo) || undefined}
                          alt=""
                          loading="lazy"
                          className="h-16 w-16 rounded-xl object-cover shrink-0 border border-border bg-canvas"
                        />
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                          <p className="text-sm font-medium">{detalle || modelo}</p>
                          <div className="flex flex-wrap items-center gap-1">
                            {v.estado === 'sellado' && (
                              <span className="inline-block text-[10px] font-bold text-black bg-gradient-to-b from-amber-300 to-amber-500 border border-black/40 rounded-full px-2 py-0.5">
                                ✦ {t('SELLADO')}
                              </span>
                            )}
                            {v.salud_bateria != null && (
                              <span className="inline-block text-[10px] font-medium text-muted bg-canvas border border-border rounded-full px-2 py-0.5">
                                🔋 {v.salud_bateria}%
                              </span>
                            )}
                            <span className="text-xs font-medium text-good">
                              {v.cantidad} {v.cantidad === 1 ? t('disponible') : t('disponibles')}
                            </span>
                          </div>
                          {datos.mostrar_precio && v.precio != null && (
                            <p className="text-base font-display font-semibold">
                              {moneda}
                              {formatearMonto(Number(v.precio))}
                            </p>
                          )}
                          {linkConsulta && (
                            <a
                              href={linkConsulta}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="self-start mt-1 rounded-lg bg-good/10 text-good px-3 py-1.5 text-xs font-semibold"
                            >
                              💬 {t('Consultar por WhatsApp')}
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col items-center gap-0 leading-none opacity-70 mt-2">
          <div className="flex items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/qovento-icon.png" alt="" className="h-2.5 w-2.5 object-contain" />
            <span className="text-[8px] font-semibold text-muted tracking-wide">Qovento</span>
          </div>
          <p className="text-[7px] text-muted text-center max-w-xs leading-tight">{ESLOGAN}</p>
        </div>
      </div>
    </main>
  );
}
