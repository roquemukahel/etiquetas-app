'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { asegurarModelo, normalizarNombreModelo, sugerirCarpetas } from '../../lib/modelos';
import { asegurarProveedor } from '../../lib/proveedores';
import { obtenerCategorias, type Categoria } from '../../lib/categorias';
import { etiquetaCategoria } from '../../lib/subcategorias';
import { obtenerSucursales, type Sucursal } from '../../lib/sucursales';
import { useSucursalActual } from '../../lib/sucursal';
import { limpiarImei } from '../../lib/imei';
import { getActor, useActor, MENSAJE_ACTOR_REQUERIDO } from '../../lib/actor';
import { tienePermiso } from '../../lib/permisos';
import { planesActivos, valorCuota, etiquetaCuotas } from '../../lib/cuotas';
import { simboloMoneda } from '../../lib/monedas';
import { sanitizarDecimal, formatearMonto } from '../../lib/numeros';
import { precioSugerido } from '../../lib/margenSugerido';
import SelectorColorAuto from '../../SelectorColorAuto';
import SelectorEstadoDispositivo from '../../SelectorEstadoDispositivo';
import SelectorFinanciacion from '../../SelectorFinanciacion';
import AvisoCanje from '../../AvisoCanje';
import AvisoStandby from '../../AvisoStandby';
import AvisoCompra from '../../AvisoCompra';
import AvisoServicioTecnico from '../../AvisoServicioTecnico';
import { reparacionesAbiertasConImei, propias, textoDeOrdenes, equipoDeOrigen, reutilizarEquipoDeOrigen, cerrarReparacionesAlPasarAlStock } from '../../lib/servicioEnStock';
import { useCoincidenciasStandby } from '../../lib/useCoincidenciasStandby';
import { useCoincidenciasCompra } from '../../lib/useCoincidenciasCompra';
import { SelectorFotosNuevas } from '../../FotosDispositivo';
import { guardarFotos, type FotoPreparada } from '../../lib/fotosDispositivo';
import { useCoincidenciasCanje } from '../../lib/useCoincidenciasCanje';
import { hayCanjeConEseImei } from '../../lib/canje';
import { guiaDeFormulario } from '../../lib/financiacionGuia';
import { soportaMigracion } from '../../lib/migraciones';
import { useT } from '../../lib/idioma';
import { compararModelosPorSalida } from '../../lib/catalogosMarcas';
import { OPCIONES_ALMACENAMIENTO, formatearGB } from '../../lib/almacenamiento';

const STORAGE_OPTIONS = OPCIONES_ALMACENAMIENTO;

export default function NuevoDispositivo() {
  const router = useRouter();
  const supabase = crearClienteNavegador();
  const actorActual = useActor();
  const t = useT();
  const puedeAgregarStock = tienePermiso(actorActual, 'agregar_stock');
  // El costo es información sensible: solo con el permiso "ver costos y márgenes".
  const puedeVerCostos = tienePermiso(actorActual, 'ver_costos');
  const sucursalActual = useSucursalActual();

  const [carpetas, setCarpetas] = useState<string[]>([]);
  const [proveedores, setProveedores] = useState<string[]>([]);
  const [interesCuotas, setInteresCuotas] = useState<Record<string, number> | null>(null);
  const [monedaCodigo, setMonedaCodigo] = useState('ARS');
  // Margen sugerido (%) al cargar stock, si el negocio lo configuró en Configuración > Financiación.
  const [margenSugerido, setMargenSugerido] = useState<number | null>(null);
  const [categoriasDispositivo, setCategoriasDispositivo] = useState<Categoria[]>([]);
  const [categoriaId, setCategoriaId] = useState('');
  // A qué sucursal se va a guardar este dispositivo — visible y editable acá
  // mismo, en vez de tomarla en silencio de lo que esté elegido en el panel
  // de arriba. Si el panel está en "Todas las sucursales" (sucursalActual.id
  // null), antes esto guardaba el dispositivo SIN sucursal para siempre (no
  // hay forma de asignársela después) — ahora nunca se deja en blanco si el
  // negocio tiene sucursales: cae en la primera de la lista como default,
  // pero queda un selector para cambiarla antes de guardar.
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [sucursalElegida, setSucursalElegida] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const lista = await obtenerSucursales(supabase, false);
        setSucursales(lista);
        setSucursalElegida(sucursalActual.id ?? lista[0]?.id ?? '');
      } catch {
        // Tabla sucursales todavía no existe en este negocio.
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('modelos_stock').select('nombre').order('nombre');
      setCarpetas((data ?? []).map((m) => m.nombre).sort(compararModelosPorSalida));
    })();
    (async () => {
      const { data } = await supabase.from('proveedores').select('nombre').order('nombre');
      setProveedores((data ?? []).map((p) => p.nombre));
    })();
    (async () => {
      try {
        const data = await obtenerCategorias(supabase, false);
        const deDispositivo = data.filter((c) => c.perfil_default === 'dispositivo');
        setCategoriasDispositivo(deDispositivo);
        // Default razonable: "Celulares" (la migrada) si existe, si no la
        // primera de perfil dispositivo — mismo criterio que el default de
        // "Accesorios" en el formulario de Productos (app/stock/page.tsx).
        const sugerida = deDispositivo.find((c) => c.nombre.toLowerCase() === 'celulares') ?? deDispositivo[0];
        if (sugerida) setCategoriaId(sugerida.id);
      } catch {
        // Tabla stock_categorias todavía no existe en este negocio (no se
        // corrió la migración) — el formulario sigue funcionando igual que
        // antes, simplemente sin selector de categoría.
      }
    })();
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: perfil } = await supabase.from('perfiles').select('negocio_id, negocios ( interes_cuotas, moneda )').eq('id', user.id).single();
      setInteresCuotas((perfil as any)?.negocios?.interes_cuotas ?? null);
      const cod = (perfil as any)?.negocios?.moneda;
      if (cod) setMonedaCodigo(cod);
      const negId = (perfil as any)?.negocio_id;
      if (negId) {
        // Select aparte (no junto al de arriba): si el negocio no corrió
        // margen_sugerido_supabase.sql todavía, esta columna no existe y no
        // queremos que ese error tire abajo interés/moneda también.
        const { data: marg, error: errorMarg } = await supabase.from('negocios').select('margen_sugerido_pct').eq('id', negId).maybeSingle();
        if (!errorMarg) {
          const margen = Number((marg as any)?.margen_sugerido_pct);
          setMargenSugerido(Number.isFinite(margen) && margen > 0 ? margen : null);
        }
      }
    })();
  }, []);

  const [modelo, setModelo] = useState('');
  const [capacidad, setCapacidad] = useState<number | null>(null);
  const [imei, setImei] = useState('');
  const [bateria, setBateria] = useState('');
  const [color, setColor] = useState('');
  const [precio, setPrecio] = useState('');
  const [costo, setCosto] = useState('');
  // Precio de lista y guía de cuotas: solo si el negocio corrió financiacion_guia_cartera_supabase.sql.
  const [conGuia, setConGuia] = useState(false);
  const [precioLista, setPrecioLista] = useState('');
  const [guia, setGuia] = useState('');
  useEffect(() => {
    soportaMigracion(supabase, 'guiaFinanciacion').then(setConGuia);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [proveedor, setProveedor] = useState('');
  // Fotos reales del equipo (opcionales): se suben después de crearlo. Solo si corrió dispositivo_fotos_supabase.sql.
  const [conFotos, setConFotos] = useState(false);
  const [fotosNuevas, setFotosNuevas] = useState<FotoPreparada[]>([]);
  useEffect(() => {
    soportaMigracion(supabase, 'fotosDispositivo').then(setConFotos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [detalles, setDetalles] = useState('');
  const [estado, setEstado] = useState('usado');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Si se llega desde una carpeta ("+ Agregar" en Stock), el modelo viene
  // pre-cargado por la URL (?modelo=iPhone 11) para que aparezca directo el
  // selector de colores correspondiente. Se lee de window para no depender de
  // useSearchParams (evita tener que envolver en Suspense).
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('modelo');
    if (m) setModelo(m);
  }, []);

  const puedeGuardar = modelo.trim().length > 0 && puedeAgregarStock;
  // Si el equipo que se carga a mano ya está en Plan Canje, se avisa para que se agregue desde ahí.
  const coincidenciasCanje = useCoincidenciasCanje(supabase, imei, modelo);
  // Igual con Standby: si ya está esperando ahí, se avisa para pasarlo al Stock desde ahí.
  const coincidenciasStandby = useCoincidenciasStandby(supabase, imei, modelo);
  // Igual con Compras: si ya está comprado y pendiente de ingresar, se avisa para hacerlo desde ahí.
  const coincidenciasCompra = useCoincidenciasCompra(supabase, imei, modelo);

  const handleGuardar = async () => {
    if (!puedeGuardar) return;
    const actor = getActor();
    if (!actor) {
      setError(t(MENSAJE_ACTOR_REQUERIDO));
      return;
    }
    const imeiLimpio = limpiarImei(imei);
    const enStandbyConEseImei = hayCanjeConEseImei(coincidenciasStandby.porImei, imei);
    // Si el IMEI es el de una orden abierta en Servicio Técnico: de un equipo propio se pregunta si ya fue reparado
    // (si sí, entra al Stock y la orden se cierra); de un cliente solo se avisa, esa orden nunca se cierra desde acá.
    const enServicio = imeiLimpio ? await reparacionesAbiertasConImei(supabase, imeiLimpio) : [];
    const ordenesPropias = propias(enServicio);
    const ordenesDeClientes = enServicio.filter((o) => o.cliente_id);
    if (ordenesPropias.length > 0) {
      if (
        !confirm(
          `${t('Este dispositivo se encuentra en Servicio Técnico')} (${textoDeOrdenes(ordenesPropias)}). ${t('¿Ya fue reparado? ¿Agregarlo al Stock? Si aceptás, se agrega al Stock y esa orden se cierra en Servicio Técnico.')}`
        )
      )
        return;
    } else if (ordenesDeClientes.length > 0) {
      if (!confirm(`${t('Este dispositivo se encuentra en Servicio Técnico')} (${textoDeOrdenes(ordenesDeClientes)}). ${t('Es el equipo de un cliente que está en reparación.')} ${t('¿Agregarlo igual?')}`)) return;
    }
    // El equipo de origen de esa orden es el mismo que vuelve: no cuenta como duplicado.
    const origenId = ordenesPropias.length > 0 ? await equipoDeOrigen(supabase, ordenesPropias) : null;
    // Si está en Standby se pregunta eso (más abajo) en vez del aviso genérico de IMEI repetido.
    if (imeiLimpio && !enStandbyConEseImei) {
      let busquedaDuplicado = supabase.from('dispositivos').select('id').eq('imei', imeiLimpio).limit(1);
      if (origenId) busquedaDuplicado = busquedaDuplicado.neq('id', origenId);
      const { data: existente } = await busquedaDuplicado.maybeSingle();
      if (existente && !confirm(`${t('Ya hay un dispositivo en Stock con el IMEI')} ${imeiLimpio}. ${t('¿Agregarlo igual?')}`)) return;
    }
    if (hayCanjeConEseImei(coincidenciasCanje.porImei, imei) && !confirm(t('Este dispositivo está en Plan Canje. Si lo cargás acá queda duplicado en el Stock. ¿Cargarlo igual?'))) return;
    if (enStandbyConEseImei && !confirm(t('Este dispositivo está en Standby. Si lo cargás acá queda duplicado en el Stock. ¿Cargarlo igual?'))) return;
    if (hayCanjeConEseImei(coincidenciasCompra.porImei, imei) && !confirm(t('Este dispositivo está en Compras, pendiente de ingresar. Si lo cargás acá queda duplicado en el Stock. ¿Cargarlo igual?'))) return;
    setGuardando(true);
    setError(null);

    const modeloNormalizado = normalizarNombreModelo(modelo.trim());
    const proveedorId = await asegurarProveedor(supabase, proveedor);
    const campos = {
      modelo: modeloNormalizado,
      capacidad_gb: capacidad,
      imei: imeiLimpio,
      salud_bateria: bateria ? Number(bateria) : null,
      color: color.trim() || null,
      precio: precio ? Number(precio) : null,
      costo: costo ? Number(costo) : null,
      proveedor: proveedor.trim() || null,
      proveedor_id: proveedorId,
      detalles: detalles.trim() || null,
      estado,
      ...(conGuia ? { precio_lista: precioLista ? Number(precioLista) : null, financiacion_max_cuotas: guiaDeFormulario(guia) } : {}),
      ...(categoriaId ? { categoria_id: categoriaId } : {}),
      ...(sucursalElegida ? { sucursal_id: sucursalElegida } : {}),
      en_stock: true,
    };
    // Si la orden de Servicio Técnico salió de un equipo que ya existe, vuelve ese mismo equipo (no se crea un duplicado).
    let creadoId: string | null = null;
    if (ordenesPropias.length > 0) {
      const reutilizado = await reutilizarEquipoDeOrigen(supabase, ordenesPropias);
      if (reutilizado.error) {
        setError(`${t('No pudimos guardar el dispositivo:')} ` + reutilizado.error);
        setGuardando(false);
        return;
      }
      if (reutilizado.usado && reutilizado.id) {
        const { error: errorActualizar } = await supabase.from('dispositivos').update(campos).eq('id', reutilizado.id);
        if (errorActualizar) {
          setError(`${t('No pudimos guardar el dispositivo:')} ` + errorActualizar.message);
          setGuardando(false);
          return;
        }
        creadoId = reutilizado.id;
      }
    }
    if (!creadoId) {
      const { data: creado, error: insertError } = await supabase
        .from('dispositivos')
        .insert({ ...campos, agregado_por_nombre: actor?.nombre ?? null, agregado_por_foto_url: actor?.fotoUrl ?? null })
        .select('id')
        .single();
      if (insertError) {
        setError(`${t('No pudimos guardar el dispositivo:')} ` + insertError.message);
        setGuardando(false);
        return;
      }
      creadoId = (creado as { id: string } | null)?.id ?? null;
    }

    await asegurarModelo(supabase, modeloNormalizado);

    // El equipo ya está en el Stock: la orden de Servicio Técnico se cierra (el historial queda guardado).
    if (ordenesPropias.length > 0) {
      const cierre = await cerrarReparacionesAlPasarAlStock(supabase, ordenesPropias);
      if (cierre.error) alert(`${t('El equipo se agregó al Stock, pero no pudimos cerrar la orden de Servicio Técnico:')} ${cierre.error}`);
    }

    // El equipo ya está cargado: si las fotos no se pueden guardar no se deshace nada, se avisa.
    if (conFotos && creadoId && fotosNuevas.length > 0) {
      const { error: errorFotos } = await guardarFotos(supabase, creadoId, fotosNuevas, 0);
      if (errorFotos) alert(`${t('El equipo se cargó bien, pero no pudimos guardar las fotos:')} ${errorFotos}`);
    }

    router.push('/stock');
    router.refresh();
  };

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/stock" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Cargar dispositivo')}</span>
      </header>

      {error && <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{error}</p>}
      {!puedeAgregarStock && (
        <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{t('No tenés permiso para agregar dispositivos al stock.')}</p>
      )}

      <div className="flex flex-col gap-3">
        {sucursales.length > 1 && (
          <div>
            <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Se va a guardar en la sucursal')}</label>
            <select
              value={sucursalElegida}
              onChange={(e) => setSucursalElegida(e.target.value)}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
            >
              {sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
        )}
        {categoriasDispositivo.length > 1 && (
          <div>
            <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Categoría')}</label>
            <select
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
            >
              {categoriasDispositivo.map((c) => (
                <option key={c.id} value={c.id}>
                  {etiquetaCategoria(c.id, categoriasDispositivo)}
                </option>
              ))}
            </select>
          </div>
        )}
        <Campo label={t('Modelo (carpeta)')} valor={modelo} onChange={setModelo} placeholder="iPhone 13" listaId="carpetas-stock" />
        <datalist id="carpetas-stock">
          {carpetas.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {sugerirCarpetas(modelo, carpetas).length > 0 && (
          <div className="-mt-1 rounded-lg bg-warn/10 border border-warn/30 px-3 py-2 flex flex-col gap-1.5">
            <p className="text-xs text-ink dark:text-dark-text">
              {t('Ya existe una carpeta parecida. Para no crear una repetida, ¿usás una de estas?')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {sugerirCarpetas(modelo, carpetas).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setModelo(c)}
                  className="rounded-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border px-3 py-1 text-xs font-medium"
                >
                  {t('Usar')} «{c}»
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Almacenamiento')}</label>
          <div className="flex gap-2">
            {STORAGE_OPTIONS.map((gb) => (
              <button
                key={gb}
                type="button"
                onClick={() => setCapacidad(gb)}
                className={`flex-1 rounded-xl py-2 text-sm font-medium ${
                  capacidad === gb ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
                }`}
              >
                {formatearGB(gb, true)}
              </button>
            ))}
          </div>
        </div>

        <Campo label="IMEI" valor={imei} onChange={setImei} mono />
        <AvisoCanje
          supabase={supabase}
          porImei={coincidenciasCanje.porImei}
          porModelo={coincidenciasCanje.porModelo}
          sucursalId={sucursalElegida || null}
          onAgregado={() => {
            router.push('/stock');
            router.refresh();
          }}
        />
        <AvisoServicioTecnico supabase={supabase} imei={imei} />
        <AvisoStandby
          supabase={supabase}
          porImei={coincidenciasStandby.porImei}
          porModelo={coincidenciasStandby.porModelo}
          onAgregado={() => {
            router.push('/stock');
            router.refresh();
          }}
        />
        <AvisoCompra porImei={coincidenciasCompra.porImei} porModelo={coincidenciasCompra.porModelo} />
        <Campo label={t('Salud de batería (%)')} valor={bateria} onChange={setBateria} numerico />
        <SelectorColorAuto label={t('Color')} modelo={modelo} value={color} onChange={setColor} />
        <Campo label={t('Precio')} valor={precio} onChange={setPrecio} numerico />
        {(() => {
          const planes = planesActivos(interesCuotas);
          const base = Number(precio);
          if (!planes.length || !base) return null;
          const mon = simboloMoneda(monedaCodigo);
          return (
            <div className="rounded-xl bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border px-4 py-3 text-xs text-muted dark:text-dark-text-secondary flex flex-col gap-1">
              <span className="font-medium text-ink dark:text-dark-text">{t('Precio en cuotas (según tu financiación):')}</span>
              {planes.map((p) => (
                <span key={p.cuotas}>
                  {t(etiquetaCuotas(p.cuotas))} {t('de')} {mon}
                  {formatearMonto(valorCuota(base, p.cuotas, p.interes))} · {t('total')} {mon}
                  {formatearMonto(base * (1 + p.interes / 100))}
                </span>
              ))}
            </div>
          );
        })()}
        {conGuia && (
          <>
            <Campo label={t('Precio de lista (financiación)')} valor={precioLista} onChange={setPrecioLista} numerico />
            <SelectorFinanciacion label={t('Financiación')} value={guia} onChange={setGuia} heredado={null} />
          </>
        )}
        {puedeVerCostos && <Campo label={t('Costo (lo que le pagaste al proveedor, opcional)')} valor={costo} onChange={setCosto} numerico />}
        {(() => {
          // Sugerencia de precio con margen sobre el costo (Configuración >
          // Financiación). Solo aparece si el negocio configuró un margen, ya
          // se ve el costo, y todavía no se escribió un precio a mano — así
          // nunca pisa un precio que el vendedor ya puso.
          if (!puedeVerCostos || precio.trim() !== '') return null;
          const sugerido = precioSugerido(Number(costo), margenSugerido);
          if (sugerido == null) return null;
          const mon = simboloMoneda(monedaCodigo);
          return (
            <div className="rounded-xl bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border px-4 py-3 text-xs text-muted dark:text-dark-text-secondary flex items-center justify-between gap-3">
              <span>
                {t('Precio sugerido')} ({margenSugerido}% {t('de margen')}): <strong className="text-ink dark:text-dark-text">{mon}{formatearMonto(sugerido)}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPrecio(String(Math.round(sugerido * 100) / 100))}
                className="shrink-0 rounded-lg bg-accent dark:bg-dark-accent text-white px-3 py-1.5 text-xs font-medium"
              >
                {t('Usar')}
              </button>
            </div>
          );
        })()}
        <Campo label={t('Proveedor (opcional)')} valor={proveedor} onChange={setProveedor} listaId="proveedores-stock" />
        <datalist id="proveedores-stock">
          {proveedores.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>

        <div>
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">
            {t('Detalles del equipo (opcional)')}
          </label>
          <textarea
            value={detalles}
            onChange={(e) => setDetalles(e.target.value)}
            rows={2}
            placeholder={t('Ej. módulo con detalle, carcasa con un rayón, no anda el flash…')}
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
          />
        </div>

        {conFotos && <SelectorFotosNuevas fotos={fotosNuevas} onChange={setFotosNuevas} />}

        <SelectorEstadoDispositivo value={estado} onChange={setEstado} />
      </div>

      <button
        disabled={!puedeGuardar || guardando}
        onClick={handleGuardar}
        className="mt-auto w-full rounded-2xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-4 text-center text-base font-medium text-white disabled:opacity-40"
      >
        {guardando ? t('Guardando...') : t('Agregar al stock')}
      </button>
    </main>
  );
}

function Campo({
  label,
  valor,
  onChange,
  mono,
  numerico,
  placeholder,
  listaId,
}: {
  label: string;
  valor: string;
  onChange: (v: string) => void;
  mono?: boolean;
  numerico?: boolean;
  placeholder?: string;
  listaId?: string;
}) {
  return (
    <div>
      <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{label}</label>
      <input
        value={valor}
        onChange={(e) => onChange(numerico ? sanitizarDecimal(e.target.value) : e.target.value)}
        placeholder={placeholder}
        list={listaId}
        inputMode={numerico ? 'decimal' : undefined}
        className={`w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm ${mono ? 'font-mono' : ''}`}
      />
    </div>
  );
}
