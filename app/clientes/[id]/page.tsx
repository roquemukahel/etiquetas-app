'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { registrarAuditoria } from '../../lib/auditoria';
import { getActor, useActor } from '../../lib/actor';
import { tienePermiso } from '../../lib/permisos';
import { simboloMoneda } from '../../lib/monedas';
import { armarLinkWhatsApp, mensajeRecordatorioCobranza } from '../../lib/whatsapp';
import { usePlantillasWhatsapp, textoMensaje } from '../../lib/plantillasWhatsapp';
import { codigoLlamada } from '../../lib/paises';
import { mediosPagoVisibles, MEDIO_EQUIPO, calcularSaldo, estadoCuenta, ESTADO_INFO, diasDeMora, medioLabel } from '../../lib/cuentaCorriente';
import { leerMoraSql, type MoraCliente } from '../../lib/mora';
import { registrarCobroFinanciamiento, registrarCobroConEquipo, corregirMontoPago } from '../../lib/financiacion/servicio';
import { soportaMigracion } from '../../lib/migraciones';
import { aFechaISO } from '../../lib/financiacion/motor';
import { sanitizarDecimal, formatearMonto } from '../../lib/numeros';
import { formatearFechaHora } from '../../lib/fechas';
import { ESTADOS_COBRADOS } from '../../estadisticas/datos';
import FinanciacionCliente from '../../FinanciacionCliente';
import { useT, useIdioma } from '../../lib/idioma';
import { localeDe } from '../../lib/i18n/traducir';
import { useSucursalActual } from '../../lib/sucursal';
import { obtenerSucursales, type Sucursal } from '../../lib/sucursales';
import { falla } from '../../lib/escritura';
import SelectorLocalidad from '../../SelectorLocalidad';
import FormularioEquipoPago from '../../FormularioEquipoPago';
import { EQUIPO_PAGO_VACIO, problemaDelEquipo, type EquipoPago } from '../../lib/equipoPago';
import { buscarClientesDuplicados, textoDuplicados } from '../../lib/clientesDuplicados';
import { obtenerCronograma } from '../../lib/clienteCobroDatos';
import { sincronizarComisionesDeCliente } from '../../lib/comisiones/sincronizar';
import { CALIFICACIONES, FUENTES_CON_CRONOGRAMA, FUENTES_INGRESO, RANGOS_PAGO, diaDeCobro, terminacionDni, type Cronograma } from '../../lib/clienteCobro';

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
  cta_cte_habilitada: boolean | null;
  limite_credito: number | null;
  plazo_dias: number | null;
  suspendido: boolean | null;
  cta_cte_observaciones: string | null;
  portal_token: string | null;
  // Solo viene si el negocio corrió financiacion_guia_cartera_supabase.sql.
  sucursal_origen_id?: string | null;
  // Solo vienen si el negocio corrió clientes_cobro_supabase.sql.
  fuente_ingreso?: string | null;
  dia_cobro?: number | null;
  rango_pago?: string | null;
  calificacion?: string | null;
  observaciones_cobro?: string | null;
};

type Orden = {
  id: string;
  total: number | null;
  estado: string;
  created_at: string;
  orden_items: { descripcion: string; tipo: string }[];
};

type Movimiento = {
  id: string;
  tipo: string;
  concepto: string;
  monto: number;
  vencimiento: string | null;
  observacion: string | null;
  pago_id: string | null;
  orden_id: string | null;
  anulado: boolean;
  fecha: string;
  registrado_por_nombre: string | null;
  sucursal_id: string | null;
  pagos: { medio: string } | null;
};

export default function DetalleCliente() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = crearClienteNavegador();
  const plantillas = usePlantillasWhatsapp(supabase);
  const actor = useActor();
  const t = useT();
  const idioma = useIdioma();
  const locale = localeDe(idioma);
  const sucursalActual = useSucursalActual();
  const puedeEliminar = tienePermiso(actor, 'eliminar');

  const [c, setC] = useState<Cliente | null>(null);
  const [ordenes, setOrdenes] = useState<Orden[]>([]);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  // Si falla la consulta, el saldo NO debe mostrarse como si fuera $0 real
  // (confundiría "no debe nada" con "no pudimos confirmarlo").
  const [movimientosError, setMovimientosError] = useState(false);
  // Mora según la base (pagos imputados a la deuda más vieja primero). null = la base todavía tiene el cálculo viejo.
  const [moraSql, setMoraSql] = useState<MoraCliente | null>(null);
  const [monedaCodigo, setMonedaCodigo] = useState('ARS');
  const [negocioNombre, setNegocioNombre] = useState('');
  const [codigoPais, setCodigoPais] = useState('54');
  const [paisNegocio, setPaisNegocio] = useState<string | null>(null);
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  // Los datos de cobro y la sucursal de origen se editan solo si el negocio ya corrió esos SQL.
  const [conOrigen, setConOrigen] = useState(false);
  const [conDatosCobro, setConDatosCobro] = useState(false);
  const [cronograma, setCronograma] = useState<Cronograma | null>(null);
  useEffect(() => {
    soportaMigracion(supabase, 'clienteSucursalOrigen').then(setConOrigen);
    soportaMigracion(supabase, 'clienteCobro').then(setConDatosCobro);
    obtenerCronograma(supabase).then(setCronograma);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'cuenta' | 'financiacion' | 'compras' | 'servicio' | 'datos'>('cuenta');
  // Sube cada vez que algo desde afuera (ej. registrar un pago en la
  // pestaña "Cuenta cte.") pudo haber afectado las cuotas — le avisa a
  // FinanciacionCliente que tiene que recargar, sin acoplar sus datos acá.
  const [recargarFinanciacion, setRecargarFinanciacion] = useState(0);

  // Registrar pago
  const [registrandoPago, setRegistrandoPago] = useState(false);
  const [pagoMonto, setPagoMonto] = useState('');
  const [pagoMedio, setPagoMedio] = useState<string>('efectivo');
  const [pagoObs, setPagoObs] = useState('');
  // Corregir el monto de un pago ya registrado (cta_cte_corregir_pago_supabase.sql): solo aparece si el negocio ya la tiene.
  const [puedeCorregirPagos, setPuedeCorregirPagos] = useState(false);
  useEffect(() => {
    soportaMigracion(supabase, 'corregirPagoCtaCte').then(setPuedeCorregirPagos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [corrigiendoPago, setCorrigiendoPago] = useState<Movimiento | null>(null);
  const [montoCorregido, setMontoCorregido] = useState('');
  const [errorCorreccion, setErrorCorreccion] = useState<string | null>(null);
  const [guardandoCorreccion, setGuardandoCorreccion] = useState(false);
  // Equipo que deja como parte de pago (solo cuando el medio es "Equipo (plan canje)").
  const [equipoPago, setEquipoPago] = useState<EquipoPago>(EQUIPO_PAGO_VACIO);
  const [guardandoPago, setGuardandoPago] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);
  // A qué se aplica el pago: 'cuenta_corriente' (fiado sin cuota puntual) o
  // el id de una cuota de financiación pendiente — pedido real de un cliente
  // que tiene las dos cosas a la vez (financiación en cuotas + fiado aparte)
  // y necesitaba elegir bien cuál está pagando, en vez de que el pago se
  // reparta solo entre cuotas sin que nadie lo haya pedido.
  const [cuotasPendientesPago, setCuotasPendientesPago] = useState<{ id: string; numero: number; fecha_vencimiento: string; saldo: number }[]>([]);
  const [pagoDestino, setPagoDestino] = useState<string>('');

  // Ajuste manual / nota de crédito
  const [ajustando, setAjustando] = useState(false);
  const [ajusteTipo, setAjusteTipo] = useState<'descuento' | 'cargo'>('descuento');
  const [ajusteMonto, setAjusteMonto] = useState('');
  const [ajusteObs, setAjusteObs] = useState('');
  const [guardandoAjuste, setGuardandoAjuste] = useState(false);

  // Configuración de crédito
  const [configAbierta, setConfigAbierta] = useState(false);
  const [credHabilitada, setCredHabilitada] = useState(false);
  const [credLimite, setCredLimite] = useState('');
  const [credPlazo, setCredPlazo] = useState('');
  const [credSuspendido, setCredSuspendido] = useState(false);
  const [credObs, setCredObs] = useState('');
  const [guardandoCredito, setGuardandoCredito] = useState(false);

  const moneda = useMemo(() => simboloMoneda(monedaCodigo), [monedaCodigo]);

  const cargarMovimientos = async () => {
    const { data, error } = await supabase
      .from('cta_cte_movimientos')
      .select('id, tipo, concepto, monto, vencimiento, observacion, pago_id, orden_id, anulado, fecha, registrado_por_nombre, sucursal_id, pagos ( medio )')
      .eq('cliente_id', id)
      .eq('anulado', false)
      .order('fecha', { ascending: true });
    setMovimientosError(!!error);
    setMovimientos(error ? [] : ((data as any) ?? []));
    // El mismo cálculo que usa Cuentas por cobrar, para que la ficha y la tarjeta digan lo mismo.
    const { data: filaMora, error: errorMora } = await supabase.rpc('saldos_cuenta_corriente', { p_cliente_id: id });
    setMoraSql(
      errorMora
        ? null
        : leerMoraSql(((filaMora as any[]) ?? [])[0] ?? { saldo: 0, vencido: 0, vencimiento_impago: null, proximo_vencimiento: null, proximo_monto: null })
    );
  };

  useEffect(() => {
    (async () => {
      const [{ data: cli }, { data: user }] = await Promise.all([
        supabase.from('clientes').select('*').eq('id', id).single(),
        supabase.auth.getUser(),
      ]);
      const cliente = cli as Cliente;
      setC(cliente);
      if (cliente) {
        setCredHabilitada(!!cliente.cta_cte_habilitada);
        setCredLimite(cliente.limite_credito != null ? String(cliente.limite_credito) : '');
        setCredPlazo(cliente.plazo_dias != null ? String(cliente.plazo_dias) : '');
        setCredSuspendido(!!cliente.suspendido);
        setCredObs(cliente.cta_cte_observaciones ?? '');
      }
      if (user?.user) {
        const { data: perfil } = await supabase
          .from('perfiles')
          .select('negocios ( moneda, nombre, pais )')
          .eq('id', user.user.id)
          .single();
        const neg = (perfil as any)?.negocios;
        if (neg?.moneda) setMonedaCodigo(neg.moneda);
        if (neg?.nombre) setNegocioNombre(neg.nombre);
        setCodigoPais(codigoLlamada(neg?.pais));
        setPaisNegocio(neg?.pais ?? null);
      }
      setLoading(false);
    })();
    (async () => {
      const { data } = await supabase
        .from('ordenes')
        .select('id, total, estado, created_at, orden_items ( descripcion, tipo )')
        .eq('cliente_id', id)
        .order('created_at', { ascending: false });
      setOrdenes((data as any) ?? []);
    })();
    cargarMovimientos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        setSucursales(await obtenerSucursales(supabase, false));
      } catch {
        // Tabla sucursales todavía no existe en este negocio.
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Cálculos de cuenta corriente ---
  const saldo = useMemo(() => calcularSaldo(movimientos), [movimientos]);
  const hoyISO = aFechaISO(new Date());
  const cargosVencidos = useMemo(
    () => movimientos.filter((m) => m.tipo === 'cargo' && m.vencimiento && m.vencimiento < hoyISO),
    [movimientos, hoyISO]
  );
  const sumaVencida = cargosVencidos.reduce((acc, m) => acc + (m.monto || 0), 0);
  const vencMasAntiguoLocal = useMemo(() => cargosVencidos.map((m) => m.vencimiento!).sort().at(0), [cargosVencidos]);
  // Con el cálculo nuevo de la base: vencido = lo que realmente falta pagar de lo vencido, y los días de atraso salen del vencimiento
  // más viejo que todavía tiene saldo impago. Sin él (SQL sin correr) queda el cálculo de siempre.
  const vencido = moraSql ? moraSql.vencido : Math.min(Math.max(saldo, 0), sumaVencida);
  const vencMasAntiguo = moraSql ? moraSql.vencimientoImpago : vencMasAntiguoLocal;
  const diasMora = vencido > 0 ? diasDeMora(vencMasAntiguo) : null;
  const estado = estadoCuenta(saldo, vencido, !!c?.suspendido);
  const infoEstado = ESTADO_INFO[estado];
  const disponible = c?.limite_credito != null ? c.limite_credito - saldo : null;
  const usoLimite = c?.limite_credito && c.limite_credito > 0 ? Math.min(100, Math.round((saldo / c.limite_credito) * 100)) : 0;

  // Extracto con saldo acumulado línea por línea (más nuevo arriba).
  const extracto = useMemo(() => {
    let acum = 0;
    const conSaldo = movimientos.map((m) => {
      acum += m.tipo === 'cargo' ? m.monto || 0 : -(m.monto || 0);
      return { ...m, saldoAcum: acum };
    });
    return conSaldo.reverse();
  }, [movimientos]);

  const ordenesServicio = useMemo(() => ordenes.filter((o) => o.orden_items.some((i) => i.tipo === 'trabajo')), [ordenes]);
  // Un cobro de financiamiento/cuenta corriente (ver registrarCobroFinanciamiento)
  // arma su boleta con un único ítem tipo 'financiamiento' — no es ni una
  // venta de producto ni un arreglo, así que no va en ninguna de las dos
  // listas de acá (su detalle ya vive en la pestaña "Financiación" más
  // abajo). Sin esto, cada cuota cobrada aparecía en "Compras" como si el
  // cliente hubiera comprado algo.
  const ordenesCompra = useMemo(
    () =>
      ordenes.filter(
        (o) =>
          !o.orden_items.some((i) => i.tipo === 'trabajo') &&
          !(o.orden_items.length > 0 && o.orden_items.every((i) => i.tipo === 'financiamiento'))
      ),
    [ordenes]
  );
  // Mismo criterio que Estadísticas (ESTADOS_COBRADOS): una orden pendiente
  // o cancelada no es una compra "cumplida" — sumarla acá infla el total
  // histórico que se le muestra al vendedor sobre este cliente.
  // Los cobros de deuda (ítem tipo 'financiamiento') NO son compras: la compra ya se contó cuando se hizo, y sumar también
  // cada pago la duplicaba (ej. compró $100 a cuenta corriente y pagó $100 -> "compró $200").
  const totalComprado = useMemo(
    () =>
      ordenes
        .filter((o) => ESTADOS_COBRADOS.includes(o.estado) && !(o.orden_items.length > 0 && o.orden_items.every((i) => i.tipo === 'financiamiento')))
        .reduce((acc, o) => acc + (o.total || 0), 0),
    [ordenes]
  );

  const campo = (k: keyof Cliente, valor: string) => setC((prev) => (prev ? { ...prev, [k]: valor } : prev));
  // Para los campos que pueden quedar vacíos (null) o ser un número.
  // Lo que se está tipeando en "día de cobro" (puede ser un valor inválido a medio escribir; solo se guarda si es de 1 a 31).
  const [diaTexto, setDiaTexto] = useState('');
  useEffect(() => {
    setDiaTexto(c?.dia_cobro != null ? String(c.dia_cobro) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id]);
  const campoOpcional = (k: keyof Cliente, valor: string | number | null) => setC((prev) => (prev ? { ...prev, [k]: valor } : prev));

  const abrirCorregirPago = (m: Movimiento) => {
    setCorrigiendoPago(m);
    setMontoCorregido(String(m.monto));
    setErrorCorreccion(null);
  };

  const guardarCorreccionPago = async () => {
    if (!corrigiendoPago || !corrigiendoPago.pago_id) return;
    const nuevo = Number(montoCorregido);
    if (!nuevo || nuevo <= 0) {
      setErrorCorreccion(t('Poné un monto mayor a cero.'));
      return;
    }
    if (Math.abs(nuevo - corrigiendoPago.monto) < 0.005) {
      setErrorCorreccion(t('Ese es el mismo monto que ya tiene el pago.'));
      return;
    }
    setGuardandoCorreccion(true);
    setErrorCorreccion(null);
    const resultado = await corregirMontoPago(supabase, {
      movimientoId: corrigiendoPago.id,
      pagoId: corrigiendoPago.pago_id,
      clienteId: String(id),
      moneda: monedaCodigo,
      montoActual: corrigiendoPago.monto,
      nuevoMonto: nuevo,
      saldoCuenta: saldo,
    });
    setGuardandoCorreccion(false);
    if ('error' in resultado) {
      setErrorCorreccion(resultado.error);
      return;
    }
    setCorrigiendoPago(null);
    await cargarMovimientos();
    setRecargarFinanciacion((n) => n + 1);
    if (resultado.aviso) alert('⚠️ ' + resultado.aviso);
  };

  const abrirRegistrarPago = async () => {
    // Sin redondear: si el saldo tiene centavos (ej. $1.500,64) y se
    // sugiere "1500" a secas, un pago "por el total" con el monto sugerido
    // dejaba una deuda fantasma de $0,64 para siempre — mismo bug que el
    // saldo mostrado de más arriba, reportado por un cliente (2026-08-26).
    setPagoMonto(saldo > 0 ? String(Math.round(saldo * 100) / 100) : '');
    setPagoMedio('efectivo');
    setEquipoPago(EQUIPO_PAGO_VACIO);
    setPagoObs('');
    setError(null);
    setPagoDestino('');
    setCuotasPendientesPago([]);
    setRegistrandoPago(true);

    // Mismo criterio que usa aplicarPagoAFinanciacion para decidir qué
    // cuotas están "en juego" — así la lista de acá coincide siempre con lo
    // que el pago realmente podría tocar.
    const { data } = await supabase
      .from('financiacion_cuotas')
      .select('id, numero, fecha_vencimiento, importe_original, importe_pagado, estado, financiacion_planes!inner(cliente_id, moneda, estado)')
      .eq('financiacion_planes.cliente_id', id)
      .eq('financiacion_planes.moneda', monedaCodigo)
      .eq('financiacion_planes.estado', 'activo')
      .eq('estado', 'pendiente')
      .order('fecha_vencimiento', { ascending: true });
    const pendientes = ((data as any[]) ?? [])
      .map((c) => ({ id: c.id, numero: c.numero, fecha_vencimiento: c.fecha_vencimiento, saldo: c.importe_original - c.importe_pagado }))
      .filter((c) => c.saldo > 0.009);
    setCuotasPendientesPago(pendientes);

    const cuentaCorrientePura = Math.max(0, saldo - pendientes.reduce((acc, c) => acc + c.saldo, 0));
    if (cuentaCorrientePura > 0.009 && pendientes.length === 0) setPagoDestino('cuenta_corriente');
    else if (cuentaCorrientePura <= 0.009 && pendientes.length === 1) setPagoDestino(pendientes[0].id);
  };

  const cuentaCorrientePuraPago = Math.max(0, saldo - cuotasPendientesPago.reduce((acc, c) => acc + c.saldo, 0));

  // Entrar desde /clientes/[id]?abrirPago=1 (ej. el botón "Cobrar" de la
  // planilla de Cuentas por cobrar) abre el modal de pago directo, sin que
  // haya que buscar el botón en esta ficha — se saca el parámetro de la URL
  // enseguida para que un refresh de la página no vuelva a abrirlo solo.
  useEffect(() => {
    if (!loading && searchParams.get('abrirPago') === '1') {
      abrirRegistrarPago();
      router.replace(`/clientes/${id}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const registrarPago = async () => {
    const monto = Number(pagoMonto);
    if (!monto || monto <= 0) {
      setError(t('Poné un monto mayor a cero.'));
      return;
    }
    if (!pagoDestino) {
      setError(t('Elegí a qué se aplica este pago: cuenta corriente o una cuota puntual.'));
      return;
    }
    // Bug real reportado por un cliente (2026-09): el monto quedaba editable
    // sin límite después de elegir el destino, así que un pago que en
    // realidad cubría una cuota podía cargarse igual como "cuenta corriente,
    // sin tocar cuotas" — la cuota seguía figurando impaga aunque el cliente
    // ya hubiera pagado. Acá se pone un techo duro: cada destino no puede
    // recibir más de lo que realmente representa.
    if (pagoDestino === 'cuenta_corriente' && monto > cuentaCorrientePuraPago + 0.01) {
      setError(
        `${t('La cuenta corriente (sin cuota) cubre hasta')} ${fmt(cuentaCorrientePuraPago)} — ${t(
          'el resto corresponde a una cuota. Elegí la cuota o ajustá el monto.'
        )}`
      );
      return;
    }
    const cuotaElegidaPago = cuotasPendientesPago.find((c) => c.id === pagoDestino);
    if (cuotaElegidaPago && monto > cuotaElegidaPago.saldo + 0.01) {
      setError(
        `${t('Esta cuota tiene un saldo de')} ${fmt(cuotaElegidaPago.saldo)} — ${t(
          'si el cliente pagó de más, registrá el resto como otro pago (otra cuota o cuenta corriente).'
        )}`
      );
      return;
    }
    const conEquipo = pagoMedio === MEDIO_EQUIPO.codigo;
    const problemaEquipo = conEquipo ? problemaDelEquipo(equipoPago) : null;
    if (problemaEquipo) {
      setError(t(problemaEquipo));
      return;
    }
    setGuardandoPago(true);
    setError(null);
    // A qué se aplica lo elige quien cobra (ver pagoDestino) — antes el pago
    // se repartía solo entre las cuotas pendientes del cliente (vencidas
    // primero) sin preguntar nada, y un pago pensado para la cuenta
    // corriente podía terminar marcando una cuota de financiación como
    // pagada. Genera además su propia boleta (ver registrarCobroFinanciamiento)
    // — antes esto solo quedaba asentado en la cuenta corriente, sin ningún
    // rastro visible desde Órdenes.
    const datosCobro = {
      clienteId: String(id),
      monto,
      medio: pagoMedio,
      moneda: monedaCodigo,
      sucursalId: sucursalActual.id,
      observacion: pagoObs,
      ...(pagoDestino === 'cuenta_corriente' ? { omitirFinanciacion: true } : { cuotaIdElegida: pagoDestino }),
    };
    // Con un equipo como pago, el equipo queda en Plan Canje atado a la boleta de este cobro.
    const resultado = conEquipo ? await registrarCobroConEquipo(supabase, { ...datosCobro, equipo: equipoPago }) : await registrarCobroFinanciamiento(supabase, datosCobro);
    if ('error' in resultado) {
      setError(`${t('No pudimos registrar el pago:')} ` + resultado.error);
      setGuardandoPago(false);
      return;
    }
    setGuardandoPago(false);
    setRegistrandoPago(false);
    setRecargarFinanciacion((n) => n + 1);
    // El pago y la boleta YA se guardaron bien — esto solo avisa que el
    // reparto a cuotas puntuales quedó pendiente. Un alert() es lo único
    // que sigue siendo visible después de la navegación de abajo (un error
    // puesto en el estado de esta pantalla desaparecería con ella al
    // redirigir a la boleta).
    if (resultado.avisoCuotas) alert('⚠️ ' + resultado.avisoCuotas);
    // Se abre directo la boleta para imprimirla o mandarla — mismo criterio
    // que ya usa el resto de la app con una boleta recién generada.
    router.push(`/ordenes/${resultado.ordenId}/boleta`);
  };

  const abrirAjuste = () => {
    setAjusteTipo('descuento');
    setAjusteMonto('');
    setAjusteObs('');
    setError(null);
    setAjustando(true);
  };

  const registrarAjuste = async () => {
    const monto = Number(ajusteMonto);
    if (!monto || monto <= 0) {
      setError(t('Poné un monto mayor a cero.'));
      return;
    }
    setGuardandoAjuste(true);
    setError(null);
    const a = getActor();
    // Descuento/condonación = abono (baja la deuda), nota de crédito.
    // Cargo manual = cargo (sube la deuda), ej. un interés por mora.
    const esDescuento = ajusteTipo === 'descuento';
    const { data: nuevoMov, error: mErr } = await supabase
      .from('cta_cte_movimientos')
      .insert({
        cliente_id: id,
        tipo: esDescuento ? 'abono' : 'cargo',
        concepto: esDescuento ? 'nota_credito' : 'ajuste',
        monto,
        moneda: monedaCodigo,
        observacion: ajusteObs.trim() || null,
        registrado_por_nombre: a?.nombre ?? null,
        registrado_por_foto_url: a?.fotoUrl ?? null,
        ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
      })
      .select('id')
      .single();
    if (mErr) {
      setError(`${t('No pudimos registrar el ajuste:')} ` + mErr.message);
      setGuardandoAjuste(false);
      return;
    }
    setGuardandoAjuste(false);
    setAjustando(false);
    if (nuevoMov?.id) {
      router.push(`/clientes/${id}/comprobante/${nuevoMov.id}`);
      return;
    }
    await cargarMovimientos();
  };

  const anularMovimiento = async (m: Movimiento) => {
    // Mismo permiso que ya restringe ajustar/reprogramar/anular un plan de
    // financiación — anular acá también condona o reescribe deuda, no es
    // una acción del día a día de un vendedor cualquiera.
    if (!tienePermiso(actor, 'ajustar_financiacion')) {
      setError(t('No tenés permiso para anular movimientos de cuenta corriente.'));
      return;
    }
    const motivo = prompt(
      t('¿Por qué anulás este movimiento? El motivo queda registrado y es obligatorio.')
    );
    if (motivo === null) return;
    if (!motivo.trim()) {
      setError(t('Tenés que indicar un motivo para anular.'));
      return;
    }
    setError(null);
    const { error: mErr } = await supabase
      .from('cta_cte_movimientos')
      .update({ anulado: true, motivo_anulacion: motivo.trim() })
      .eq('id', m.id);
    if (mErr) {
      setError(`${t('No pudimos anular el movimiento:')} ` + mErr.message);
      return;
    }
    await registrarAuditoria(supabase, {
      accion: `anuló un movimiento de cuenta corriente (${m.concepto}, ${m.monto}) — motivo: ${motivo.trim()}`,
      entidad: 'cliente',
      entidadId: String(id),
      valorNuevo: { movimiento_id: m.id, motivo: motivo.trim() },
    });
    // Si el movimiento venía de un pago, también anulamos ese pago para que
    // no siga contando en la caja de Estadísticas.
    if (m.pago_id) {
      await falla(supabase.from('pagos').update({ anulado: true }).eq('id', m.pago_id), t, 'anular el pago en la caja (el movimiento sí quedó anulado)');
      // La orden que generó este cobro (solo las de "Cobro de financiamiento / cuenta corriente", nunca una venta) también
      // se cancela: sin esto seguía figurando "pagada" en Órdenes aunque su pago ya estaba anulado.
      if (m.orden_id) {
        await falla(
          supabase.from('ordenes').update({ estado: 'cancelado' }).eq('id', m.orden_id).eq('nota', 'Cobro de financiamiento / cuenta corriente.'),
          t,
          'cancelar la orden del cobro anulado (el pago sí quedó anulado)'
        );
      }
      // Si ese pago se había aplicado a una o más cuotas de financiación
      // (aplicarPagoAFinanciacion), esa aplicación quedaba sin revertir: la
      // cuota seguía figurando "pagada" aunque el pago que la saldó ya no
      // cuenta. Best-effort: si el negocio no corrió
      // financiacion_revertir_pago_supabase.sql todavía, esto no bloquea la
      // anulación del movimiento (que ya se aplicó arriba).
      try {
        const { error: errorRevertir } = await supabase.rpc('financiacion_revertir_pago', { p_pago_id: m.pago_id, p_usuario: actor?.nombre ?? null });
        // Sin la función (SQL sin correr) no hay nada que revertir; cualquier otro error deja cuotas "pagadas" de un pago anulado.
        if (errorRevertir && !/PGRST202|Could not find the function/i.test(`${errorRevertir.code ?? ''} ${errorRevertir.message ?? ''}`)) {
          alert(`${t('El pago se anuló, pero no pudimos deshacer su reparto a las cuotas de financiación. Revisá las cuotas del cliente:')} ${errorRevertir.message}`);
        }
      } catch {
        // Sin conexión con la base: ya se avisó arriba si el pago mismo no se pudo anular.
      }
      // Si el pago era un equipo recibido como parte de pago, el equipo ya no tiene pago que lo respalde: si todavía espera en
      // Plan Canje se quita de ahí; si ya se agregó al Stock se avisa (no se saca solo del Stock).
      if (m.pagos?.medio === MEDIO_EQUIPO.codigo && m.orden_id) {
        const { data: equipos, error: equiposError } = await supabase.from('canjes').select('id, modelo, imei, agregado_a_stock').eq('orden_id', m.orden_id);
        if (equiposError) {
          alert(`${t('El pago se anuló, pero no pudimos revisar el equipo recibido:')} ${equiposError.message}`);
        } else {
          const lista = (equipos ?? []) as { id: string; modelo: string | null; imei: string | null; agregado_a_stock: boolean }[];
          for (const e of lista.filter((x) => !x.agregado_a_stock)) {
            if (await falla(supabase.from('canjes').delete().eq('id', e.id), t, 'quitar de Plan Canje el equipo del pago anulado')) continue;
            await registrarAuditoria(supabase, {
              accion: `quitó de Plan Canje un equipo (${e.modelo || 'sin modelo'}${e.imei ? `, IMEI ${e.imei}` : ''}) porque se anuló el pago con el que se recibió`,
              entidad: 'canje',
              entidadId: e.id,
            });
          }
          if (lista.some((x) => x.agregado_a_stock)) {
            alert(t('El equipo que se había recibido como pago ya fue agregado al Stock: queda en el Stock, sacalo desde ahí si corresponde.'));
          }
        }
      }
    }
    // Si la comisión de las ventas financiadas se genera "sobre lo cobrado", un pago anulado resta lo que ya no se cobró.
    await sincronizarComisionesDeCliente(String(id));
    await cargarMovimientos();
    setRecargarFinanciacion((n) => n + 1);
  };

  const guardarCredito = async () => {
    setGuardandoCredito(true);
    setError(null);
    const { error: upErr } = await supabase
      .from('clientes')
      .update({
        cta_cte_habilitada: credHabilitada,
        limite_credito: credLimite ? Number(credLimite) : null,
        plazo_dias: credPlazo ? Number(credPlazo) : null,
        suspendido: credSuspendido,
        cta_cte_observaciones: credObs.trim() || null,
      })
      .eq('id', id);
    if (upErr) {
      setError(`${t('No pudimos guardar la configuración:')} ` + upErr.message);
      setGuardandoCredito(false);
      return;
    }
    setC((prev) =>
      prev
        ? {
            ...prev,
            cta_cte_habilitada: credHabilitada,
            limite_credito: credLimite ? Number(credLimite) : null,
            plazo_dias: credPlazo ? Number(credPlazo) : null,
            suspendido: credSuspendido,
            cta_cte_observaciones: credObs.trim() || null,
          }
        : prev
    );
    setGuardandoCredito(false);
    setConfigAbierta(false);
  };

  const handleGuardar = async () => {
    if (!c) return;
    setGuardando(true);
    setError(null);
    // Aviso (no bloquea) si el DNI o teléfono ya lo tiene OTRO cliente.
    const duplicados = await buscarClientesDuplicados(supabase, { dni: c.dni, telefono: c.telefono }, String(id));
    if (duplicados.length > 0 && !confirm(`${t('Ya hay otro cliente con el mismo DNI o teléfono:')}
${textoDuplicados(duplicados)}

${t('¿Guardar igual?')}`)) {
      setGuardando(false);
      return;
    }
    const { error: updateError } = await supabase
      .from('clientes')
      .update({
        nombre: c.nombre.trim(),
        apellido: c.apellido?.trim() || null,
        apodo: c.apodo?.trim() || null,
        domicilio: c.domicilio?.trim() || null,
        localidad: c.localidad?.trim() || null,
        email: c.email?.trim() || null,
        telefono: c.telefono?.trim() || null,
        dni: c.dni?.trim() || null,
        ...(conOrigen ? { sucursal_origen_id: c.sucursal_origen_id || null } : {}),
        ...(conDatosCobro
          ? {
              fuente_ingreso: c.fuente_ingreso || null,
              dia_cobro: c.dia_cobro ?? null,
              rango_pago: c.rango_pago || null,
              calificacion: c.calificacion || null,
              observaciones_cobro: c.observaciones_cobro?.trim() || null,
            }
          : {}),
      })
      .eq('id', id);
    if (updateError) {
      setError(`${t('No pudimos guardar los cambios:')} ` + updateError.message);
      setGuardando(false);
      return;
    }
    router.push('/clientes');
    router.refresh();
  };

  const handleEliminar = async () => {
    if (!c || !puedeEliminar) return;
    if (!confirm(t('¿Eliminar este cliente? No se puede deshacer.'))) return;
    setGuardando(true);
    setError(null);

    // cta_cte_movimientos.cliente_id es "on delete cascade" — borrar un
    // cliente con cuenta corriente borraría TODO su historial de cargos y
    // pagos para siempre, sin aviso. Antes de intentar el delete, nos
    // fijamos si tiene cualquier operación registrada (no solo cuenta
    // corriente — un cliente "usado" en cualquier lado no debería poder
    // borrarse) y frenamos acá, con un mensaje claro, en vez de dejar que
    // la base lo haga en silencio o tire un error de Postgres en crudo.
    const [{ count: cOrdenes }, { count: cMovs }, { count: cRep }, { count: cCanjes }, { count: cPlanAhorro }, { count: cFinanciacion }] =
      await Promise.all([
        supabase.from('ordenes').select('id', { count: 'exact', head: true }).eq('cliente_id', id),
        supabase.from('cta_cte_movimientos').select('id', { count: 'exact', head: true }).eq('cliente_id', id),
        supabase.from('reparaciones').select('id', { count: 'exact', head: true }).eq('cliente_id', id),
        supabase.from('canjes').select('id', { count: 'exact', head: true }).eq('cliente_id', id),
        supabase.from('planes_ahorro').select('id', { count: 'exact', head: true }).eq('cliente_id', id),
        supabase.from('financiacion_planes').select('id', { count: 'exact', head: true }).eq('cliente_id', id),
      ]);
    const tieneOperaciones =
      (cOrdenes ?? 0) > 0 || (cMovs ?? 0) > 0 || (cRep ?? 0) > 0 || (cCanjes ?? 0) > 0 || (cPlanAhorro ?? 0) > 0 || (cFinanciacion ?? 0) > 0;
    if (tieneOperaciones) {
      setError(
        t(
          'Este cliente tiene ventas, reparaciones, cuenta corriente u otras operaciones registradas — no se puede eliminar para no perder ese historial. Si ya no lo usás, podés dejarlo así: no molesta en la lista.'
        )
      );
      setGuardando(false);
      return;
    }

    const { error: deleteError } = await supabase.from('clientes').delete().eq('id', id);
    if (deleteError) {
      setError(`${t('No pudimos eliminar:')} ` + deleteError.message);
      setGuardando(false);
      return;
    }
    await registrarAuditoria(supabase, {
      accion: `eliminó al cliente ${c.nombre} ${c.apellido || ''}`.trim().replace(/\s+/g, ' '),
      entidad: 'cliente',
      entidadId: c.id,
    });
    router.push('/clientes');
    router.refresh();
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('Cargando...')}</p>
      </main>
    );
  }

  if (!c) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-muted dark:text-dark-text-secondary">{t('No encontramos ese cliente.')}</p>
        <Link href="/clientes" className="text-sm text-accent dark:text-dark-accent underline">
          {t('Volver a clientes')}
        </Link>
      </main>
    );
  }

  const fmt = (n: number) => `${moneda}${formatearMonto(n, locale)}`;
  const colorSaldo = saldo > 0.009 ? (vencido > 0 ? 'text-bad' : 'text-warn') : saldo < -0.009 ? 'text-good' : '';

  // Link del portal de autoconsulta (solo si ya tiene token — necesita el
  // SQL del portal corrido). El cliente entra y ve su cuenta sin login.
  const portalUrl =
    c.portal_token && typeof window !== 'undefined' ? `${window.location.origin}/cuenta/${c.portal_token}` : '';

  // Extracto listo para mandar por WhatsApp de un toque (reusa el mismo
  // helper que las boletas y Servicio Técnico). El empleado solo aprieta
  // "Enviar" en WhatsApp.
  const mensajeExtracto = () => {
    const lineas = extracto
      .slice(0, 6)
      .map((m) => {
        const signo = m.tipo === 'cargo' ? '+' : '−';
        const et =
          m.concepto === 'venta'
            ? t('Compra')
            : m.concepto === 'pago'
            ? t('Pago')
            : m.concepto === 'nota_credito'
            ? t('Nota de crédito')
            : t('Ajuste');
        return `• ${new Date(m.fecha).toLocaleDateString(locale)} ${et}: ${signo}${fmt(m.monto)}`;
      })
      .join('\n');
    const estadoTxt =
      saldo > 0.009
        ? `${t('Tu saldo pendiente es')} ${fmt(saldo)}.`
        : saldo < -0.009
        ? `${t('Tenés un saldo a favor de')} ${fmt(Math.abs(saldo))}.`
        : t('Tu cuenta está al día. ¡Gracias!');
    return `${t('Hola')} ${c.nombre}! ${t('Te paso el resumen de tu cuenta')}${negocioNombre ? ` ${t('en')} ${negocioNombre}` : ''}:\n\n${estadoTxt}${
      lineas ? `\n\n${t('Últimos movimientos:')}\n${lineas}` : ''
    }${portalUrl ? `\n\n${t('Podés ver tu cuenta actualizada cuando quieras acá:')}\n${portalUrl}` : ''}`;
  };
  const linkExtracto = armarLinkWhatsApp(c.telefono, mensajeExtracto(), codigoPais);

  // Recordatorio de cobranza manual desde la ficha (además del que ya existe
  // en Cuentas por cobrar): usa la misma plantilla editable, sin depender de
  // la próxima cuota — alcanza con el saldo actual del cliente.
  const linkRecordatorio =
    saldo > 0.009
      ? armarLinkWhatsApp(
          c.telefono,
          textoMensaje(
            plantillas,
            'recordatorio_cobranza',
            { cliente: c.nombre, monto: fmt(saldo), fecha: '' },
            mensajeRecordatorioCobranza(c.nombre, fmt(saldo), null, t)
          ),
          codigoPais
        )
      : null;

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <Link href="/clientes" className="text-2xl leading-none">
          &larr;
        </Link>
        <span className="text-lg font-medium mr-auto">
          {c.nombre} {c.apellido || ''}
        </span>
        {(c.cta_cte_habilitada || Math.abs(saldo) > 0.009) && (
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${infoEstado.fondo}`}>{infoEstado.label}</span>
        )}
      </header>

      {error && <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{error}</p>}
      {movimientosError && (
        <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">
          {t('No pudimos cargar los movimientos de cuenta corriente — el saldo de abajo puede no ser real. Recargá la página.')}
        </p>
      )}

      <div className="flex items-center gap-1.5 text-sm overflow-x-auto">
        {(['cuenta', 'financiacion', 'compras', 'servicio', 'datos'] as const).map((tabId) => (
          <button
            key={tabId}
            onClick={() => setTab(tabId)}
            className={`flex-1 whitespace-nowrap rounded-xl py-2 px-2 font-medium ${
              tab === tabId
                ? 'bg-accent dark:bg-dark-accent text-white'
                : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
            }`}
          >
            {tabId === 'cuenta'
              ? t('Cuenta cte.')
              : tabId === 'financiacion'
              ? t('Financiaciones')
              : tabId === 'compras'
              ? t('Compras')
              : tabId === 'servicio'
              ? t('Servicio Téc.')
              : t('Datos')}
          </button>
        ))}
      </div>

      {tab === 'cuenta' && (
        <div className="flex flex-col gap-4">
          {/* Resumen */}
          <div className="rounded-2xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-4 flex flex-col gap-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-muted dark:text-dark-text-secondary uppercase tracking-wide font-semibold">
                  {saldo < -0.009 ? t('Saldo a favor') : t('Saldo actual')}
                </p>
                <p className={`text-3xl font-display font-semibold leading-none mt-1 ${colorSaldo}`}>{fmt(Math.abs(saldo))}</p>
              </div>
              {diasMora != null && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-bad/10 text-bad">
                  {t('Vencido hace')} {diasMora} {t('días')}
                </span>
              )}
            </div>

            {c.cta_cte_habilitada && c.limite_credito != null && (
              <div>
                <div className="flex justify-between text-xs text-muted dark:text-dark-text-secondary mb-1">
                  <span>{t('Crédito usado')}</span>
                  <span>
                    {fmt(Math.max(0, saldo))} / {fmt(c.limite_credito)}
                    {disponible != null && disponible > 0 ? ` · ${t('disponible')} ${fmt(disponible)}` : ''}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-canvas dark:bg-dark-bg overflow-hidden border border-border dark:border-dark-border">
                  <div
                    className={`h-full ${usoLimite >= 100 ? 'bg-bad' : usoLimite >= 80 ? 'bg-warn' : 'bg-accent dark:bg-dark-accent'}`}
                    style={{ width: `${usoLimite}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                onClick={abrirRegistrarPago}
                className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors px-4 py-2 text-sm font-medium text-white"
              >
                💸 {t('Registrar pago')}
              </button>
              <Link
                href={`/ordenes/nueva?clienteId=${id}`}
                className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
              >
                🧾 {t('Nueva venta')}
              </Link>
              <a
                href={linkExtracto}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
              >
                📤 {t('Enviar extracto')}
              </a>
              {linkRecordatorio && (
                <a
                  href={linkRecordatorio}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
                >
                  ⏰ {t('Recordar cobranza')}
                </a>
              )}
              {portalUrl && (
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(portalUrl);
                    setLinkCopiado(true);
                    setTimeout(() => setLinkCopiado(false), 2000);
                  }}
                  className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
                >
                  {linkCopiado ? `✓ ${t('Link copiado')}` : `🔗 ${t('Portal del cliente')}`}
                </button>
              )}
              <button
                onClick={abrirAjuste}
                className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
              >
                🔄 {t('Ajuste / Nota de crédito')}
              </button>
              <button
                onClick={() => setConfigAbierta((v) => !v)}
                className="rounded-xl border border-border dark:border-dark-border px-4 py-2 text-sm font-medium"
              >
                🎚️ {c.cta_cte_habilitada ? t('Editar crédito') : t('Habilitar crédito')}
              </button>
            </div>
          </div>

          {/* Configuración de crédito */}
          {configAbierta && (
            <div className="rounded-2xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-4 flex flex-col gap-3">
              <p className="text-sm font-semibold">{t('Configuración de crédito')}</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={credHabilitada} onChange={(e) => setCredHabilitada(e.target.checked)} className="h-5 w-5 accent-ink" />
                <span className="text-sm">{t('Habilitar cuenta corriente (permitir venderle fiado)')}</span>
              </label>
              {credHabilitada && (
                <>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Límite de crédito (vacío = sin límite)')}</label>
                      <input value={credLimite} onChange={(e) => setCredLimite(sanitizarDecimal(e.target.value))} inputMode="decimal" placeholder={t('Sin límite')} className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm" />
                    </div>
                    <div className="w-32">
                      <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Vencimiento (días)')}</label>
                      <input value={credPlazo} onChange={(e) => setCredPlazo(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="30" className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={credSuspendido} onChange={(e) => setCredSuspendido(e.target.checked)} className="h-5 w-5 accent-ink" />
                    <span className="text-sm">{t('Suspendido (no permitir nuevas ventas a crédito)')}</span>
                  </label>
                  <textarea value={credObs} onChange={(e) => setCredObs(e.target.value)} rows={2} placeholder={t('Observaciones (opcional)')} className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm" />
                </>
              )}
              <button
                disabled={guardandoCredito}
                onClick={guardarCredito}
                className="rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                {guardandoCredito ? t('Guardando...') : t('Guardar')}
              </button>
            </div>
          )}

          {/* Extracto */}
          <div>
            <p className="text-sm font-semibold mb-2">{t('Movimientos')}</p>
            {extracto.length === 0 ? (
              <p className="text-sm text-muted dark:text-dark-text-secondary text-center py-6">
                {t('Todavía no hay movimientos en la cuenta de este cliente.')}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {extracto.map((m) => {
                  const esCargo = m.tipo === 'cargo';
                  return (
                    <div key={m.id} className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium capitalize truncate">
                          {m.concepto === 'venta' ? t('Venta a cuenta corriente') : m.concepto === 'pago' ? t('Pago recibido') : m.concepto.replace('_', ' ')}
                        </p>
                        <p className="text-xs text-muted dark:text-dark-text-secondary">
                          {formatearFechaHora(m.fecha, locale)}
                          {esCargo && m.vencimiento ? ` · ${t('vence')} ${new Date(m.vencimiento + 'T00:00:00').toLocaleDateString(locale)}` : ''}
                        </p>
                        <p className="text-xs text-muted dark:text-dark-text-secondary truncate">
                          {[
                            m.pagos?.medio ? medioLabel(m.pagos.medio, t) : null,
                            m.registrado_por_nombre,
                            m.sucursal_id ? sucursales.find((s) => s.id === m.sucursal_id)?.nombre : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {m.observacion && <p className="text-xs text-muted dark:text-dark-text-secondary truncate">{m.observacion}</p>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-sm font-semibold ${esCargo ? 'text-bad' : 'text-good'}`}>
                          {esCargo ? '+' : '−'}
                          {fmt(m.monto)}
                        </p>
                        <p className="text-[11px] text-muted dark:text-dark-text-secondary">{t('saldo')} {fmt(m.saldoAcum)}</p>
                        <div className="flex items-center gap-2 justify-end mt-0.5">
                          {m.orden_id && (
                            <Link href={`/ordenes/${m.orden_id}`} className="text-[10px] text-accent dark:text-dark-accent underline">
                              {t('Ver orden')}
                            </Link>
                          )}
                          <Link href={`/clientes/${id}/comprobante/${m.id}`} className="text-[10px] text-accent dark:text-dark-accent underline">
                            {t('Comprobante')}
                          </Link>
                          {puedeCorregirPagos && m.concepto === 'pago' && m.pago_id && !m.anulado && tienePermiso(actor, 'gestionar_financiacion') && (
                            <button onClick={() => abrirCorregirPago(m)} className="text-[10px] text-accent dark:text-dark-accent underline">
                              {t('Editar monto')}
                            </button>
                          )}
                          {tienePermiso(actor, 'ajustar_financiacion') && (
                            <button onClick={() => anularMovimiento(m)} className="text-[10px] text-bad underline">
                              {t('Anular')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'financiacion' && (
        <FinanciacionCliente clienteId={String(id)} monedaCodigo={monedaCodigo} recargar={recargarFinanciacion} onCambio={() => cargarMovimientos()} />
      )}

      {tab === 'compras' && (
        <>
          {ordenesCompra.length > 0 && (
            <p className="text-xs text-muted dark:text-dark-text-secondary">{t('Total comprado histórico:')} {fmt(totalComprado)}</p>
          )}
          <ListaOrdenes ordenes={ordenesCompra} filtrarTipo={(tipo) => tipo !== 'trabajo'} vacio={t('Todavía no le hiciste ninguna venta a este cliente.')} moneda={moneda} />
        </>
      )}

      {tab === 'servicio' && (
        <ListaOrdenes ordenes={ordenesServicio} filtrarTipo={(tipo) => tipo === 'trabajo'} vacio={t('Todavía no le hiciste ningún arreglo a este cliente.')} moneda={moneda} />
      )}

      {tab === 'datos' && (
        <>
          <div className="flex flex-col gap-3">
            <Campo label={t('Nombre')} valor={c.nombre} onChange={(v) => campo('nombre', v)} />
            <Campo label={t('Apellido')} valor={c.apellido ?? ''} onChange={(v) => campo('apellido', v)} />
            <Campo label={t('Apodo (opcional)')} valor={c.apodo ?? ''} onChange={(v) => campo('apodo', v)} />
            <Campo label={t('Domicilio')} valor={c.domicilio ?? ''} onChange={(v) => campo('domicilio', v)} />
            <SelectorLocalidad label={t('Localidad / zona')} value={c.localidad ?? ''} onChange={(v) => campo('localidad', v)} />
            {conOrigen && sucursales.length > 0 ? (
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Sucursal de origen')}</label>
                <select
                  value={c.sucursal_origen_id ?? ''}
                  onChange={(e) => campoOpcional('sucursal_origen_id', e.target.value || null)}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
                >
                  <option value="">{t('Sin sucursal asignada')}</option>
                  {sucursales.map((s) => (
                    <option key={s.id} value={s.id}>
                      🏬 {s.nombre}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              c.sucursal_origen_id &&
              sucursales.length > 1 && (
                <p className="text-xs text-muted dark:text-dark-text-secondary">
                  {t('Sucursal de origen')}: 🏬 {sucursales.find((s) => s.id === c.sucursal_origen_id)?.nombre ?? '—'}
                </p>
              )
            )}
            <Campo label="Email" valor={c.email ?? ''} onChange={(v) => campo('email', v)} />
            <Campo label={t('Teléfono')} valor={c.telefono ?? ''} onChange={(v) => campo('telefono', v)} />
            <Campo label="DNI" valor={c.dni ?? ''} onChange={(v) => campo('dni', v)} />
          </div>

          {conDatosCobro && (
            <div className="flex flex-col gap-3 rounded-2xl border border-border dark:border-dark-border p-4">
              <p className="text-sm font-semibold">{t('Datos de cobro')}</p>
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Fuente de ingreso')}</label>
                <select
                  value={c.fuente_ingreso ?? ''}
                  onChange={(e) => campoOpcional('fuente_ingreso', e.target.value || null)}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
                >
                  <option value="">{t('Sin definir')}</option>
                  {FUENTES_INGRESO.map((f) => (
                    <option key={f.clave} value={f.clave}>
                      {t(f.etiqueta)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Día de cobro del cliente (1 a 31)')}</label>
                <input
                  value={diaTexto}
                  onChange={(e) => {
                    const texto = e.target.value.replace(/\D/g, '').slice(0, 2);
                    setDiaTexto(texto);
                    const n = parseInt(texto, 10);
                    campoOpcional('dia_cobro', Number.isFinite(n) && n >= 1 && n <= 31 ? n : null);
                  }}
                  inputMode="numeric"
                  placeholder={t('Ej.: 5')}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
                />
                {diaTexto !== '' && (parseInt(diaTexto, 10) < 1 || parseInt(diaTexto, 10) > 31) && (
                  <p className="text-xs text-bad mt-1">{t('Poné un día del 1 al 31 (si lo dejás así no se guarda).')}</p>
                )}
                {(() => {
                  const efectivo = diaDeCobro(c, cronograma);
                  const usaCronograma = !!c.fuente_ingreso && FUENTES_CON_CRONOGRAMA.includes(c.fuente_ingreso);
                  if (c.dia_cobro == null && efectivo?.origen === 'cronograma') {
                    return (
                      <p className="text-xs text-good mt-1">
                        {t('Sin día cargado: se usa el del cronograma por DNI')} ({t('DNI termina en')} {terminacionDni(c.dni)}) → {t('día')} {efectivo.dia}.
                      </p>
                    );
                  }
                  if (usaCronograma && c.dia_cobro == null) {
                    return (
                      <p className="text-xs text-muted dark:text-dark-text-secondary mt-1">
                        {cronograma === null
                          ? t('Para jubilaciones y AUH podés cargar el cronograma por terminación de DNI en Configuración → Cronograma de cobro.')
                          : terminacionDni(c.dni) == null
                            ? t('Cargá el DNI para tomar el día del cronograma según su terminación.')
                            : t('No hay día cargado para esa terminación de DNI en Configuración → Cronograma de cobro.')}
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Rango de pago pactado')}</label>
                <select
                  value={c.rango_pago ?? ''}
                  onChange={(e) => campoOpcional('rango_pago', e.target.value || null)}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
                >
                  <option value="">{t('Sin definir')}</option>
                  {RANGOS_PAGO.map((r) => (
                    <option key={r} value={r}>
                      {t('Del')} {r.replace('-', ` ${t('al')} `)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Calidad del cliente')}</label>
                <div className="flex gap-2">
                  {CALIFICACIONES.map((q) => (
                    <button
                      key={q.clave}
                      type="button"
                      onClick={() => campoOpcional('calificacion', c.calificacion === q.clave ? null : q.clave)}
                      className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium ${
                        c.calificacion === q.clave
                          ? q.clave === 'bueno'
                            ? 'bg-good/10 border-good text-good'
                            : q.clave === 'regular'
                              ? 'bg-warn/10 border-warn text-warn'
                              : 'bg-bad/10 border-bad text-bad'
                          : 'border-border dark:border-dark-border text-muted dark:text-dark-text-secondary'
                      }`}
                    >
                      {t(q.etiqueta)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Observaciones')}</label>
                <textarea
                  value={c.observaciones_cobro ?? ''}
                  onChange={(e) => campoOpcional('observaciones_cobro', e.target.value)}
                  rows={3}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
                />
              </div>
            </div>
          )}

          <button
            disabled={guardando}
            onClick={handleGuardar}
            className="w-full rounded-2xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-4 text-center text-base font-medium text-white disabled:opacity-40"
          >
            {guardando ? t('Guardando...') : t('Guardar cambios')}
          </button>
          {puedeEliminar && (
            <button
              disabled={guardando}
              onClick={handleEliminar}
              className="w-full rounded-2xl border border-bad/30 py-3 text-center text-sm font-medium text-bad disabled:opacity-40"
            >
              {t('Eliminar cliente')}
            </button>
          )}
        </>
      )}

      {/* Modal registrar pago */}
      {registrandoPago && (
        <div className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex items-center justify-center px-6" onClick={() => setRegistrandoPago(false)}>
          <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto bg-white dark:bg-dark-surface rounded-2xl shadow-elevated p-5 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-semibold">{t('Registrar pago de')} {c.nombre}</p>
            {saldo > 0 && <p className="text-xs text-muted dark:text-dark-text-secondary">{t('Debe')} {fmt(saldo)}.</p>}

            {(cuentaCorrientePuraPago > 0.009 || cuotasPendientesPago.length > 0) && (
              <div>
                <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('¿A qué se aplica este pago?')}</label>
                <div className="flex flex-col gap-1.5">
                  {cuentaCorrientePuraPago > 0.009 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPagoDestino('cuenta_corriente');
                        setPagoMonto(String(cuentaCorrientePuraPago));
                      }}
                      className={`text-left rounded-lg border px-3 py-2 text-sm ${
                        pagoDestino === 'cuenta_corriente' ? 'border-accent dark:border-dark-accent bg-accent-soft dark:bg-dark-accent-soft' : 'border-border dark:border-dark-border'
                      }`}
                    >
                      {t('Cuenta corriente (sin cuota puntual)')} — {fmt(cuentaCorrientePuraPago)}
                    </button>
                  )}
                  {cuotasPendientesPago.map((cu) => (
                    <button
                      key={cu.id}
                      type="button"
                      onClick={() => {
                        setPagoDestino(cu.id);
                        setPagoMonto(String(cu.saldo));
                      }}
                      className={`text-left rounded-lg border px-3 py-2 text-sm ${
                        pagoDestino === cu.id ? 'border-accent dark:border-dark-accent bg-accent-soft dark:bg-dark-accent-soft' : 'border-border dark:border-dark-border'
                      }`}
                    >
                      {t('Cuota')} {cu.numero} — {t('vence')} {new Date(cu.fecha_vencimiento + 'T00:00:00').toLocaleDateString(locale)} — {fmt(cu.saldo)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{pagoMedio === MEDIO_EQUIPO.codigo ? t('Valor que se le reconoce por el equipo') : t('Monto')}</label>
              <input value={pagoMonto} onChange={(e) => setPagoMonto(sanitizarDecimal(e.target.value))} inputMode="decimal" autoFocus placeholder="0" className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2.5 text-lg" />
            </div>
            <div>
              <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Medio de pago')}</label>
              <div className="flex flex-wrap gap-2">
                {[...mediosPagoVisibles(paisNegocio), MEDIO_EQUIPO].map((m) => (
                  <button key={m.codigo} onClick={() => setPagoMedio(m.codigo)} className={`rounded-lg px-3 py-2 text-sm font-medium ${pagoMedio === m.codigo ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'}`}>
                    {m.icono} {t(m.label)}
                  </button>
                ))}
              </div>
            </div>
            {pagoMedio === MEDIO_EQUIPO.codigo && <FormularioEquipoPago value={equipoPago} onChange={setEquipoPago} />}
            <textarea value={pagoObs} onChange={(e) => setPagoObs(e.target.value)} rows={2} placeholder={t('Observación (opcional)')} className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm" />
            <div className="flex gap-2">
              <button onClick={() => setRegistrandoPago(false)} className="flex-1 rounded-xl border border-border dark:border-dark-border py-2.5 text-sm font-medium">
                {t('Cancelar')}
              </button>
              <button
                disabled={guardandoPago || !pagoMonto || !pagoDestino}
                onClick={registrarPago}
                className="flex-1 rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {guardandoPago ? t('Guardando...') : t('Registrar')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal corregir el monto de un pago */}
      {corrigiendoPago && (
        <div className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex items-center justify-center px-6" onClick={() => !guardandoCorreccion && setCorrigiendoPago(null)}>
          <div className="w-full max-w-sm bg-white dark:bg-dark-surface rounded-2xl shadow-elevated p-5 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-semibold">{t('Corregir el monto del pago')}</p>
            <p className="text-xs text-muted dark:text-dark-text-secondary">
              {t('Monto actual')}: {fmt(corrigiendoPago.monto)}. {t('Se corrige todo junto: la cuenta del cliente, la caja y la boleta de este cobro.')}
            </p>
            {errorCorreccion && <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{errorCorreccion}</p>}
            <div>
              <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Monto correcto')}</label>
              <input
                value={montoCorregido}
                onChange={(e) => setMontoCorregido(sanitizarDecimal(e.target.value))}
                inputMode="decimal"
                autoFocus
                className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2.5 text-lg"
              />
            </div>
            <div className="flex gap-2">
              <button
                disabled={guardandoCorreccion}
                onClick={() => setCorrigiendoPago(null)}
                className="flex-1 rounded-xl border border-border dark:border-dark-border py-2.5 text-sm font-medium disabled:opacity-40"
              >
                {t('Cancelar')}
              </button>
              <button
                disabled={guardandoCorreccion || !montoCorregido}
                onClick={guardarCorreccionPago}
                className="flex-1 rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {guardandoCorreccion ? t('Guardando...') : t('Guardar monto')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal ajuste / nota de crédito */}
      {ajustando && (
        <div className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex items-center justify-center px-6" onClick={() => setAjustando(false)}>
          <div className="w-full max-w-sm bg-white dark:bg-dark-surface rounded-2xl shadow-elevated p-5 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-semibold">{t('Ajustar la cuenta de')} {c.nombre}</p>
            <div className="flex gap-2">
              <button
                onClick={() => setAjusteTipo('descuento')}
                className={`flex-1 rounded-lg py-2 text-sm font-medium ${ajusteTipo === 'descuento' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'}`}
              >
                {t('Descontar deuda')}
              </button>
              <button
                onClick={() => setAjusteTipo('cargo')}
                className={`flex-1 rounded-lg py-2 text-sm font-medium ${ajusteTipo === 'cargo' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'}`}
              >
                {t('Agregar deuda')}
              </button>
            </div>
            <p className="text-[11px] text-muted dark:text-dark-text-secondary">
              {ajusteTipo === 'descuento'
                ? t('Baja lo que te debe (nota de crédito, condonación, una devolución).')
                : t('Sube lo que te debe (por ejemplo un interés por mora o un ajuste).')}
            </p>
            <div>
              <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Monto')}</label>
              <input value={ajusteMonto} onChange={(e) => setAjusteMonto(sanitizarDecimal(e.target.value))} inputMode="decimal" autoFocus placeholder="0" className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2.5 text-lg" />
            </div>
            <textarea value={ajusteObs} onChange={(e) => setAjusteObs(e.target.value)} rows={2} placeholder={t('Motivo (recomendado)')} className="w-full bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm" />
            <div className="flex gap-2">
              <button onClick={() => setAjustando(false)} className="flex-1 rounded-xl border border-border dark:border-dark-border py-2.5 text-sm font-medium">
                {t('Cancelar')}
              </button>
              <button
                disabled={guardandoAjuste || !ajusteMonto}
                onClick={registrarAjuste}
                className="flex-1 rounded-xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {guardandoAjuste ? t('Guardando...') : t('Aplicar ajuste')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function ListaOrdenes({
  ordenes,
  filtrarTipo,
  vacio,
  moneda,
}: {
  ordenes: Orden[];
  filtrarTipo: (tipo: string) => boolean;
  vacio: string;
  moneda: string;
}) {
  const t = useT();
  const idioma = useIdioma();
  const locale = localeDe(idioma);
  if (ordenes.length === 0) {
    return <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-6">{vacio}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {ordenes.map((o) => {
        const items = o.orden_items.filter((i) => filtrarTipo(i.tipo));
        return (
          <Link
            key={o.id}
            href={`/ordenes/${o.id}`}
            className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center justify-between"
          >
            <div>
              <p className="text-sm font-medium">
                {items.length > 0 ? `${items[0].descripcion}${items.length > 1 ? ` +${items.length - 1}` : ''}` : t('Orden vacía')}
              </p>
              <p className="text-xs text-muted dark:text-dark-text-secondary">{new Date(o.created_at).toLocaleDateString(locale)}</p>
            </div>
            <div className="text-right">
              {o.total != null && <p className="text-sm font-medium">{moneda}{o.total.toLocaleString(locale)}</p>}
              <p className="text-xs text-muted dark:text-dark-text-secondary capitalize">{t(o.estado)}</p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function Campo({
  label,
  valor,
  onChange,
}: {
  label: string;
  valor: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{label}</label>
      <input
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
      />
    </div>
  );
}
