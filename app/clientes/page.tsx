'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { crearClienteNavegador } from '../lib/supabase/client';
import { leerArchivoDatos, valorDe, descargarDatos, insertarEnTandas } from '../lib/csv';
import { obtenerTodasLasFilas, porLotes } from '../lib/db';
import { registrarAuditoria } from '../lib/auditoria';
import { eliminarEnBloque } from '../lib/eliminarEnBloque';
import { getActor, useActor } from '../lib/actor';
import { tienePermiso } from '../lib/permisos';
import { simboloMoneda } from '../lib/monedas';
import { ICONOS } from '../Iconos';
import { QoviState } from '../QoviState';
import { useT } from '../lib/idioma';
import FiltroLocalidad from '../FiltroLocalidad';
import { opcionesLocalidad, coincideLocalidad } from '../lib/localidades';
import { soportaMigracion } from '../lib/migraciones';
import { obtenerSucursales, type Sucursal } from '../lib/sucursales';
import { leerMoraSql } from '../lib/mora';
import { clientesQuePagaronEsteMes, obtenerCronograma } from '../lib/clienteCobroDatos';
import { coincideDatosCobro, diaDeCobro, FILTROS_VACIOS, SIN_SUCURSAL, yaCobroNoPago, type Cronograma, type FiltrosCliente } from '../lib/clienteCobro';
import FiltrosClientes, { EtiquetaCalidad, EtiquetaYaCobro, useFiltroSucursal } from '../FiltrosClientes';

type Cliente = {
  id: string;
  nombre: string;
  apellido: string | null;
  apodo: string | null;
  domicilio: string | null;
  localidad: string | null;
  email: string | null;
  telefono: string | null;
  dni: string | null;
  cta_cte_habilitada?: boolean | null;
  // Solo vienen si el negocio corrió financiacion_guia_cartera_supabase.sql / clientes_cobro_supabase.sql.
  sucursal_origen_id?: string | null;
  fuente_ingreso?: string | null;
  dia_cobro?: number | null;
  rango_pago?: string | null;
  calificacion?: string | null;
};

type SaldoCliente = { saldo: number; vencido: number; proximoVencimiento: string | null };

type CategoriaCtaReal = 'con_saldo' | 'vencido' | 'a_favor' | 'al_dia';
type FiltroCuentaCorriente = 'todos' | 'con_cta' | CategoriaCtaReal;

export default function Clientes() {
  const supabase = crearClienteNavegador();
  const actor = useActor();
  const t = useT();
  const puedeEliminar = tienePermiso(actor, 'eliminar');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [importando, setImportando] = useState(false);
  const [progresoImport, setProgresoImport] = useState<{ hechas: number; total: number } | null>(null);
  const [resultadoImport, setResultadoImport] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const inputImportRef = useRef<HTMLInputElement>(null);

  const [modoSeleccion, setModoSeleccion] = useState(false);
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const [eliminandoSeleccion, setEliminandoSeleccion] = useState(false);

  const [saldos, setSaldos] = useState<Map<string, SaldoCliente>>(new Map());
  const [monedaCodigo, setMonedaCodigo] = useState('ARS');
  const moneda = useMemo(() => simboloMoneda(monedaCodigo), [monedaCodigo]);
  // Filtro por estado de cuenta corriente — para encontrar rápido, en una
  // lista larga, a quién le falta cobrar o quién tiene saldo a favor, sin
  // tener que abrir cliente por cliente.
  const [filtroCta, setFiltroCta] = useState<FiltroCuentaCorriente>('todos');
  // Filtro por localidad/zona, para armar recorridos de cobranza.
  const [filtroLocalidad, setFiltroLocalidad] = useState('');
  const localidadesDisponibles = useMemo(() => opcionesLocalidad(clientes.map((c) => c.localidad)), [clientes]);

  // Columnas explícitas (no "*"): con miles de clientes, traer columnas que
  // esta pantalla no usa (sobre todo la foto en base64 de quién lo cargó)
  // multiplica el peso de la respuesta sin necesidad.
  // Sucursal de origen y datos de cobro (fuente de ingreso, día de cobro, rango, calidad): solo si el negocio corrió esos SQL.
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [conOrigen, setConOrigen] = useState(false);
  const [conDatosCobro, setConDatosCobro] = useState(false);
  const [cronograma, setCronograma] = useState<Cronograma | null>(null);
  // null = todavía no se sabe quién pagó este mes: mientras tanto no se marca a nadie "ya cobró – no pagó".
  const [pagaronEsteMes, setPagaronEsteMes] = useState<Set<string> | null>(null);
  const [filtroSucursal, setFiltroSucursal] = useFiltroSucursal();
  const [filtrosCobro, setFiltrosCobro] = useState<FiltrosCliente>(FILTROS_VACIOS);
  // Sin el SQL de sucursal de origen no hay nada que filtrar (si no, el filtro dejaría a todos afuera).
  const filtros: FiltrosCliente = { ...filtrosCobro, sucursal: conOrigen ? filtroSucursal : '' };
  const cambiarFiltros = (f: FiltrosCliente) => {
    setFiltroSucursal(f.sucursal);
    setFiltrosCobro(f);
  };

  const cargar = async () => {
    const [origen, cobro] = await Promise.all([soportaMigracion(supabase, 'clienteSucursalOrigen'), soportaMigracion(supabase, 'clienteCobro')]);
    setConOrigen(origen);
    setConDatosCobro(cobro);
    const columnas = [
      'id, nombre, apellido, apodo, domicilio, localidad, email, telefono, dni, cta_cte_habilitada',
      origen ? 'sucursal_origen_id' : '',
      cobro ? 'fuente_ingreso, dia_cobro, rango_pago, calificacion' : '',
    ]
      .filter(Boolean)
      .join(', ');
    const data = await obtenerTodasLasFilas<Cliente>(supabase, 'clientes', columnas, [{ columna: 'nombre' }]);
    setClientes(data);
    setLoading(false);
  };

  useEffect(() => {
    cargar();
    obtenerSucursales(supabase).then(setSucursales);
    obtenerCronograma(supabase).then(setCronograma);
    clientesQuePagaronEsteMes(supabase).then(setPagaronEsteMes);
  }, []);

  // Saldos de cuenta corriente de todos los clientes en un solo llamado. Si
  // el SQL todavía no se corrió, la función no existe y esto falla en
  // silencio: el mapa queda vacío y simplemente no se muestran saldos.
  useEffect(() => {
    (async () => {
      const { data } = await supabase.rpc('saldos_cuenta_corriente');
      const m = new Map<string, SaldoCliente>();
      for (const r of (data as { cliente_id: string; saldo: number; vencido: number; proximo_vencimiento?: string | null }[]) ?? []) {
        m.set(r.cliente_id, { saldo: Number(r.saldo) || 0, vencido: Number(r.vencido) || 0, proximoVencimiento: leerMoraSql(r)?.proximoVencimiento ?? null });
      }
      setSaldos(m);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: perfil } = await supabase.from('perfiles').select('negocios ( moneda )').eq('id', user.id).single();
        const cod = (perfil as any)?.negocios?.moneda;
        if (cod) setMonedaCodigo(cod);
      }
    })();
  }, []);

  const exportar = async (formato: 'csv' | 'xlsx') => {
    setExportando(true);
    setResultadoImport(null);
    try {
      await descargarDatos(
        'clientes-qovento',
        ['nombre', 'apellido', 'apodo', 'email', 'telefono', 'dni', 'domicilio', 'localidad'],
        clientes,
        formato
      );
    } catch (err: any) {
      // Antes esto no tenía try/catch ni esperaba la promesa: si algo
      // fallaba al armar el archivo, quedaba como un error sin capturar en
      // la consola — nadie que no fuera programador se enteraba de que la
      // exportación había fallado, ni por qué.
      setResultadoImport(t('No pudimos exportar:') + ' ' + (err?.message ?? t('error desconocido')));
    }
    setExportando(false);
  };

  const importar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setImportando(true);
    setResultadoImport(null);
    setProgresoImport(null);

    try {
      const filas = await leerArchivoDatos(archivo);
      const dnisExistentes = new Set(clientes.map((c) => c.dni).filter(Boolean));
      const actor = getActor();

      const nuevos = filas
        .map((fila) => {
          const nombre = valorDe(fila, 'nombre', 'fullname', 'name');
          if (!nombre) return null;
          return {
            nombre,
            apellido: valorDe(fila, 'apellido', 'lastname') || null,
            apodo: valorDe(fila, 'apodo', 'nickname', 'alias') || null,
            email: valorDe(fila, 'email') || null,
            telefono: valorDe(fila, 'telefono', 'phone') || null,
            dni: valorDe(fila, 'dni') || null,
            domicilio: valorDe(fila, 'domicilio', 'direccion', 'address', 'contactdescription') || null,
            localidad: valorDe(fila, 'localidad', 'ciudad', 'city') || null,
            agregado_por_nombre: actor?.nombre ?? null,
            agregado_por_foto_url: actor?.fotoUrl ?? null,
          };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null)
        .filter((c) => !c.dni || !dnisExistentes.has(c.dni));

      const { guardadas, error } = await insertarEnTandas(
        (tanda) => supabase.from('clientes').insert(tanda),
        nuevos,
        500,
        (hechas, total) => setProgresoImport({ hechas, total })
      );

      const omitidos = filas.length - nuevos.length;
      setResultadoImport(
        error
          ? `${t('Se guardaron')} ${guardadas} ${t('de')} ${nuevos.length} ${t('antes de un error:')} ${error}`
          : `${t('Listo: se importaron')} ${guardadas} ${t('clientes.')}${omitidos > 0 ? ` ${t('Se omitieron')} ${omitidos} ${t('filas sin nombre o con un DNI ya cargado.')}` : ''}`
      );
      cargar();
    } catch (err: any) {
      setResultadoImport(`${t('No pudimos leer el archivo:')} ` + (err?.message ?? t('error desconocido')));
    }

    setImportando(false);
    setProgresoImport(null);
    if (inputImportRef.current) inputImportRef.current.value = '';
  };

  const toggleSeleccion = (id: string) => {
    setSeleccionados((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  };

  const salirDeSeleccion = () => {
    setModoSeleccion(false);
    setSeleccionados(new Set());
  };

  const [sucursalMasiva, setSucursalMasiva] = useState('');
  const [asignando, setAsignando] = useState(false);
  const asignarSucursalMasiva = async () => {
    const ids = Array.from(seleccionados);
    if (!sucursalMasiva || ids.length === 0) return;
    const nombre = sucursales.find((s) => s.id === sucursalMasiva)?.nombre ?? '';
    if (!confirm(`${t('¿Asignar la sucursal')} "${nombre}" ${t('a')} ${ids.length} ${ids.length === 1 ? t('cliente') : t('clientes')}?`)) return;
    setAsignando(true);
    // En tandas: una lista larga de ids en un solo pedido puede pasarse del largo permitido de la dirección.
    const { error: errorAsignar } = await porLotes(ids, (lote) => supabase.from('clientes').update({ sucursal_origen_id: sucursalMasiva }).in('id', lote));
    if (errorAsignar) {
      alert(`${t('No se pudo asignar la sucursal.')} ${errorAsignar.message}`);
      setAsignando(false);
      cargar();
      return;
    }
    await registrarAuditoria(supabase, {
      accion: `asignó la sucursal "${nombre}" a ${ids.length} clientes`,
      entidad: 'cliente',
      valorNuevo: { sucursal: nombre, cantidad: ids.length },
    });
    setAsignando(false);
    salirDeSeleccion();
    cargar();
  };

  const eliminarSeleccionados = async () => {
    if (!puedeEliminar) return;
    const ids = Array.from(seleccionados);
    if (ids.length === 0) return;
    if (
      !confirm(`${t('¿Eliminar')} ${ids.length} ${ids.length === 1 ? t('cliente') : t('clientes')}? ${t('No se puede deshacer.')}`)
    )
      return;

    setEliminandoSeleccion(true);
    const aEliminar = clientes.filter((c) => seleccionados.has(c.id));

    const { eliminados, bloqueados } = await eliminarEnBloque(supabase, 'clientes', ids);
    const eliminadosSet = new Set(eliminados);
    for (const c of aEliminar) {
      if (!eliminadosSet.has(c.id)) continue;
      await registrarAuditoria(supabase, {
        accion: `eliminó al cliente ${c.nombre} ${c.apellido || ''}`.trim().replace(/\s+/g, ' '),
        entidad: 'cliente',
        entidadId: c.id,
      });
    }

    setEliminandoSeleccion(false);
    salirDeSeleccion();
    cargar();
    if (bloqueados.length > 0) {
      alert(
        `${t('Se eliminaron')} ${eliminados.length} ${t('de')} ${ids.length}. ${bloqueados.length} ${t('no se pudieron eliminar porque tienen ventas u otro historial vinculado.')}`
      );
    }
  };

  // Categoría de cuenta corriente de un cliente, misma lógica en el filtro y
  // en el conteo de los chips — para que nunca puedan mostrar números
  // distintos entre sí.
  //
  // El "vencido" que devuelve saldos_cuenta_corriente() es la suma de TODO
  // cargo cuyo vencimiento ya pasó, sin descontar lo que el cliente ya pagó
  // después — un cargo vencido y completamente saldado sigue sumando ahí.
  // El resto de la app ya lo sabe y lo acota (ver la ficha del cliente,
  // app/clientes/[id]/page.tsx: `vencido = Math.min(Math.max(saldo, 0),
  // sumaVencida)`) y estadoCuenta() en app/lib/cuentaCorriente.ts chequea
  // saldo<=0 ANTES que vencido — acá se replica el mismo criterio, si no,
  // un cliente que ya pagó todo podía aparecer en el chip "En mora".
  const categoriaCta = (c: Cliente): CategoriaCtaReal | null => {
    if (!c.cta_cte_habilitada) return null;
    const s = saldos.get(c.id);
    const saldo = s?.saldo ?? 0;
    const vencido = Math.min(Math.max(saldo, 0), s?.vencido ?? 0);
    if (saldo < -0.009) return 'a_favor';
    if (saldo <= 0.009) return 'al_dia';
    if (vencido > 0.009) return 'vencido';
    return 'con_saldo';
  };

  // "Ya cobró – no pagó": pasó su día de cobro de este mes (el cargado o el del cronograma por DNI), debe la cuota y no pagó nada este mes.
  const esYaCobroNoPago = (c: Cliente): boolean => {
    if (!pagaronEsteMes) return false;
    const dia = diaDeCobro(c, cronograma);
    if (!dia) return false;
    const s = saldos.get(c.id);
    if (!s) return false;
    return yaCobroNoPago({
      diaCobro: dia.dia,
      hoy: new Date(),
      saldo: s.saldo,
      vencido: Math.min(Math.max(s.saldo, 0), s.vencido),
      proximoVencimiento: s.proximoVencimiento,
      pagoEsteMes: pagaronEsteMes.has(c.id),
    });
  };
  const cantidadYaCobroNoPago = useMemo(
    () => clientes.filter((c) => coincideDatosCobro(c, filtros) && esYaCobroNoPago(c)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clientes, saldos, cronograma, pagaronEsteMes, filtroSucursal, filtrosCobro]
  );
  const hayFiltrosActivos = !!filtroLocalidad || !!filtros.sucursal || !!filtros.fuente || !!filtros.rango || !!filtros.calificacion || filtros.soloYaCobroNoPago;
  // Clientes que coinciden con lo escrito en el buscador pero quedan afuera por el filtro de sucursal (la cartera es única: que buscar a
  // alguien y no encontrarlo no sea un misterio).
  const ocultosPorSucursal = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q || !conOrigen || !filtros.sucursal) return 0;
    return clientes.filter(
      (c) => coincideDatosCobro(c, { ...filtros, sucursal: '' }) && !coincideDatosCobro(c, filtros) && [c.nombre, c.apellido, c.apodo, c.email, c.telefono, c.dni, c.localidad].filter(Boolean).some((campo) => campo!.toLowerCase().includes(q))
    ).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientes, busqueda, conOrigen, filtroSucursal, filtrosCobro]);
  const sinSucursal = useMemo(() => (conOrigen ? clientes.filter((c) => !c.sucursal_origen_id).length : 0), [clientes, conOrigen]);

  const conteosCta = useMemo(() => {
    const c = { con_cta: 0, con_saldo: 0, vencido: 0, a_favor: 0, al_dia: 0 };
    for (const cliente of clientes) {
      const cat = categoriaCta(cliente);
      if (!cat) continue;
      c.con_cta++;
      c[cat]++;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientes, saldos]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    let base = clientes;
    if (q) {
      base = base.filter((c) =>
        [c.nombre, c.apellido, c.apodo, c.email, c.telefono, c.dni, c.localidad]
          .filter(Boolean)
          .some((campo) => campo!.toLowerCase().includes(q))
      );
    }
    if (filtroLocalidad) base = base.filter((c) => coincideLocalidad(c.localidad, filtroLocalidad));
    base = base.filter((c) => coincideDatosCobro(c, filtros));
    if (filtros.soloYaCobroNoPago) base = base.filter(esYaCobroNoPago);
    if (filtroCta === 'todos') return base;
    if (filtroCta === 'con_cta') return base.filter((c) => !!c.cta_cte_habilitada);
    return base.filter((c) => categoriaCta(c) === filtroCta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientes, busqueda, filtroCta, filtroLocalidad, saldos, filtroSucursal, filtrosCobro, cronograma, pagaronEsteMes]);

  // Con miles de clientes, pintar TODAS las tarjetas de una es lo que hace
  // sentir lenta la pantalla (no la consulta en sí) — de a poco entonces,
  // como una paginación manual. La búsqueda sigue funcionando sobre TODOS
  // los clientes cargados (filtrados no cambia), solo lo que se renderiza
  // arranca corto.
  const PASO_VISIBLES = 150;
  const [visibles, setVisibles] = useState(PASO_VISIBLES);
  useEffect(() => {
    setVisibles(PASO_VISIBLES);
  }, [busqueda, filtroCta, filtroLocalidad, filtroSucursal, filtrosCobro]);
  const paraRenderizar = useMemo(() => filtrados.slice(0, visibles), [filtrados, visibles]);

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium">{t('Clientes')}</span>
        <Link href="/clientes/espera" className="ml-auto text-xs text-accent dark:text-dark-accent underline">
          {t('Lista de espera')}
        </Link>
      </header>

      <input
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder={t('Buscar por nombre, apodo, email, teléfono, DNI, localidad...')}
        className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
      />

      <FiltroLocalidad opciones={localidadesDisponibles} value={filtroLocalidad} onChange={setFiltroLocalidad} />

      <FiltrosClientes
        filtros={filtros}
        onChange={cambiarFiltros}
        sucursales={conOrigen ? sucursales : []}
        conDatosCobro={conDatosCobro}
        cantidadYaCobroNoPago={conDatosCobro ? cantidadYaCobroNoPago : undefined}
      />
      {conOrigen && sucursales.length > 1 && sinSucursal > 0 && filtros.sucursal !== SIN_SUCURSAL && (
        <p className="text-xs text-muted dark:text-dark-text-secondary bg-canvas dark:bg-dark-bg rounded-lg px-3 py-2">
          {sinSucursal} {t('clientes todavía no tienen sucursal asignada y no aparecen al filtrar por una sucursal.')}{' '}
          <button onClick={() => cambiarFiltros({ ...filtros, sucursal: SIN_SUCURSAL })} className="text-accent dark:text-dark-accent underline">
            {t('Verlos y asignarles una')}
          </button>
        </p>
      )}

      {conteosCta.con_cta > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['todos', `${t('Todos')} (${clientes.length})`],
              ['con_cta', `${t('Con cuenta corriente')} (${conteosCta.con_cta})`],
              ['vencido', `${t('En mora')} (${conteosCta.vencido})`],
              ['con_saldo', `${t('Con saldo')} (${conteosCta.con_saldo})`],
              ['a_favor', `${t('Saldo a favor')} (${conteosCta.a_favor})`],
              ['al_dia', `${t('Al día')} (${conteosCta.al_dia})`],
            ] as [FiltroCuentaCorriente, string][]
          )
            .filter(([clave]) => clave === 'todos' || (conteosCta as Record<string, number>)[clave] > 0)
            .map(([clave, etiqueta]) => (
              <button
                key={clave}
                onClick={() => setFiltroCta(clave)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  filtroCta === clave ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-canvas dark:bg-dark-bg text-muted dark:text-dark-text-secondary'
                }`}
              >
                {etiqueta}
              </button>
            ))}
        </div>
      )}

      <Link
        href="/clientes/nuevo"
        className="w-full rounded-2xl border border-border dark:border-dark-border py-3 text-center text-sm font-medium"
      >
        + {t('Cargar cliente')}
      </Link>

      <div className="flex flex-col gap-2">
        <label className="rounded-xl border border-border dark:border-dark-border py-2.5 text-center text-xs font-medium cursor-pointer">
          {importando
            ? progresoImport
              ? `${t('Importando...')} ${progresoImport.hechas}/${progresoImport.total}`
              : t('Leyendo archivo...')
            : `⬆ ${t('Importar CSV o Excel')}`}
          <input
            ref={inputImportRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            disabled={importando}
            onChange={importar}
          />
        </label>
        <div className="flex gap-2">
          <button
            onClick={() => exportar('csv')}
            disabled={clientes.length === 0 || exportando}
            className="flex-1 rounded-xl border border-border dark:border-dark-border py-2.5 text-center text-xs font-medium disabled:opacity-40"
          >
            ⬇ {exportando ? t('Exportando...') : t('Exportar CSV')}
          </button>
          <button
            onClick={() => exportar('xlsx')}
            disabled={clientes.length === 0 || exportando}
            className="flex-1 rounded-xl border border-border dark:border-dark-border py-2.5 text-center text-xs font-medium disabled:opacity-40"
          >
            ⬇ {exportando ? t('Exportando...') : t('Exportar Excel')}
          </button>
        </div>
      </div>

      {resultadoImport && (
        <p className="text-xs bg-canvas dark:bg-dark-bg rounded-lg px-3 py-2 text-muted dark:text-dark-text-secondary">
          {resultadoImport}
        </p>
      )}

      {modoSeleccion ? (
        <div className="sticky top-0 z-10 rounded-xl border border-accent/30 dark:border-dark-accent/30 bg-accent-soft dark:bg-dark-accent-soft px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {seleccionados.size} {seleccionados.size === 1 ? t('seleccionado') : t('seleccionados')}
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSeleccionados(new Set(filtrados.map((c) => c.id)))} className="text-xs text-accent dark:text-dark-accent underline">
              {t('Elegir los')} {filtrados.length} {t('que se ven')}
            </button>
            <button onClick={salirDeSeleccion} className="text-xs text-muted dark:text-dark-text-secondary underline">
              {t('Cancelar')}
            </button>
            {puedeEliminar && (
              <button
                onClick={eliminarSeleccionados}
                disabled={seleccionados.size === 0 || eliminandoSeleccion}
                className="rounded-lg bg-bad text-white text-xs font-medium px-3 py-1.5 disabled:opacity-40"
              >
                {eliminandoSeleccion ? t('Eliminando...') : t('Eliminar')}
              </button>
            )}
          </div>
          {conOrigen && sucursales.length > 0 && (
            <div className="basis-full flex items-center gap-2 pt-2">
              <select
                value={sucursalMasiva}
                onChange={(e) => setSucursalMasiva(e.target.value)}
                aria-label={t('Sucursal a asignar')}
                className="flex-1 bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="">🏬 {t('Elegí la sucursal a asignar')}</option>
                {sucursales.map((s) => (
                  <option key={s.id} value={s.id}>
                    🏬 {s.nombre}
                  </option>
                ))}
              </select>
              <button
                onClick={asignarSucursalMasiva}
                disabled={!sucursalMasiva || seleccionados.size === 0 || asignando}
                className="rounded-lg bg-accent dark:bg-dark-accent text-white text-xs font-medium px-3 py-1.5 disabled:opacity-40"
              >
                {asignando ? t('Asignando...') : t('Asignar sucursal')}
              </button>
            </div>
          )}
        </div>
      ) : (
        (puedeEliminar || conOrigen) && (
          <button onClick={() => setModoSeleccion(true)} className="self-start text-xs text-accent dark:text-dark-accent underline">
            {t('Seleccionar varios')}
          </button>
        )
      )}

      {loading && <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('Cargando...')}</p>}

      {!loading && filtrados.length === 0 && busqueda && (
        <QoviState
          escena="sinResultados"
          tamano="sm"
          titulo={t('No encontramos resultados')}
          descripcion={`${t('Nada coincide con')} "${busqueda}".`}
          accionSecundaria={{ label: t('Limpiar búsqueda'), onClick: () => setBusqueda('') }}
        />
      )}
      {!loading && filtrados.length === 0 && !busqueda && (filtroCta !== 'todos' || hayFiltrosActivos) && (
        <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">
          {t('Ningún cliente entra en este filtro.')}{' '}
          <button
            onClick={() => {
              setFiltroCta('todos');
              setFiltroLocalidad('');
              cambiarFiltros(FILTROS_VACIOS);
            }}
            className="text-accent dark:text-dark-accent underline"
          >
            {t('Ver todos')}
          </button>
        </p>
      )}
      {!loading && filtrados.length === 0 && !busqueda && filtroCta === 'todos' && !hayFiltrosActivos && (
        <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{t('Todavía no tenés clientes cargados.')}</p>
      )}

      {!loading && ocultosPorSucursal > 0 && (
        <p className="text-xs bg-warn/10 text-warn rounded-lg px-3 py-2">
          {ocultosPorSucursal} {ocultosPorSucursal === 1 ? t('cliente que coincide con la búsqueda no se muestra por el filtro de sucursal.') : t('clientes que coinciden con la búsqueda no se muestran por el filtro de sucursal.')}{' '}
          <button onClick={() => cambiarFiltros({ ...filtros, sucursal: '' })} className="underline">
            {t('Buscar en todas las sucursales')}
          </button>
        </p>
      )}

      {!loading && filtrados.length > 0 && (
        <p className="text-xs text-muted dark:text-dark-text-secondary">
          {t('Mostrando')} {paraRenderizar.length} {t('de')} {filtrados.length}
        </p>
      )}

      {/* Lista compacta (no una tarjeta grande por cliente): un solo
          contenedor con filas separadas por línea, más denso y más rápido
          de escanear cuando hay miles de clientes. */}
      <div className="rounded-2xl border border-border dark:border-dark-border overflow-hidden divide-y divide-border dark:divide-dark-border">
        {paraRenderizar.map((c) => {
          const seleccionado = seleccionados.has(c.id);
          const s = saldos.get(c.id);
          const saldoChip =
            s && Math.abs(s.saldo) > 0.009 ? (
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                  s.saldo > 0 ? (s.vencido > 0 ? 'bg-bad/10 text-bad' : 'bg-warn/10 text-warn') : 'bg-good/10 text-good'
                }`}
                title={s.saldo > 0 ? t('Te debe') : t('Saldo a favor')}
              >
                {s.saldo < 0 ? '+' : ''}
                {moneda}
                {Math.round(Math.abs(s.saldo)).toLocaleString('es-AR')}
              </span>
            ) : null;
          const clases = `flex items-center gap-3 w-full text-left px-4 py-2.5 transition-colors ${
            seleccionado ? 'bg-accent-soft dark:bg-dark-accent-soft' : 'bg-white dark:bg-dark-surface hover:bg-canvas dark:hover:bg-dark-bg'
          }`;
          const contenido = (
            <>
              {modoSeleccion && (
                <span
                  className={`h-5 w-5 rounded-full border-2 shrink-0 flex items-center justify-center ${
                    seleccionado
                      ? 'bg-accent dark:bg-dark-accent border-accent dark:border-dark-accent'
                      : 'border-border dark:border-dark-border'
                  }`}
                >
                  {seleccionado && (
                    <span aria-hidden="true" className="text-white [&_svg]:h-3 [&_svg]:w-3">
                      {ICONOS.check}
                    </span>
                  )}
                </span>
              )}
              <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {c.nombre} {c.apellido || ''}
                    {c.apodo && <span className="text-muted dark:text-dark-text-secondary font-normal"> ({c.apodo})</span>}
                  </p>
                  <p className="text-xs text-muted dark:text-dark-text-secondary truncate">
                    {c.telefono || c.email || t('sin contacto')}
                    {c.localidad ? ` · ${c.localidad}` : ''}
                    {conOrigen && sucursales.length > 1 && c.sucursal_origen_id ? ` · 🏬 ${sucursales.find((s) => s.id === c.sucursal_origen_id)?.nombre ?? ''}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {conDatosCobro && esYaCobroNoPago(c) && <EtiquetaYaCobro />}
                  <EtiquetaCalidad calificacion={c.calificacion} />
                  {saldoChip}
                  {c.dni && <p className="text-xs text-muted dark:text-dark-text-secondary font-mono">{c.dni}</p>}
                </div>
              </div>
            </>
          );

          return modoSeleccion ? (
            <button key={c.id} onClick={() => toggleSeleccion(c.id)} className={clases}>
              {contenido}
            </button>
          ) : (
            <Link key={c.id} href={`/clientes/${c.id}`} className={clases}>
              {contenido}
            </Link>
          );
        })}
      </div>

      {visibles < filtrados.length && (
        <button
          onClick={() => setVisibles((v) => v + PASO_VISIBLES)}
          className="w-full rounded-xl border border-border dark:border-dark-border py-3 text-center text-sm font-medium"
        >
          {t('Mostrar')} {Math.min(PASO_VISIBLES, filtrados.length - visibles)} {t('más')}
        </button>
      )}
    </main>
  );
}
