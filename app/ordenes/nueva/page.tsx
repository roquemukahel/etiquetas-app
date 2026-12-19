'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { useT } from '../../lib/idioma';
import { asegurarModelo, normalizarNombreModelo } from '../../lib/modelos';
import { TODOS_LOS_MODELOS_CATALOGO, compararModelosPorSalida } from '../../lib/catalogosMarcas';
import { camposRecibidoPor, camposRecibidoPorOperacion, registrarRecepcionEnHistorial } from '../../lib/recibidoPor';
import { obtenerTodasLasFilas } from '../../lib/db';
import { obtenerImagenesCarpetas, imagenPorNombreExacto } from '../../lib/carpetas';
import { obtenerDispositivosSenados } from '../../lib/planAhorro';
import { telefonoIncompleto } from '../../lib/telefono';
import { simboloMoneda } from '../../lib/monedas';
import { getActor, useActor, MENSAJE_ACTOR_REQUERIDO } from '../../lib/actor';
import { tienePermiso } from '../../lib/permisos';
import {
  mediosPagoVisibles,
  CUENTA_CORRIENTE,
  medioLabel,
  calcularSaldo,
  vencimientoDesdeHoy,
} from '../../lib/cuentaCorriente';
import { usePaisNegocio } from '../../lib/negocioPais';
import { planesActivos, interesDe, valorCuota, etiquetaCuotas } from '../../lib/cuotas';
import { crearPlanFinanciacion } from '../../lib/financiacion/servicio';
import { buscarClientesDuplicados, textoDuplicados, origenDeCliente } from '../../lib/clientesDuplicados';
import EtiquetaFinanciacion from '../../EtiquetaFinanciacion';
import { soportaMigracion } from '../../lib/migraciones';
import { resolverMaxCuotas, maximoDeCarrito, excedeGuia, mensajeAvisoGuia, aplicarModoPrecio, precioSegunModo, type MaxCuotas } from '../../lib/financiacionGuia';
import { generarCronograma, sumarMesConClamp, aFechaISO } from '../../lib/financiacion/motor';
import { decimalesMoneda } from '../../lib/monedas';
import { generarComisionesAccion } from '../../comisiones/acciones';
import { traducirConDetalle } from '../../lib/i18n/traducir';
import CampoFecha from '../../CampoFecha';
import { ITEMS_CHECKLIST_INGRESO, CAMPOS_DEPENDEN_MODULO, generarTextoCondicionIngreso, type TipoBloqueo, type TipoDispositivo } from '../../lib/reparaciones';
import CapturarBloqueo from '../../CapturarBloqueo';
import SelectorTipoDispositivo from '../../SelectorTipoDispositivo';
import SelectorColorAuto from '../../SelectorColorAuto';
import SelectorEstadoDispositivo from '../../SelectorEstadoDispositivo';
import { limpiarImei } from '../../lib/imei';
import { comprimirImagen } from '../../lib/comprimirImagen';
import { formatearMonto } from '../../lib/numeros';
import { redondearMonto, lineasConPrecioAnormal } from '../../lib/montos';
import { cajaDeVenta } from '../../lib/caja/motor';
import { registrarAuditoria } from '../../lib/auditoria';
import MiniaturaDispositivo from '../../MiniaturaDispositivo';
import CheckTri from '../../CheckTri';
import TextoCondicionGenerado from '../../TextoCondicionGenerado';
import { useSucursalActual } from '../../lib/sucursal';
import { falla, registrarFallo } from '../../lib/escritura';
import { OPCIONES_ALMACENAMIENTO, formatearGB } from '../../lib/almacenamiento';

type Dispositivo = {
  id: string;
  modelo: string | null;
  capacidad_gb: number | null;
  color: string | null;
  precio: number | null;
  costo: number | null;
  imei: string | null;
  salud_bateria: number | null;
  // Solo vienen si el negocio corrió financiacion_guia_cartera_supabase.sql.
  precio_lista?: number | null;
  financiacion_max_cuotas?: number | null;
  categoria_id?: string | null;
};

type Cliente = {
  id: string;
  nombre: string;
  apellido: string | null;
  telefono: string | null;
  cta_cte_habilitada?: boolean;
  limite_credito?: number | null;
  plazo_dias?: number | null;
  suspendido?: boolean;
};

type Vendedor = { id: string; nombre: string };
type Producto = {
  id: string;
  nombre: string;
  precio: number | null;
  costo: number | null;
  imagen_url: string | null;
  marca?: string | null;
  sku?: string | null;
  codigo_barras?: string | null;
  sucursal_id?: string | null;
  precio_lista?: number | null;
  financiacion_max_cuotas?: number | null;
  categoria_id?: string | null;
};
type Trabajo = { id: string; nombre: string; precio: number | null; imagen_url: string | null };

type CanjeCarrito = {
  tempId: string;
  modelo: string;
  capacidad_gb: number | null;
  color: string;
  imei: string;
  salud_bateria: string;
  monto: string;
  detalles: string;
  condicion: string;
  ubicacion_fisica: string;
};

type ItemCarrito = {
  tempId: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  dispositivoId?: string;
  productoId?: string | null; // producto de catálogo (para comisiones por producto)
  costo?: number | null; // snapshot del costo al vender (para comisión sobre ganancia)
  tipo: 'dispositivo' | 'producto' | 'trabajo';
  // Dos precios: el exclusivo (contado, transferencia, débito) y el de lista (financiación).
  // precioUnitario arranca en el que corresponde según cómo se paga y se cambia solo al
  // activar/desactivar la financiación (salvo que el vendedor lo haya tocado a mano).
  precioExclusivo?: number | null;
  precioLista?: number | null;
  // Hasta cuántas cuotas se puede financiar este ítem (null = sin guía; 0 = sin financiación).
  maxCuotas?: MaxCuotas;
};

// Un equipo candidato a derivarse a Servicio Técnico al confirmar la boleta.
// `desdeTrabajo` = es el equipo de la ficha técnica ("+ Servicio técnico"), el
// único que copia su checklist de ingreso a la reparación.
type Derivacion = {
  key: string;
  incluir: boolean;
  modelo: string;
  capacidad: number | null;
  color: string;
  imei: string;
  motivo: string;
  prioritario: boolean;
  desdeTrabajo: boolean;
  editar: boolean;
  tipoDispositivo: TipoDispositivo;
  tipoBloqueo: TipoBloqueo | '';
  codigoDesbloqueo: string;
  patronDesbloqueo: string;
  // Opcional — mismo destino (reparaciones_evidencias) que la carga de fotos
  // en la recepción de Servicio Técnico, para que se vean en el mismo lado
  // sin importar por dónde se cargó el equipo.
  fotos: string[];
};

const STORAGE_OPTIONS = OPCIONES_ALMACENAMIENTO;

function idTemporal() {
  return Math.random().toString(36).slice(2);
}

// Deja solo dígitos y UN separador decimal, aceptando punto o coma (la coma
// se pasa a punto). Así se pueden escribir precios con decimales (ej. 123.50)
// tanto en compu como en celular.
function sanitizarDecimal(s: string): string {
  let v = s.replace(',', '.').replace(/[^\d.]/g, '');
  const i = v.indexOf('.');
  if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '');
  return v;
}

// Input de precio/monto atado a un número pero que conserva lo que el usuario
// tipea (incluido el punto a medio escribir) — si se atara directo al número,
// al convertir "123." a 123 se borraría el punto y nunca se podría poner el
// decimal.
function InputDecimal({
  value,
  onChange,
  className,
  placeholder,
}: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
  placeholder?: string;
}) {
  const [texto, setTexto] = useState(value ? String(value) : '');
  useEffect(() => {
    if ((Number(texto) || 0) !== value) setTexto(value ? String(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      value={texto}
      inputMode="decimal"
      placeholder={placeholder}
      onChange={(e) => {
        const v = sanitizarDecimal(e.target.value);
        setTexto(v);
        onChange(Number(v) || 0);
      }}
      className={className}
    />
  );
}

// Tarjeta de un equipo a derivar a Servicio Técnico — la misma pinta se usa
// para el equipo de la ficha técnica (siempre se deriva, sin casillero) y
// para cada dispositivo vendido que se quiera derivar opcionalmente (con
// casillero). Evita mantener dos copias del bloque de checklist/bloqueo/
// fotos.
function DerivacionCard({
  der,
  t,
  mostrarCheckbox,
  onIncluirChange,
  onChange,
  cargandoFoto,
  onElegirFoto,
  onQuitarFoto,
}: {
  der: Derivacion;
  t: (s: string) => string;
  mostrarCheckbox: boolean;
  onIncluirChange?: (v: boolean) => void;
  onChange: (cambios: Partial<Derivacion>) => void;
  cargandoFoto: boolean;
  onElegirFoto: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onQuitarFoto: (idx: number) => void;
}) {
  const resumen = `${der.modelo}${der.capacidad ? ` · ${formatearGB(der.capacidad)}` : ''}${der.color ? ` · ${der.color}` : ''}${
    der.imei.trim() ? ` · IMEI ${der.imei.trim()}` : ''
  }`;
  return (
    <div
      className={`rounded-lg border p-3 flex flex-col gap-2 ${
        der.incluir
          ? 'bg-white/70 dark:bg-white/5 border-amber-300/70 dark:border-amber-400/30'
          : 'bg-transparent border-amber-200/60 dark:border-amber-400/15 opacity-70'
      }`}
    >
      <div className="flex items-start gap-2">
        <label className={`flex items-start gap-2 min-w-0 flex-1 ${mostrarCheckbox ? 'cursor-pointer' : ''}`}>
          {mostrarCheckbox && (
            <input
              type="checkbox"
              checked={der.incluir}
              onChange={(e) => onIncluirChange?.(e.target.checked)}
              className="h-4 w-4 accent-amber-500 mt-0.5 shrink-0"
            />
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-amber-950 dark:text-amber-100 break-words">
              {der.modelo.trim() ? resumen : t('Equipo a cargar')}
            </span>
            {der.desdeTrabajo && (
              <span className="block text-[11px] text-amber-700/80 dark:text-amber-300/70">
                {t('Va a Servicio Técnico automáticamente al confirmar la orden (lleva su checklist)')}
              </span>
            )}
          </span>
        </label>
        {der.incluir && der.modelo.trim() && !der.editar && (
          <button type="button" onClick={() => onChange({ editar: true })} className="shrink-0 text-xs text-amber-800 dark:text-amber-300 underline">
            {t('Cambiar')}
          </button>
        )}
      </div>

      {der.incluir && (
        <div className={`flex flex-col gap-2 ${mostrarCheckbox ? 'pl-6' : ''}`}>
          {(der.editar || !der.modelo.trim()) && (
            <>
              <SelectorTipoDispositivo value={der.tipoDispositivo} onChange={(v) => onChange({ tipoDispositivo: v })} />
              <input
                value={der.modelo}
                onChange={(e) => onChange({ modelo: e.target.value })}
                placeholder={t('Modelo del equipo (ej. iPhone 14)')}
                className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                {STORAGE_OPTIONS.map((gb) => (
                  <button
                    key={gb}
                    type="button"
                    onClick={() => onChange({ capacidad: gb })}
                    className={`flex-1 rounded-lg py-2 text-xs font-medium ${
                      der.capacidad === gb ? 'bg-amber-400 text-amber-950' : 'border border-border dark:border-dark-border'
                    }`}
                  >
                    {formatearGB(gb)}
                  </button>
                ))}
              </div>
              <SelectorColorAuto modelo={der.modelo} value={der.color} onChange={(v) => onChange({ color: v })} />
              <input
                value={der.imei}
                onChange={(e) => onChange({ imei: e.target.value })}
                placeholder={t('IMEI (opcional)')}
                className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm font-mono"
              />
              <CapturarBloqueo
                tipoBloqueo={der.tipoBloqueo}
                onTipoBloqueoChange={(v) => onChange({ tipoBloqueo: v })}
                codigo={der.codigoDesbloqueo}
                onCodigoChange={(v) => onChange({ codigoDesbloqueo: v })}
                patron={der.patronDesbloqueo}
                onPatronChange={(v) => onChange({ patronDesbloqueo: v })}
              />
            </>
          )}
          <input
            value={der.motivo}
            onChange={(e) => onChange({ motivo: e.target.value })}
            placeholder={t('¿Qué se le hace? (ej. subir batería, cambiar módulo)')}
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={der.prioritario}
              onChange={(e) => onChange({ prioritario: e.target.checked })}
              className="h-4 w-4 accent-amber-500"
            />
            <span className="text-amber-900 dark:text-amber-200">{t('Prioritario — el cliente está esperando')}</span>
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-amber-900 dark:text-amber-200">{t('Fotos de evidencia (opcional)')}</span>
            {der.fotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {der.fotos.map((foto, idx) => (
                  <div key={idx} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={foto} alt="" className="h-16 w-16 rounded-lg object-cover border border-border dark:border-dark-border" />
                    <button
                      type="button"
                      onClick={() => onQuitarFoto(idx)}
                      aria-label={t('Quitar')}
                      className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-bad text-white text-xs leading-5 text-center"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <label className="self-start rounded-lg border border-dashed border-amber-400 dark:border-amber-400/50 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-300 cursor-pointer">
              {cargandoFoto ? t('Cargando...') : `📷 ${t(der.fotos.length > 0 ? 'Agregar otra foto' : 'Sacar/elegir foto')}`}
              <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={onElegirFoto} disabled={cargandoFoto} />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NuevaOrden() {
  const router = useRouter();
  const supabase = crearClienteNavegador();
  const actorActual = useActor();
  const puedeVender = tienePermiso(actorActual, 'vender');
  const puedeRecibirServicioTecnico = tienePermiso(actorActual, 'recibir_servicio_tecnico');
  const puedeGestionarFinanciacion = tienePermiso(actorActual, 'gestionar_financiacion');
  const t = useT();
  const sucursalActual = useSucursalActual();
  const pais = usePaisNegocio();
  const medios = mediosPagoVisibles(pais);

  const [step, setStep] = useState<'cliente' | 'carrito' | 'confirmar'>('cliente');

  // --- cliente ---
  const [modoCliente, setModoCliente] = useState<'existente' | 'nuevo' | 'consumidor_final'>('existente');
  const [buscarCliente, setBuscarCliente] = useState('');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [clienteElegido, setClienteElegido] = useState<Cliente | null>(null);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoApellido, setNuevoApellido] = useState('');
  const [nuevoTelefono, setNuevoTelefono] = useState('');
  const [nuevoDomicilio, setNuevoDomicilio] = useState('');
  const [nuevoDni, setNuevoDni] = useState('');
  // Habilitar cuenta corriente sin salir de la venta — antes había que ir a
  // la ficha del cliente, habilitarla ahí, y volver a Nueva Orden. Es la
  // financiación "propia" del local (a diferencia de las cuotas con interés
  // fijo de más abajo): un límite y un plazo que decide el vendedor.
  const [habilitandoCta, setHabilitandoCta] = useState(false);
  const [limiteCtaInline, setLimiteCtaInline] = useState('');
  const [plazoCtaInline, setPlazoCtaInline] = useState('30');
  const [guardandoCtaInline, setGuardandoCtaInline] = useState(false);

  // --- carrito ---
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [panelAbierto, setPanelAbierto] = useState<'dispositivo' | 'producto' | 'trabajo' | null>(null);

  const [dispositivosStock, setDispositivosStock] = useState<Dispositivo[]>([]);
  const [carpetasStock, setCarpetasStock] = useState<string[]>([]);
  const [buscarDispositivo, setBuscarDispositivo] = useState('');
  // Equipos señados (Plan de ahorro con un dispositivo puntual reservado):
  // "señar" no toca dispositivos.en_stock (solo pasa a completar la venta,
  // ver senar_dispositivo_supabase.sql), así que sin este filtro un equipo
  // ya prometido a un cliente seguía apareciendo acá como disponible para
  // cualquier otro — pedido real de un cliente, dos personas terminaban
  // llevándose (o creyendo llevarse) el mismo equipo.
  const [dispositivosSenados, setDispositivosSenados] = useState<Set<string>>(new Set());
  const [buscarProducto, setBuscarProducto] = useState('');
  const [modoDispositivo, setModoDispositivo] = useState<'stock' | 'nuevo'>('stock');
  const [nuevoModelo, setNuevoModelo] = useState('');
  const [nuevaCapacidad, setNuevaCapacidad] = useState<number | null>(null);
  const [nuevoColor, setNuevoColor] = useState('');
  const [nuevoEstadoDispositivo, setNuevoEstadoDispositivo] = useState('usado');
  const [nuevoPrecioDispositivo, setNuevoPrecioDispositivo] = useState('');
  const [nuevoImeiDispositivo, setNuevoImeiDispositivo] = useState('');
  const [cargandoDispositivo, setCargandoDispositivo] = useState(false);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [modoProducto, setModoProducto] = useState<'catalogo' | 'manual'>('catalogo');
  const [productoManualNombre, setProductoManualNombre] = useState('');
  const [productoManualPrecio, setProductoManualPrecio] = useState('');
  const [productoManualCantidad, setProductoManualCantidad] = useState('1');

  const [trabajos, setTrabajos] = useState<Trabajo[]>([]);
  const [modoTrabajo, setModoTrabajo] = useState<'catalogo' | 'manual'>('catalogo');
  const [trabajoManualNombre, setTrabajoManualNombre] = useState('');
  const [trabajoManualPrecio, setTrabajoManualPrecio] = useState('');
  const [trabajoModelo, setTrabajoModelo] = useState('');
  // A diferencia de "Cargar dispositivo nuevo" (que sí depende de qué marcas
  // el negocio activó para vender), describir a qué equipo corresponde un
  // TRABAJO no debería depender de eso — se puede hacer un trabajo sobre un
  // Motorola, o cualquier modelo del catálogo, aunque el negocio no venda
  // esa marca. Se arma sumando el catálogo completo a las carpetas de stock
  // ya creadas, sin duplicar los que ya están en las dos listas.
  const carpetasStockTrabajo = useMemo(() => {
    const yaEnStock = new Set(carpetasStock.map((m) => m.toLowerCase()));
    return [...carpetasStock, ...TODOS_LOS_MODELOS_CATALOGO.filter((m) => !yaEnStock.has(m.toLowerCase()))];
  }, [carpetasStock]);
  const [trabajoImei, setTrabajoImei] = useState('');
  const [trabajoColor, setTrabajoColor] = useState('');
  // Datos del equipo de servicio técnico (modelo/imei/color + checklist),
  // capturados al agregar el trabajo, para guardarlos en la orden y que al
  // derivar a Servicio Técnico NO haya que recargar nada.
  const [checklistOrden, setChecklistOrden] = useState<Record<string, unknown> | null>(null);

  // Derivar a Servicio Técnico al confirmar la boleta, para dispositivos
  // VENDIDOS (ej. subir batería de un equipo que el cliente ya compró) — acá
  // sí es una decisión del vendedor, por eso sigue siendo opcional con
  // casillero. Lista: un candidato por cada dispositivo vendido, para poder
  // derivar varios de una misma boleta.
  const [derivarActivo, setDerivarActivo] = useState(false);
  const [derivaciones, setDerivaciones] = useState<Derivacion[]>([]);
  // El equipo de la ficha técnica ("+ Servicio técnico") NO es opcional: si
  // se cargó un trabajo de recepción, siempre va a Servicio Técnico al
  // confirmar — pedido real de un cliente ("no tiene sentido tildar un
  // cartel para algo que obviamente se deriva"). Se arma solo a partir de
  // checklistOrden, sin casillero.
  const [derivacionTrabajo, setDerivacionTrabajo] = useState<Derivacion | null>(null);
  const [cargandoFotoTrabajo, setCargandoFotoTrabajo] = useState(false);
  const [cargandoFotoDerivacion, setCargandoFotoDerivacion] = useState<string | null>(null);

  // Checklist de recepción para el equipo que se deja a reparar acá mismo
  // (venta directa, sin pasar por el circuito completo de Servicio
  // Técnico) — mismo cuadro que en esa sección. De acá sale el texto que
  // se agrega a la nota de la boleta al sumar el trabajo al carrito.
  const [trabajoEnciende, setTrabajoEnciende] = useState<boolean | null>(null);
  const [trabajoPantalla, setTrabajoPantalla] = useState('');
  const [trabajoChecklist, setTrabajoChecklist] = useState<Record<string, boolean | null>>({});
  const [trabajoHumedad, setTrabajoHumedad] = useState<boolean | null>(null);
  const [trabajoExcepcionGarantia, setTrabajoExcepcionGarantia] = useState('');
  // Default 'celular' para no cambiar el comportamiento de nadie que no
  // toque este selector — igual que en los otros 3 puntos donde se recibe
  // un equipo. Sin esto, el checklist técnico (cámaras, Face ID, MagSafe)
  // salía siempre, aunque el trabajo fuera para una notebook o un parlante.
  const [trabajoTipoDispositivo, setTrabajoTipoDispositivo] = useState<TipoDispositivo>('celular');

  // --- confirmar ---
  const [vendedores, setVendedores] = useState<Vendedor[]>([]);
  const [vendedorId, setVendedorId] = useState('');
  // Cobro. En modo simple, un solo medio cubre todo el total. En modo
  // mixto, se reparte el total en varias líneas (medio + monto), y una de
  // ellas puede ser "Cuenta corriente" (que en vez de plata genera deuda).
  const [medioSimple, setMedioSimple] = useState<string>('efectivo');
  const [pagoMixto, setPagoMixto] = useState(false);
  const [lineasPago, setLineasPago] = useState<{ tempId: string; medio: string; monto: string }[]>([]);
  const [saldoCliente, setSaldoCliente] = useState(0);
  // Si la consulta del saldo falla, NO hay que asumir saldo 0 — eso
  // habilitaría crédito de más a un cliente que en realidad está al límite
  // (o suspendido). Bloquea "Cuenta corriente" como medio hasta confirmarlo.
  const [saldoClienteError, setSaldoClienteError] = useState(false);
  const [anticipo, setAnticipo] = useState('');
  const [impuesto, setImpuesto] = useState('');
  // IGTF (Venezuela): 3% sobre ventas en moneda extranjera (USD), no sobre
  // bolívares. null = todavía sigue la sugerencia automática (según la
  // moneda elegida); true/false = el vendedor lo tocó a mano para esta venta
  // y su elección manda, aunque después cambie la moneda.
  const [igtfManual, setIgtfManual] = useState<boolean | null>(null);
  const [nota, setNota] = useState('');
  const [incluirGarantia, setIncluirGarantia] = useState(true);

  // Financiación propia en cuotas (con cronograma y vencimientos propios —
  // distinta del recargo fijo de "Plan de pago" de más arriba). Solo tiene
  // sentido si una parte de la venta queda en cuenta corriente: en vez de un
  // solo cargo grande, genera un cargo por cuota, cada uno con su vencimiento.
  const [financiarActivo, setFinanciarActivo] = useState(false);
  // Guía de financiación por producto/categoría: si se ponen más cuotas que las permitidas
  // se avisa y se pide un motivo para seguir (no bloquea la venta).
  const [guiaCategorias, setGuiaCategorias] = useState<Map<string, number | null>>(new Map());
  const [motivoFueraGuia, setMotivoFueraGuia] = useState('');
  // Cuotas vencidas del cliente elegido (de todas las sucursales), para tenerlas a la vista
  // antes de darle un crédito nuevo.
  const [vencidasCliente, setVencidasCliente] = useState<{ cuotas: number; monto: number } | null>(null);
  const [financiarCuotas, setFinanciarCuotas] = useState('3');
  const [financiarPrimeraFecha, setFinanciarPrimeraFecha] = useState('');
  // Recargo propio de ESTA financiación (a diferencia de "Impuesto %", que es
  // general y se aplica a toda la venta antes de restar anticipo/canje) — se
  // calcula solo sobre lo que efectivamente queda financiado, DESPUÉS de
  // restar anticipo y canje. Antes no existía este campo y los negocios que
  // financiaban "a mano" usaban Impuesto% con ese fin, lo que inflaba TODA la
  // venta (incluida la parte ya cobrada de contado) en vez de solo el saldo:
  // con anticipo $420 sobre una venta de $730 y 25% de recargo, el sistema
  // cobraba el 25% sobre los $730 en vez de sobre los $310 que quedaban a
  // cuenta corriente.
  const [recargoFinanciacion, setRecargoFinanciacion] = useState('');

  // --- plan canje ---
  const [canjeActivo, setCanjeActivo] = useState(false);
  const [canjesCarrito, setCanjesCarrito] = useState<CanjeCarrito[]>([]);
  const [canjeModelo, setCanjeModelo] = useState('');
  const [canjeCapacidad, setCanjeCapacidad] = useState<number | null>(null);
  const [canjeColor, setCanjeColor] = useState('');
  const [canjeImei, setCanjeImei] = useState('');
  const [canjeBateria, setCanjeBateria] = useState('');
  const [canjeMonto, setCanjeMonto] = useState('');
  const [canjeDetalles, setCanjeDetalles] = useState('');
  const [canjeCondicion, setCanjeCondicion] = useState('usado');
  const [canjeUbicacion, setCanjeUbicacion] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [garantiaDias, setGarantiaDias] = useState<number | null>(null);
  const [interesCuotas, setInteresCuotas] = useState<Record<string, number> | null>(null);
  // 0 = Contado (paga ahora, sin recargo). 1+ = financiado en cuotas (1 cuota =
  // a ~1 mes, con recargo). Ver app/lib/cuotas.ts.
  const [cuotasElegidas, setCuotasElegidas] = useState(0);
  // Minorista/mayorista: clasifica la venta (para comisiones). Default minorista.
  const [tipoVenta, setTipoVenta] = useState<'minorista' | 'mayorista'>('minorista');
  const [comisionesActivas, setComisionesActivas] = useState(false);
  const [mostrarTipoVenta, setMostrarTipoVenta] = useState(true);
  const [imagenesCarpetas, setImagenesCarpetas] = useState<Map<string, string>>(new Map());
  const [monedasDisponibles, setMonedasDisponibles] = useState<string[]>(['ARS']);
  const [monedaOrden, setMonedaOrden] = useState('ARS');
  const [tipoCambio, setTipoCambio] = useState<number | null>(null);
  // Cómo se muestra el monto en la BOLETA (la orden siempre queda en la
  // moneda principal → Estadísticas siempre en la principal). 'principal' =
  // solo US$, 'ambas' = US$ + una línea de referencia en pesos. ("solo
  // pesos" existió y se sacó: convertía cada línea con un factor derivado
  // del total, y esa cuenta no cerraba bien apenas había anticipo/canje/
  // cuotas de por medio.)
  const [boletaMoneda, setBoletaMoneda] = useState<'principal' | 'ambas'>('principal');
  const [montoSecundario, setMontoSecundario] = useState('');
  const [montoSecundarioTocado, setMontoSecundarioTocado] = useState(false);
  const muestraSecundaria = boletaMoneda !== 'principal';

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: perfil } = await supabase
        .from('perfiles')
        .select('negocios ( garantia_dias, moneda, monedas_habilitadas, tipo_cambio, interes_cuotas, comisiones_activas, mostrar_tipo_venta )')
        .eq('id', user.id)
        .single();
      setGarantiaDias((perfil as any)?.negocios?.garantia_dias ?? null);
      setInteresCuotas((perfil as any)?.negocios?.interes_cuotas ?? null);
      const negocio = (perfil as any)?.negocios;
      const monedas: string[] = negocio?.monedas_habilitadas?.length ? negocio.monedas_habilitadas : ['ARS'];
      setMonedasDisponibles(monedas);
      setMonedaOrden(negocio?.moneda || monedas[0]);
      setTipoCambio(negocio?.tipo_cambio ?? null);
      setComisionesActivas(!!negocio?.comisiones_activas);
      setMostrarTipoVenta(negocio?.mostrar_tipo_venta ?? true);
    })();
    (async () => {
      const data = await obtenerTodasLasFilas<Cliente>(
        supabase,
        'clientes',
        'id, nombre, apellido, telefono, cta_cte_habilitada, limite_credito, plazo_dias, suspendido'
      );
      setClientes(data);
      // Si se llega acá desde "Nueva venta" en la ficha de un cliente
      // (?clienteId=...), ese cliente ya viene elegido — no tiene sentido
      // hacerlo elegir de nuevo. Se lee de window (no useSearchParams) para
      // no depender de un Suspense boundary, mismo criterio ya usado en
      // stock/nuevo, servicio-tecnico y admin/negocios.
      const clienteIdPreseleccionado = new URLSearchParams(window.location.search).get('clienteId');
      if (clienteIdPreseleccionado) {
        const match = data.find((c) => c.id === clienteIdPreseleccionado);
        if (match) {
          setClienteElegido(match);
          setStep('carrito');
        }
      }
    })();
    (async () => {
      // OJO: antes esto era un select() sin paginar. PostgREST corta en
      // 1000 filas por defecto sin avisar — con más de 1000 dispositivos
      // en stock, los que quedaban afuera de esa primera página eran
      // directamente invisibles acá (no se podían vender). obtenerTodasLasFilas
      // pagina hasta traer todo.
      const conGuia = await soportaMigracion(supabase, 'guiaFinanciacionDispositivos');
      const data = await obtenerTodasLasFilas<Dispositivo>(
        supabase,
        'dispositivos',
        'id, modelo, capacidad_gb, color, precio, costo, imei, salud_bateria' + (conGuia ? ', precio_lista, financiacion_max_cuotas, categoria_id' : ''),
        [],
        (q) => q.eq('en_stock', true)
      );
      setDispositivosStock(data);
      // Desde Standby > Vender (?dispositivoId=...) el equipo ya viene cargado en el carrito.
      const dispositivoPreseleccionado = new URLSearchParams(window.location.search).get('dispositivoId');
      const elegido = dispositivoPreseleccionado ? data.find((x) => x.id === dispositivoPreseleccionado) : null;
      if (elegido) agregarDispositivoDelStock(elegido);
      if (conGuia) {
        const { data: cats, error: errorCats } = await supabase.from('stock_categorias').select('id, financiacion_max_cuotas').limit(1000);
        if (!errorCats) setGuiaCategorias(new Map(((cats as { id: string; financiacion_max_cuotas: number | null }[]) ?? []).map((c) => [c.id, c.financiacion_max_cuotas])));
      }
    })();
    (async () => {
      setDispositivosSenados(await obtenerDispositivosSenados(supabase));
    })();
    (async () => {
      // Mismo bug que tenían los dispositivos (ver comentario arriba):
      // select() sin paginar se corta en 1000 filas sin avisar. Con un
      // catálogo de accesorios grande, los productos que quedaban afuera
      // de esa primera página no aparecían para vender.
      const conGuia = await soportaMigracion(supabase, 'guiaFinanciacion');
      const data = await obtenerTodasLasFilas<Producto>(
        supabase,
        'productos',
        'id, nombre, precio, costo, imagen_url, marca, sku, codigo_barras, sucursal_id' + (conGuia ? ', precio_lista, financiacion_max_cuotas, categoria_id' : '')
      );
      setProductos(data);
    })();
    (async () => {
      const { data } = await supabase.from('vendedores').select('*').order('nombre');
      setVendedores((data as Vendedor[]) ?? []);
    })();
    (async () => {
      const { data } = await supabase.from('trabajos').select('*').eq('activo', true).order('nombre');
      setTrabajos((data as Trabajo[]) ?? []);
    })();
    (async () => {
      const { data } = await supabase.from('modelos_stock').select('nombre').order('nombre');
      setCarpetasStock((data ?? []).map((m) => m.nombre).sort(compararModelosPorSalida));
    })();
    (async () => setImagenesCarpetas(await obtenerImagenesCarpetas(supabase)))();
  }, []);

  const clientesFiltrados = useMemo(() => {
    const q = buscarCliente.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter((c) =>
      [c.nombre, c.apellido, c.telefono].filter(Boolean).some((x) => x!.toLowerCase().includes(q))
    );
  }, [clientes, buscarCliente]);

  const idsEnCarrito = useMemo(
    () => new Set(carrito.map((i) => i.dispositivoId).filter(Boolean)),
    [carrito]
  );

  const dispositivosFiltrados = useMemo(() => {
    const q = buscarDispositivo.trim().toLowerCase();
    return dispositivosStock
      .filter((d) => !idsEnCarrito.has(d.id))
      .filter((d) => !dispositivosSenados.has(d.id))
      .filter((d) => !q || [d.modelo, d.imei].filter(Boolean).some((c) => c!.toLowerCase().includes(q)))
      .sort((a, b) => compararModelosPorSalida(a.modelo ?? '', b.modelo ?? '') || (a.capacidad_gb ?? 0) - (b.capacidad_gb ?? 0));
  }, [dispositivosStock, buscarDispositivo, idsEnCarrito, dispositivosSenados]);

  // Mismo criterio que dispositivosFiltrados: buscador en vivo, sin
  // debounce (el catálogo de productos es chico). También filtra por la
  // sucursal actual — antes este picker mostraba TODO el catálogo del
  // negocio sin importar en qué sucursal hay stock de verdad, lo que podía
  // hacer "vender" algo que en realidad estaba en otro local.
  const productosFiltrados = useMemo(() => {
    const q = buscarProducto.trim().toLowerCase();
    return productos
      .filter((p) => !sucursalActual.id || !p.sucursal_id || p.sucursal_id === sucursalActual.id)
      .filter(
        (p) => !q || [p.nombre, p.marca, p.sku, p.codigo_barras].filter(Boolean).some((c) => c!.toLowerCase().includes(q))
      );
  }, [productos, buscarProducto, sucursalActual.id]);

  // Todos los totales se redondean a centavos: sumar productos con impuesto o recargo en coma flotante dejaba totales con un centavo
  // de más o decimales largos.
  const subtotal = useMemo(
    () => redondearMonto(carrito.reduce((acc, i) => acc + i.cantidad * i.precioUnitario, 0)),
    [carrito]
  );
  const moneda = useMemo(() => simboloMoneda(monedaOrden), [monedaOrden]);

  // Los canjes que efectivamente cuentan: los ya agregados con el botón MÁS el
  // que esté cargado en el formulario sin agregar todavía. Así, si el usuario
  // completa el canje pero se olvida de tocar "+ Agregar", igual se descuenta
  // del total y se guarda (era la causa de "no me descuenta / no aparece").
  const canjesEfectivos = useMemo<CanjeCarrito[]>(() => {
    const enProgreso: CanjeCarrito[] =
      canjeActivo && canjeModelo.trim()
        ? [
            {
              tempId: '__en_progreso__',
              modelo: canjeModelo.trim(),
              capacidad_gb: canjeCapacidad,
              color: canjeColor,
              imei: canjeImei,
              salud_bateria: canjeBateria,
              monto: canjeMonto,
              detalles: canjeDetalles,
              condicion: canjeCondicion,
              ubicacion_fisica: canjeUbicacion,
            },
          ]
        : [];
    return [...canjesCarrito, ...enProgreso];
  }, [canjesCarrito, canjeActivo, canjeModelo, canjeCapacidad, canjeColor, canjeImei, canjeBateria, canjeMonto, canjeDetalles, canjeCondicion, canjeUbicacion]);

  const montoCanjeTotal = useMemo(
    () => canjesEfectivos.reduce((acc, c) => acc + (Number(c.monto) || 0), 0),
    [canjesEfectivos]
  );

  // Financiación en cuotas: el interés del plan elegido se aplica sobre el
  // subtotal (precio de contado de la mercadería), antes de impuesto/anticipo/
  // canje. planes = los planes activos que configuró el negocio.
  const planes = useMemo(() => planesActivos(interesCuotas), [interesCuotas]);
  const interesPlan = interesDe(interesCuotas, cuotasElegidas);
  const subtotalFinanciado = redondearMonto(subtotal * (1 + interesPlan / 100));

  // El IGTF venezolano pega sobre pagos en divisas (ej. Zelle), no sobre
  // bolívares — y acá "moneda de la venta" es la moneda en la que el negocio
  // PRECIFICA (fija por negocio, no cambia venta a venta: no sirve para
  // distinguir esto). La señal real es CON QUÉ se cobra: si entre los medios
  // elegidos está Zelle, se sugiere activado; los demás medios (incluido
  // Pago Móvil, que es en bolívares) no activan la sugerencia sola, aunque
  // el vendedor puede prenderlo a mano si sabe que cobró en efectivo USD.
  const seEligeZelle = pagoMixto ? lineasPago.some((l) => l.medio === 'zelle') : medioSimple === 'zelle';
  const igtfAplicable = pais === 'VE' && seEligeZelle;
  const igtfActivo = igtfManual ?? igtfAplicable;

  const conImpuestoGeneral = useMemo(
    () => redondearMonto(subtotalFinanciado * (1 + (Number(impuesto) || 0) / 100)),
    [subtotalFinanciado, impuesto]
  );
  const igtfMonto = igtfActivo ? redondearMonto(conImpuestoGeneral * 0.03) : 0;

  const totalSinRecargoFinanciacion = useMemo(() => {
    // Sin Math.max(0, ...) a propósito: si el anticipo es mayor al precio
    // (ej. seña de una compra anterior más grande que lo que se lleva hoy),
    // el total puede quedar negativo — representa saldo a favor del cliente.
    return redondearMonto(conImpuestoGeneral + igtfMonto - (Number(anticipo) || 0) - montoCanjeTotal);
  }, [conImpuestoGeneral, igtfMonto, anticipo, montoCanjeTotal]);

  // Cuánto de esta venta queda como deuda en la cuenta corriente, SIN el
  // recargo de financiación propia todavía — en modo simple es lo que resta
  // del total tras anticipo/canje; en modo mixto es lo que el usuario tipeó
  // a mano en la línea "Cuenta corriente".
  const montoCuentaCorrienteBase = useMemo(() => {
    if (!pagoMixto) return medioSimple === CUENTA_CORRIENTE ? Math.max(0, totalSinRecargoFinanciacion) : 0;
    return lineasPago
      .filter((l) => l.medio === CUENTA_CORRIENTE)
      .reduce((acc, l) => acc + (Number(l.monto) || 0), 0);
  }, [pagoMixto, medioSimple, lineasPago, totalSinRecargoFinanciacion]);

  // El recargo de "Financiar en cuotas propias" pega SOLO sobre lo que
  // efectivamente queda financiado (montoCuentaCorrienteBase), nunca sobre
  // la parte ya cobrada de contado (anticipo) ni sobre el canje.
  const recargoFinanciacionMonto = financiarActivo ? redondearMonto(montoCuentaCorrienteBase * ((Number(recargoFinanciacion) || 0) / 100)) : 0;
  const montoCuentaCorriente = redondearMonto(montoCuentaCorrienteBase + recargoFinanciacionMonto);
  const total = redondearMonto(totalSinRecargoFinanciacion + recargoFinanciacionMonto);

  // Monto informativo en la segunda moneda: se recalcula solo mientras
  // el usuario no lo haya tocado a mano (si lo edita, respetamos su
  // valor y dejamos de pisarlo con el cálculo automático).
  useEffect(() => {
    if (muestraSecundaria && tipoCambio && !montoSecundarioTocado) {
      setMontoSecundario(Math.round(total * tipoCambio).toString());
    }
  }, [muestraSecundaria, tipoCambio, montoSecundarioTocado, total]);

  // Saldo actual del cliente elegido, para mostrar el crédito disponible y
  // bloquear una venta a cuenta corriente que supere el límite.
  useEffect(() => {
    if (!clienteElegido?.id) {
      setSaldoCliente(0);
      setSaldoClienteError(false);
      return;
    }
    (async () => {
      const { data, error } = await supabase
        .from('cta_cte_movimientos')
        .select('tipo, monto')
        .eq('cliente_id', clienteElegido.id)
        .eq('anulado', false);
      if (error) {
        setSaldoClienteError(true);
        setSaldoCliente(0);
        return;
      }
      setSaldoClienteError(false);
      setSaldoCliente(calcularSaldo((data as { tipo: string; monto: number }[]) ?? []));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteElegido?.id]);

  const ctaCteDisponible = !!clienteElegido?.cta_cte_habilitada && !clienteElegido?.suspendido && !saldoClienteError;

  // Si el cliente no tiene cuenta corriente (o cambió a uno que no la
  // tiene), no dejar "Cuenta corriente" elegido en modo simple.
  useEffect(() => {
    if (!ctaCteDisponible && medioSimple === CUENTA_CORRIENTE) setMedioSimple('efectivo');
  }, [ctaCteDisponible, medioSimple]);

  const habilitarCtaCteInline = async () => {
    if (!clienteElegido || !puedeVender) return;
    setGuardandoCtaInline(true);
    const cambios = {
      cta_cte_habilitada: true,
      limite_credito: limiteCtaInline ? Number(limiteCtaInline) : null,
      plazo_dias: plazoCtaInline ? Number(plazoCtaInline) : null,
    };
    const { error } = await supabase.from('clientes').update(cambios).eq('id', clienteElegido.id);
    setGuardandoCtaInline(false);
    if (error) {
      alert(t('No pudimos habilitar la cuenta corriente:') + ' ' + error.message);
      return;
    }
    setClienteElegido((prev) => (prev ? { ...prev, ...cambios } : prev));
    setClientes((prev) => prev.map((c) => (c.id === clienteElegido.id ? { ...c, ...cambios } : c)));
    setHabilitandoCta(false);
    // La queda seleccionada de una — si no, había que habilitarla y ENCIMA
    // acordarse de tocar el botón que recién apareció.
    if (!pagoMixto) setMedioSimple(CUENTA_CORRIENTE);
  };

  const montoAsignado = useMemo(() => {
    if (!pagoMixto) return total;
    return lineasPago.reduce((acc, l) => acc + (Number(l.monto) || 0), 0);
  }, [pagoMixto, lineasPago, total]);

  const restantePorAsignar = total - montoAsignado;
  // En modo mixto, la suma de las líneas tiene que dar el total. Si el total
  // es 0 o negativo (saldo a favor), no hay nada que cobrar.
  const asignacionOk = !pagoMixto || total <= 0 || Math.abs(restantePorAsignar) < 0.5;

  const creditoDisponible =
    clienteElegido?.limite_credito == null ? Infinity : clienteElegido.limite_credito - saldoCliente;
  const excedeLimite = montoCuentaCorriente > creditoDisponible + 0.5;

  const financiarCuotasNum = Math.max(1, Math.floor(Number(financiarCuotas) || 0));
  const financiarCronogramaValido = financiarActivo ? financiarCuotasNum > 0 && !!financiarPrimeraFecha : true;
  const previewFinanciacion = useMemo(() => {
    if (!financiarActivo || montoCuentaCorriente <= 0 || financiarCuotasNum <= 0 || !financiarPrimeraFecha) return null;
    try {
      return generarCronograma({
        importeFinanciado: montoCuentaCorriente,
        cantidadCuotas: financiarCuotasNum,
        primeraFecha: financiarPrimeraFecha,
        decimales: decimalesMoneda(monedaOrden),
      });
    } catch {
      return null;
    }
  }, [financiarActivo, montoCuentaCorriente, financiarCuotasNum, financiarPrimeraFecha, monedaOrden]);

  const elegirCliente = (c: Cliente) => {
    setModoCliente('existente');
    setClienteElegido(c);
    setStep('carrito');
  };

  const confirmarClienteNuevo = () => {
    if (!nuevoNombre.trim() || telefonoIncompleto(nuevoTelefono)) return;
    setStep('carrito');
  };

  // Venta rápida sin cargar datos de cliente (ej. un cargador o un chip
  // suelto) — no se le puede ofrecer cuenta corriente/financiación después
  // porque ctaCteDisponible y el resto de esa lógica dependen de
  // clienteElegido, que acá queda en null a propósito.
  const elegirConsumidorFinal = () => {
    setModoCliente('consumidor_final');
    setClienteElegido(null);
    setStep('carrito');
  };

  // Guía de financiación de un equipo/producto: el propio, y si no tiene, el de su categoría.
  const guiaDe = (propio: number | null | undefined, categoriaId: string | null | undefined): MaxCuotas =>
    resolverMaxCuotas(propio, categoriaId ? guiaCategorias.get(categoriaId) : null);

  const agregarDispositivoDelStock = (d: Dispositivo) => {
    setCarrito((c) => [
      ...c,
      {
        tempId: idTemporal(),
        precioExclusivo: d.precio ?? 0,
        precioLista: d.precio_lista ?? null,
        maxCuotas: guiaDe(d.financiacion_max_cuotas, d.categoria_id),
        descripcion: `${d.modelo || 'Dispositivo'}${d.capacidad_gb ? ` ${formatearGB(d.capacidad_gb)}` : ''}${
          d.color ? ` ${d.color}` : ''
        }${d.imei ? ` · IMEI ${d.imei}` : ''}${d.salud_bateria != null ? ` · Batería ${d.salud_bateria}%` : ''}`,
        cantidad: 1,
        precioUnitario: precioSegunModo(d.precio ?? 0, d.precio_lista, financiarActivo),
        dispositivoId: d.id,
        costo: d.costo ?? null,
        tipo: 'dispositivo',
      },
    ]);
    setPanelAbierto(null);
    setBuscarDispositivo('');
  };

  const agregarDispositivoNuevo = async () => {
    if (!nuevoModelo.trim()) return;
    const actorDispositivo = getActor();
    if (!tienePermiso(actorDispositivo, 'agregar_stock')) {
      setError(t('No tenés permiso para agregar dispositivos al stock.'));
      return;
    }
    if (!actorDispositivo) {
      setError(t(MENSAJE_ACTOR_REQUERIDO));
      return;
    }
    setCargandoDispositivo(true);
    setError(null);
    const modeloNormalizado = normalizarNombreModelo(nuevoModelo.trim());
    const { data, error: dErr } = await supabase
      .from('dispositivos')
      .insert({
        modelo: modeloNormalizado,
        capacidad_gb: nuevaCapacidad,
        color: nuevoColor.trim() || null,
        imei: limpiarImei(nuevoImeiDispositivo),
        precio: nuevoPrecioDispositivo ? Number(nuevoPrecioDispositivo) : null,
        estado: nuevoEstadoDispositivo,
        en_stock: true,
        agregado_por_nombre: actorDispositivo?.nombre ?? null,
        agregado_por_foto_url: actorDispositivo?.fotoUrl ?? null,
        ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
      })
      .select()
      .single();
    setCargandoDispositivo(false);
    if (dErr || !data) {
      setError(t('No pudimos cargar el dispositivo:') + ' ' + (dErr?.message || ''));
      return;
    }
    await asegurarModelo(supabase, modeloNormalizado);
    setDispositivosStock((s) => [...s, data as Dispositivo]);
    agregarDispositivoDelStock(data as Dispositivo);
    setNuevoModelo('');
    setNuevaCapacidad(null);
    setNuevoColor('');
    setNuevoEstadoDispositivo('usado');
    setNuevoImeiDispositivo('');
    setNuevoPrecioDispositivo('');
  };

  const agregarProductoDelCatalogo = (p: Producto) => {
    setCarrito((c) => [
      ...c,
      {
        tempId: idTemporal(),
        descripcion: p.nombre,
        cantidad: 1,
        precioUnitario: precioSegunModo(p.precio ?? 0, p.precio_lista, financiarActivo),
        precioExclusivo: p.precio ?? 0,
        precioLista: p.precio_lista ?? null,
        maxCuotas: guiaDe(p.financiacion_max_cuotas, p.categoria_id),
        productoId: p.id,
        costo: p.costo ?? null,
        tipo: 'producto',
      },
    ]);
    setPanelAbierto(null);
  };

  const agregarProductoManual = () => {
    if (!productoManualNombre.trim()) return;
    setCarrito((c) => [
      ...c,
      {
        tempId: idTemporal(),
        descripcion: productoManualNombre.trim(),
        cantidad: Number(productoManualCantidad) || 1,
        precioUnitario: productoManualPrecio ? Number(productoManualPrecio) : 0,
        tipo: 'producto',
      },
    ]);
    setProductoManualNombre('');
    setProductoManualPrecio('');
    setProductoManualCantidad('1');
    setPanelAbierto(null);
  };

  const descripcionTrabajo = (nombre: string) => (trabajoModelo.trim() ? `${nombre} — ${trabajoModelo.trim()}` : nombre);

  const datosChecklistTrabajo = () => ({
    enciende: trabajoEnciende,
    pantalla_estado: trabajoPantalla || null,
    modulo_ok: trabajoChecklist.modulo_ok ?? null,
    senal_ok: trabajoChecklist.senal_ok ?? null,
    boton_silencio_ok: trabajoChecklist.boton_silencio_ok ?? null,
    camara_frontal_ok: trabajoChecklist.camara_frontal_ok ?? null,
    camara_trasera_ok: trabajoChecklist.camara_trasera_ok ?? null,
    flash_ok: trabajoChecklist.flash_ok ?? null,
    microfono_superior_ok: trabajoChecklist.microfono_superior_ok ?? null,
    microfono_inferior_ok: trabajoChecklist.microfono_inferior_ok ?? null,
    altavoces_ok: trabajoChecklist.altavoces_ok ?? null,
    boton_power_ok: trabajoChecklist.boton_power_ok ?? null,
    boton_volumen_ok: trabajoChecklist.boton_volumen_ok ?? null,
    pin_carga_ok: trabajoChecklist.pin_carga_ok ?? null,
    carga_magsafe_ok: trabajoChecklist.carga_magsafe_ok ?? null,
    biometria_ok: trabajoChecklist.biometria_ok ?? null,
    conectores_ok: trabajoChecklist.conectores_ok ?? null,
    humedad: trabajoHumedad,
    garantia_excepcion_manual: trabajoExcepcionGarantia.trim() || null,
  });

  // La checklist no crea un ticket en Servicio Técnico (esto es venta
  // directa) — el texto que genera se agrega a la nota de la boleta, para
  // que el cliente se lleve por escrito qué se le garantiza y qué no.
  const agregarTextoCondicionANota = () => {
    const datos = datosChecklistTrabajo();
    // Guardamos el equipo + checklist para poder derivarlo a Servicio Técnico
    // sin recargar (el técnico lo recibe ya cargado).
    setChecklistOrden({
      modelo: trabajoModelo.trim() || null,
      imei: limpiarImei(trabajoImei) || null,
      color: trabajoColor.trim() || null,
      ...datos,
    });
    const texto = generarTextoCondicionIngreso(datos);
    if (!texto) return;
    setNota((n) => (n.trim() ? `${n.trim()}\n\n${texto}` : texto));
  };

  const resetChecklistTrabajo = () => {
    setTrabajoEnciende(null);
    setTrabajoPantalla('');
    setTrabajoChecklist({});
    setTrabajoHumedad(null);
    setTrabajoExcepcionGarantia('');
    setTrabajoImei('');
    setTrabajoColor('');
    setTrabajoTipoDispositivo('celular');
  };

  const agregarTrabajoDelCatalogo = (trab: Trabajo) => {
    setCarrito((c) => [
      ...c,
      { tempId: idTemporal(), descripcion: descripcionTrabajo(trab.nombre), cantidad: 1, precioUnitario: trab.precio ?? 0, tipo: 'trabajo' },
    ]);
    agregarTextoCondicionANota();
    setTrabajoModelo('');
    resetChecklistTrabajo();
    setPanelAbierto(null);
  };

  const agregarTrabajoManual = () => {
    if (!trabajoManualNombre.trim()) return;
    setCarrito((c) => [
      ...c,
      {
        tempId: idTemporal(),
        descripcion: descripcionTrabajo(trabajoManualNombre.trim()),
        cantidad: 1,
        precioUnitario: trabajoManualPrecio ? Number(trabajoManualPrecio) : 0,
        tipo: 'trabajo',
      },
    ]);
    agregarTextoCondicionANota();
    setTrabajoManualNombre('');
    setTrabajoManualPrecio('');
    setTrabajoModelo('');
    resetChecklistTrabajo();
    setPanelAbierto(null);
  };

  const agregarCanje = () => {
    if (!canjeModelo.trim()) return;
    setCanjesCarrito((c) => [
      ...c,
      {
        tempId: idTemporal(),
        modelo: canjeModelo.trim(),
        capacidad_gb: canjeCapacidad,
        color: canjeColor.trim(),
        imei: canjeImei.trim(),
        salud_bateria: canjeBateria,
        monto: canjeMonto,
        detalles: canjeDetalles.trim(),
        condicion: canjeCondicion,
        ubicacion_fisica: canjeUbicacion.trim(),
      },
    ]);
    setCanjeModelo('');
    setCanjeCapacidad(null);
    setCanjeColor('');
    setCanjeImei('');
    setCanjeBateria('');
    setCanjeMonto('');
    setCanjeDetalles('');
    setCanjeCondicion('usado');
    setCanjeUbicacion('');
  };

  const quitarCanje = (tempId: string) => setCanjesCarrito((c) => c.filter((x) => x.tempId !== tempId));

  const actualizarMontoCanje = (tempId: string, monto: string) =>
    setCanjesCarrito((c) => c.map((x) => (x.tempId === tempId ? { ...x, monto } : x)));

  const quitarDelCarrito = (tempId: string) =>
    setCarrito((c) => {
      const nuevo = c.filter((i) => i.tempId !== tempId);
      // Si se quita del carrito el (único) ítem de Servicio Técnico, la ficha
      // técnica ya no corresponde a nada de esta venta — se limpia para que
      // no se derive sola una reparación de un trabajo que se sacó.
      if (!nuevo.some((i) => i.tipo === 'trabajo')) setChecklistOrden(null);
      return nuevo;
    });

  const actualizarPrecioItem = (tempId: string, precio: number) =>
    setCarrito((c) => c.map((i) => (i.tempId === tempId ? { ...i, precioUnitario: precio } : i)));

  const actualizarCantidadItem = (tempId: string, cantidad: string) =>
    setCarrito((c) => c.map((i) => (i.tempId === tempId ? { ...i, cantidad: Math.max(1, Number(cantidad) || 1) } : i)));

  // vendedorId es obligatorio a propósito: dejarlo "Sin asignar" ensuciaba
  // el ranking de vendedores en Estadísticas con ventas sin nadie a quien
  // atribuírselas. Pero si el negocio todavía no cargó ningún vendedor en
  // Configuración, no hay de quién elegir — exigirlo igual dejaría a ese
  // negocio sin poder vender nunca más, así que en ese caso puntual no se
  // bloquea.
  // Pedido real de un cliente: evitar facturar por error un ítem sin precio
  // cargado (ej. un dispositivo que nunca se le puso precio en Stock, o un
  // trabajo/producto manual donde se olvidó tipear el monto) — antes eso
  // se podía confirmar igual y la boleta salía con un ítem en $0.
  const hayItemSinPrecio = carrito.some((i) => i.precioUnitario <= 0);

  // Al activar/desactivar la financiación los ítems pasan solos al precio de lista / exclusivo.
  useEffect(() => {
    setCarrito((c) => aplicarModoPrecio(c, financiarActivo));
  }, [financiarActivo]);

  // Límite de cuotas del crédito: el del producto con el límite más bajo.
  const maxCuotasCarrito = useMemo(() => maximoDeCarrito(carrito.map((i) => i.maxCuotas)), [carrito]);
  const variosConGuia = carrito.filter((i) => i.maxCuotas != null).length > 1;
  const fueraDeGuia = financiarActivo && excedeGuia(financiarCuotasNum, maxCuotasCarrito);
  const faltaMotivoFueraGuia = fueraDeGuia && motivoFueraGuia.trim().length === 0;

  useEffect(() => {
    if (!clienteElegido?.id) {
      setVencidasCliente(null);
      return;
    }
    let vigente = true;
    (async () => {
      const { data, error } = await supabase
        .from('financiacion_cuotas')
        .select('importe_original, importe_pagado, financiacion_planes!inner(cliente_id)')
        .eq('financiacion_planes.cliente_id', clienteElegido.id)
        .eq('estado', 'pendiente')
        .lt('fecha_vencimiento', aFechaISO(new Date()))
        .limit(2000);
      if (!vigente) return;
      if (error) return setVencidasCliente(null);
      const filas = (data as { importe_original: number; importe_pagado: number }[]) ?? [];
      setVencidasCliente({ cuotas: filas.length, monto: filas.reduce((a, f) => a + Math.max(0, f.importe_original - f.importe_pagado), 0) });
    })();
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteElegido?.id]);

  const puedeConfirmar =
    carrito.length > 0 &&
    !hayItemSinPrecio &&
    puedeVender &&
    (vendedores.length === 0 || !!vendedorId) &&
    asignacionOk &&
    !excedeLimite &&
    (montoCuentaCorriente <= 0 || ctaCteDisponible) &&
    (montoCuentaCorriente <= 0 || !financiarActivo || (financiarCronogramaValido && !!previewFinanciacion)) &&
    !faltaMotivoFueraGuia;

  // Etiqueta legible del cobro para guardar en la orden (forma_pago) y
  // mostrar en listados/boleta, sin perder el detalle real que vive en la
  // tabla de pagos.
  const etiquetaCobro = (): string => {
    if (!pagoMixto) return medioLabel(medioSimple);
    const mediosUsados = Array.from(new Set(lineasPago.filter((l) => Number(l.monto) > 0).map((l) => l.medio)));
    if (mediosUsados.length === 0) return 'Sin especificar';
    // Antes se guardaba "Mixto" a secas: en la boleta no se sabía CON QUÉ pagó.
    // Ahora se guarda el desglose de medios (ej. "Efectivo + Transferencia"),
    // que es lo que muestran las boletas y los listados.
    return mediosUsados.map((m) => medioLabel(m)).join(' + ');
  };

  // Construye las filas de pagos (plata que entra) para esta venta.
  const construirPagos = (): { medio: string; monto: number }[] => {
    if (!pagoMixto) {
      if (medioSimple === CUENTA_CORRIENTE || total <= 0) return [];
      return [{ medio: medioSimple, monto: total }];
    }
    return lineasPago
      .filter((l) => l.medio !== CUENTA_CORRIENTE && Number(l.monto) > 0)
      .map((l) => ({ medio: l.medio, monto: Number(l.monto) }));
  };

  const agregarLineaPago = () => {
    const usados = new Set(lineasPago.map((l) => l.medio));
    const medioLibre = [...medios.map((m) => m.codigo), CUENTA_CORRIENTE].find((m) => !usados.has(m)) ?? 'efectivo';
    // La nueva línea arranca con lo que falta asignar, para el caso típico.
    // Math.round() sin decimales acá redondeaba un saldo de US$0,95 a "1" —
    // en una venta chica (ej. en dólares) eso hacía parecer que el sistema no
    // dejaba cobrar montos menores a 1, cuando en realidad solo el sugerido
    // estaba mal calculado (el campo es editable, pero nadie lo notaba).
    const sugerido = restantePorAsignar > 0 ? String(Math.round(restantePorAsignar * 100) / 100) : '';
    setLineasPago((ls) => [...ls, { tempId: idTemporal(), medio: medioLibre, monto: sugerido }]);
  };
  const actualizarLineaPago = (tempId: string, campo: 'medio' | 'monto', valor: string) =>
    setLineasPago((ls) => ls.map((l) => (l.tempId === tempId ? { ...l, [campo]: valor } : l)));
  const quitarLineaPago = (tempId: string) => setLineasPago((ls) => ls.filter((l) => l.tempId !== tempId));

  // Construye la lista de dispositivos VENDIDOS que se pueden derivar
  // opcionalmente (caso "lo compró y quiere subir batería" → prioritario por
  // defecto). El equipo de la ficha técnica ("+ Servicio técnico") no entra
  // acá — ese siempre se deriva solo, ver derivacionTrabajo más abajo. Si no
  // hay ningún dispositivo vendido en el carrito, la lista queda vacía y
  // este panel opcional directamente no se muestra (ver más abajo,
  // hayDispositivoVendido) — no tiene sentido ofrecer "derivar un
  // dispositivo vendido" cuando no se está vendiendo ningún dispositivo.
  const construirDerivaciones = (): Derivacion[] => {
    const lista: Derivacion[] = [];
    for (const item of carrito) {
      if (item.tipo !== 'dispositivo' || !item.dispositivoId) continue;
      const disp = dispositivosStock.find((d) => d.id === item.dispositivoId);
      lista.push({
        key: item.dispositivoId,
        incluir: true,
        modelo: disp?.modelo ?? '',
        capacidad: disp?.capacidad_gb ?? null,
        color: disp?.color ?? '',
        imei: disp?.imei ?? '',
        motivo: '',
        prioritario: true,
        desdeTrabajo: false,
        editar: !(disp?.modelo ?? '').trim(),
        tipoDispositivo: 'celular',
        tipoBloqueo: '',
        codigoDesbloqueo: '',
        patronDesbloqueo: '',
        fotos: [],
      });
    }
    return lista;
  };

  const toggleDerivar = () => {
    setDerivarActivo((prev) => {
      const nuevo = !prev;
      setDerivaciones(nuevo ? construirDerivaciones() : []);
      return nuevo;
    });
  };

  const actualizarDerivacion = (key: string, cambios: Partial<Derivacion>) =>
    setDerivaciones((ds) => ds.map((d) => (d.key === key ? { ...d, ...cambios } : d)));

  const elegirFotoDerivacion = async (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setCargandoFotoDerivacion(key);
    try {
      const comprimidas = await Promise.all(files.map((file) => comprimirImagen(file)));
      actualizarDerivacion(key, { fotos: [...(derivaciones.find((d) => d.key === key)?.fotos ?? []), ...comprimidas] });
    } catch {
      setError(t('No pudimos leer la foto.'));
    }
    setCargandoFotoDerivacion(null);
    e.target.value = '';
  };

  const quitarFotoDerivacion = (key: string, idx: number) => {
    const der = derivaciones.find((d) => d.key === key);
    if (!der) return;
    actualizarDerivacion(key, { fotos: der.fotos.filter((_, i) => i !== idx) });
  };

  // Si el carrito cambia con el panel de derivar ya abierto (el vendedor volvió a
  // "Ítems" y sumó/quitó un equipo), se reconstruye la lista para no derivar un
  // equipo que se sacó ni omitir uno que se agregó — preservando lo que ya
  // editó por equipo (incluir, motivo, prioritario, datos).
  useEffect(() => {
    if (!derivarActivo) return;
    setDerivaciones((prev) =>
      construirDerivaciones().map((nueva) => {
        const anterior = prev.find((p) => p.key === nueva.key);
        return anterior ? { ...nueva, ...anterior } : nueva;
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carrito]);

  // El equipo de la ficha técnica ("+ Servicio técnico") se deriva SIEMPRE, sin
  // casillero — pedido real de un cliente: si ya se está recepcionando un
  // equipo para reparar, no tiene sentido tener que tildar aparte que se
  // derive. Se arma/limpia solo, a partir de checklistOrden (que a su vez se
  // limpia al sacar el trabajo del carrito, ver quitarDelCarrito).
  useEffect(() => {
    const ct = (checklistOrden ?? {}) as any;
    if (typeof ct.modelo !== 'string' || !ct.modelo.trim()) {
      setDerivacionTrabajo(null);
      return;
    }
    setDerivacionTrabajo({
      key: 'trabajo',
      incluir: true,
      modelo: ct.modelo.trim(),
      capacidad: null,
      color: typeof ct.color === 'string' ? ct.color : '',
      imei: typeof ct.imei === 'string' ? ct.imei : '',
      motivo: '',
      prioritario: false,
      desdeTrabajo: true,
      editar: false,
      tipoDispositivo: 'celular',
      tipoBloqueo: '',
      codigoDesbloqueo: '',
      patronDesbloqueo: '',
      fotos: [],
    });
  }, [checklistOrden]);

  const actualizarDerivacionTrabajo = (cambios: Partial<Derivacion>) =>
    setDerivacionTrabajo((d) => (d ? { ...d, ...cambios } : d));

  const elegirFotoTrabajo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setCargandoFotoTrabajo(true);
    try {
      const comprimidas = await Promise.all(files.map((file) => comprimirImagen(file)));
      setDerivacionTrabajo((d) => (d ? { ...d, fotos: [...d.fotos, ...comprimidas] } : d));
    } catch {
      setError(t('No pudimos leer la foto.'));
    }
    setCargandoFotoTrabajo(false);
    e.target.value = '';
  };

  const quitarFotoTrabajo = (idx: number) =>
    setDerivacionTrabajo((d) => (d ? { ...d, fotos: d.fotos.filter((_, i) => i !== idx) } : d));

  const handleConfirmar = async () => {
    if (!puedeConfirmar) return;
    // Se captura UNA sola vez, acá al principio, antes de cualquier await — es
    // quien queda como "Recibido por" en un canje de esta venta (si trae algún
    // equipo como parte de pago), sin importar cuánto tarden los pasos de
    // abajo ni si alguien cambia de cuenta mientras se termina de guardar.
    const actorOrden = getActor();
    // Un precio varias veces mayor al de lista casi siempre es un error de carga (un cero de más): se avisa antes de guardar.
    const preciosAnormales = lineasConPrecioAnormal(carrito);
    if (
      preciosAnormales.length > 0 &&
      !confirm(
        `${t('Revisá estos precios, son muy altos comparados con el precio de lista:')}\n\n${preciosAnormales
          .map((a) => `• ${a.descripcion}: ${moneda}${formatearMonto(a.precio)} (${t('lista')} ${moneda}${formatearMonto(a.referencia)}, ${Math.round(a.veces)}×)`)
          .join('\n')}\n\n${t('¿Confirmar la orden igual?')}`
      )
    ) {
      return;
    }
    setGuardando(true);
    setError(null);

    const dispositivoIds = carrito.map((i) => i.dispositivoId).filter(Boolean) as string[];
    let dispositivosReservados = false;
    let ordenCreadaId: string | null = null;

    try {
      // Chequeo de último momento: el picker filtra los equipos señados con
      // lo que ya se sabía al abrir esta pantalla, pero alguien pudo haber
      // señado uno de estos MISMOS equipos (desde Plan de ahorro) mientras
      // esta pantalla seguía abierta — el "eq" de en_stock de más abajo no
      // lo detecta porque señar no toca en_stock.
      if (dispositivoIds.length > 0) {
        // Mismo helper que carga el picker al abrir esta pantalla (línea
        // ~579) — antes esto repetía la consulta a mano con su propio
        // criterio de qué estados cuentan como "reservado", y quedó
        // desactualizado cuando se agregó el estado 'archivado' en Plan de
        // ahorro (un plan archivado no reserva nada, pero esta copia seguía
        // bloqueando la venta de un equipo que ya estaba libre).
        const senadosAhora = await obtenerDispositivosSenados(supabase);
        if (dispositivoIds.some((id) => senadosAhora.has(id))) {
          throw new Error(
            t('Uno o más de estos dispositivos se señaron para otro cliente recién — volvé a la pantalla anterior y actualizá el carrito.')
          );
        }
      }

      // Se reserva el stock ANTES de crear la orden, y solo se marca
      // en_stock:false si todavía figuraba en_stock:true en ese momento
      // (el "eq" corre en el motor de la base, así que si dos vendedores
      // confirman el mismo dispositivo casi al mismo tiempo, solo uno de
      // los dos logra reservarlo). Si falta alguno, se aborta todo antes
      // de tocar cliente/orden — evita vender dos veces el mismo equipo.
      if (dispositivoIds.length > 0) {
        const actualizacionReserva: { en_stock: boolean; garantia_vencimiento?: string } = { en_stock: false };
        if (garantiaDias) {
          const vencimiento = new Date();
          vencimiento.setDate(vencimiento.getDate() + garantiaDias);
          actualizacionReserva.garantia_vencimiento = aFechaISO(vencimiento);
        }
        const { data: reservados, error: reservaErr } = await supabase
          .from('dispositivos')
          .update(actualizacionReserva)
          .in('id', dispositivoIds)
          .eq('en_stock', true)
          .select('id');
        if (reservaErr) throw new Error(reservaErr.message);
        if (!reservados || reservados.length !== dispositivoIds.length) {
          if (reservados && reservados.length > 0) {
            await supabase
              .from('dispositivos')
              .update({ en_stock: true })
              .in(
                'id',
                reservados.map((r) => r.id)
              );
          }
          throw new Error(
            t('Uno o más de estos dispositivos ya se vendieron en otra orden. Volvé a la pantalla anterior y actualizá el carrito.')
          );
        }
        dispositivosReservados = true;
      }

      let clienteId = clienteElegido?.id;
      if (modoCliente === 'nuevo') {
        const actorCliente = getActor();
        // Aviso (no bloquea) si ya hay un cliente con ese DNI o teléfono. Si se
        // cancela, el catch de abajo devuelve los equipos reservados al stock.
        const duplicados = await buscarClientesDuplicados(supabase, { dni: nuevoDni, telefono: nuevoTelefono });
        if (duplicados.length > 0 && !confirm(`${t('Ya hay un cliente con el mismo DNI o teléfono:')}
${textoDuplicados(duplicados)}

${t('¿Cargarlo igual?')}`)) {
          throw new Error(t('Cancelado: ya existe un cliente con ese DNI o teléfono. Elegilo de la lista de clientes.'));
        }
        const origenCliente = await origenDeCliente(supabase, sucursalActual.id);
        const { data, error: cErr } = await supabase
          .from('clientes')
          .insert({
            ...origenCliente,
            nombre: nuevoNombre.trim(),
            apellido: nuevoApellido.trim() || null,
            telefono: nuevoTelefono.trim() || null,
            domicilio: nuevoDomicilio.trim() || null,
            dni: nuevoDni.trim() || null,
            agregado_por_nombre: actorCliente?.nombre ?? null,
            agregado_por_foto_url: actorCliente?.fotoUrl ?? null,
          })
          .select()
          .single();
        if (cErr || !data) throw new Error(cErr?.message || t('no se pudo cargar el cliente'));
        clienteId = data.id;
      }

      // Estado derivado, no elegido a mano: pedido real de un cliente
      // (2026-09-11) — el selector manual Pendiente/Pagado/Entregado quedaba
      // en "Pendiente" por defecto, y si el vendedor no lo cambiaba a
      // propósito (apurado, o directamente no sabía que hacía falta), la
      // venta ni sumaba a Caja ni contaba como cobrada en Estadísticas pese
      // a que el cliente SÍ pagó — le afectaba las estadísticas reales del
      // negocio sin que nadie lo notara. Ahora se calcula solo: si se cargó
      // algún medio de pago real o quedó un saldo en cuenta corriente (venta
      // a crédito, igualmente una venta concretada), la orden nace
      // "entregado" — el flujo de Nueva Orden siempre asume que el cliente
      // se lleva lo que compró. Si de verdad no se cobró ni se dejó nada a
      // crédito (una reserva sin cobrar todavía), queda "pendiente".
      const pagosNuevos = construirPagos();
      const huboCobroOAlFiado = pagosNuevos.length > 0 || montoCuentaCorriente > 0.009;
      const estadoOrden = total <= 0 || huboCobroOAlFiado ? 'entregado' : 'pendiente';

      const { data: orden, error: oErr } = await supabase
        .from('ordenes')
        .insert({
          cliente_id: clienteId,
          vendedor_id: vendedorId || null,
          forma_pago: etiquetaCobro(),
          anticipo: Number(anticipo) || 0,
          impuesto_porcentaje: Number(impuesto) || 0,
          igtf_aplicado: igtfActivo,
          igtf_monto: igtfMonto,
          cuotas: cuotasElegidas,
          tipo_venta: tipoVenta,
          monto_canje: montoCanjeTotal,
          moneda: monedaOrden,
          monto_secundario: muestraSecundaria && montoSecundario ? Number(montoSecundario) : null,
          moneda_secundaria: muestraSecundaria ? monedasDisponibles[1] : null,
          boleta_moneda: boletaMoneda,
          checklist_ingreso: checklistOrden,
          total,
          estado: estadoOrden,
          fecha_entrega: estadoOrden === 'entregado' ? new Date().toISOString() : null,
          nota: nota.trim() || null,
          incluir_garantia: incluirGarantia,
          ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
        })
        .select()
        .single();
      if (oErr || !orden) throw new Error(oErr?.message || t('no se pudo crear la orden'));
      ordenCreadaId = orden.id;

      if (canjesEfectivos.length > 0) {
        const camposRecibido = await camposRecibidoPorOperacion(supabase, actorOrden);
        const { error: canjesErr } = await supabase.from('canjes').insert(
          canjesEfectivos.map((c) => ({
            orden_id: orden.id,
            modelo: c.modelo ? normalizarNombreModelo(c.modelo) : c.modelo,
            capacidad_gb: c.capacidad_gb,
            color: c.color.trim() || null,
            imei: limpiarImei(c.imei),
            salud_bateria: c.salud_bateria ? Number(c.salud_bateria) : null,
            detalles: c.detalles.trim() || null,
            monto: c.monto ? Number(c.monto) : null,
            vendedor_id: vendedorId || null,
            condicion: c.condicion,
            ubicacion_fisica: c.ubicacion_fisica.trim() || null,
            ...camposRecibido,
          }))
        );
        if (canjesErr) throw new Error(canjesErr.message || t('no se pudieron cargar los dispositivos de canje'));
      }

      const { error: itemsErr } = await supabase.from('orden_items').insert(
        carrito.map((i) => ({
          orden_id: orden.id,
          dispositivo_id: i.dispositivoId || null,
          producto_id: i.productoId || null,
          descripcion: i.descripcion,
          cantidad: i.cantidad,
          precio_unitario: redondearMonto(i.precioUnitario),
          costo: i.costo ?? null,
          tipo: i.tipo,
        }))
      );
      if (itemsErr) throw new Error(itemsErr.message);

      // Descuenta stock de accesorios vendidos (tipo 'producto' con
      // productoId real del catálogo) — a diferencia de los dispositivos
      // (que se marcan en_stock:false más abajo), la cantidad de un
      // producto NUNCA se venía descontando acá, así que Stock mostraba
      // siempre la misma cantidad sin importar cuántos se vendieran. Se
      // usa el RPC atómico ya existente (mismo que Stock > editar
      // cantidad), no bloquea la venta si falla (best-effort): la orden ya
      // se creó, y no tiene sentido dejar al vendedor sin poder cobrar por
      // un problema de stock de un accesorio.
      const actorProducto = getActor();
      await Promise.all(
        carrito
          .filter((i) => i.tipo === 'producto' && i.productoId)
          .map((i) =>
            Promise.resolve(
              supabase.rpc('producto_mover_stock', {
                p_producto_id: i.productoId,
                p_tipo: 'venta',
                p_cantidad: i.cantidad,
                p_motivo: 'Venta',
                p_usuario: actorProducto?.nombre ?? null,
                p_orden_id: orden.id,
              })
            ).catch(() => {})
          )
      );

      // Cobro: pagos (plata que entra) + cargo de cuenta corriente (deuda
      // que nace). La etiqueta de la orden ya resume el medio; el detalle
      // real vive acá para poder armar la caja por medio de pago.
      // pagosNuevos ya se calculó arriba (es lo que decide si esta orden
      // nace "entregado" o "pendiente") — no hay que recalcularlo ni
      // volver a gatillarlo por estadoOrden: acá va siempre que haya algo
      // que cobrar, sin importar en qué terminó estadoOrden.
      const actorCobro = getActor();
      if (pagosNuevos.length > 0) {
        // Si la venta deja saldo en cuenta corriente (con o sin cronograma
        // propio), lo cobrado en el momento es un ANTICIPO de crédito nuevo
        // → caja Financiamiento. Si se cobró íntegro, es una venta común →
        // caja Venta diaria. Ver app/lib/caja/motor.ts (cajaDeVenta).
        const cajaTipoVenta = cajaDeVenta(montoCuentaCorriente);
        const { error: pagosErr } = await supabase.from('pagos').insert(
          pagosNuevos.map((p) => ({
            cliente_id: clienteId ?? null,
            orden_id: orden.id,
            medio: p.medio,
            monto: p.monto,
            moneda: monedaOrden,
            caja_tipo: cajaTipoVenta,
            registrado_por_nombre: actorCobro?.nombre ?? null,
            registrado_por_foto_url: actorCobro?.fotoUrl ?? null,
            ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
          }))
        );
        if (pagosErr) throw new Error(pagosErr.message);
      }
      // Mismo umbral (0.009) que cajaDeVenta arriba, para que "esto es una
      // venta financiada" se responda igual en los dos lugares — antes acá
      // era "> 0" a secas mientras cajaDeVenta usaba tolerancia, así que un
      // residuo de coma flotante minúsculo podía clasificar el cobro como
      // Venta diaria pero igual generar un cargo real de cuenta corriente.
      if (montoCuentaCorriente > 0.009 && clienteId) {
        if (financiarActivo && previewFinanciacion) {
          // Financiación propia en cuotas: en vez de un solo cargo, el plan
          // genera un cargo POR CUOTA en cta_cte_movimientos (cada uno con su
          // propio vencimiento) — ver financiacion_crear_plan() en la migración.
          const resultadoPlan = await crearPlanFinanciacion(supabase, {
            clienteId,
            ordenId: orden.id,
            moneda: monedaOrden,
            importeOriginal: montoCuentaCorriente,
            entregaInicial: 0,
            cantidadCuotas: financiarCuotasNum,
            primeraFecha: financiarPrimeraFecha,
            observaciones: fueraDeGuia
              ? `Financiación generada al confirmar la orden. FUERA DE LA GUÍA (máx. ${maxCuotasCarrito}): ${motivoFueraGuia.trim()}`
              : 'Financiación generada al confirmar la orden.',
            sucursalId: sucursalActual.id,
          });
          if ('error' in resultadoPlan) throw new Error(t('No pudimos crear el plan de financiación:') + ' ' + t(resultadoPlan.error));
          // La sucursal que da el primer crédito queda como "sucursal de origen" del cliente
          // si todavía no tenía una (se completa sola; la cartera de clientes sigue siendo única).
          if (sucursalActual.id && (await soportaMigracion(supabase, 'clienteSucursalOrigen'))) {
            const { error: origenErr } = await supabase.from('clientes').update({ sucursal_origen_id: sucursalActual.id }).eq('id', clienteId).is('sucursal_origen_id', null);
            if (origenErr) registrarFallo(origenErr, 'completar la sucursal de origen del cliente');
          }
          // Crédito fuera de la guía: queda el registro (fecha, vendedor, producto, cuotas y
          // motivo) en el listado de "Créditos fuera de la guía". La venta ya está hecha: si
          // este registro fallara, el motivo igual quedó en las observaciones del plan.
          if (fueraDeGuia && (await soportaMigracion(supabase, 'creditosFueraGuia'))) {
            const actorGuia = getActor();
            await falla(
              supabase.from('creditos_fuera_guia').insert({
                orden_id: orden.id,
                plan_id: resultadoPlan.planId,
                cliente_id: clienteId,
                vendedor_id: vendedorId || null,
                vendedor_nombre: vendedores.find((v) => v.id === vendedorId)?.nombre ?? null,
                productos: carrito.map((i) => i.descripcion).join(' · ').slice(0, 500),
                cuotas: financiarCuotasNum,
                maximo: maxCuotasCarrito ?? 0,
                motivo: motivoFueraGuia.trim(),
                registrado_por_nombre: actorGuia?.nombre ?? null,
                ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
              }),
              t,
              'registrar el crédito fuera de la guía'
            );
          }
        } else {
          const { error: movErr } = await supabase.from('cta_cte_movimientos').insert({
            cliente_id: clienteId,
            tipo: 'cargo',
            concepto: 'venta',
            monto: montoCuentaCorriente,
            moneda: monedaOrden,
            orden_id: orden.id,
            vencimiento: vencimientoDesdeHoy(clienteElegido?.plazo_dias),
            registrado_por_nombre: actorCobro?.nombre ?? null,
            registrado_por_foto_url: actorCobro?.fotoUrl ?? null,
            ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
          });
          if (movErr) throw new Error(movErr.message);
        }
      }

      // Derivar a Servicio Técnico: crea UNA reparación por cada equipo tildado
      // (ligada a esta orden por orden_origen_id) para que el técnico las
      // trabaje. No rompe la venta si falla (la boleta ya se hizo) — se avisa
      // por cada una. El checklist solo se copia al equipo de la ficha técnica
      // ("+ Servicio técnico"); los dispositivos vendidos no tienen checklist.
      // El equipo de la ficha técnica SIEMPRE se deriva (no depende de
      // derivarActivo, que es solo para los dispositivos vendidos, opcional) —
      // pedido real de un cliente: recepcionar un equipo para reparar y
      // tener que tildar aparte que se derive no tiene sentido.
      const aDerivarDispositivos = derivarActivo ? derivaciones.filter((d) => d.incluir && d.modelo.trim()) : [];
      const aDerivar = derivacionTrabajo && derivacionTrabajo.modelo.trim() ? [derivacionTrabajo, ...aDerivarDispositivos] : aDerivarDispositivos;
      const actorDerivar = getActor();
      for (const der of aDerivar) {
        const ci = (der.desdeTrabajo ? checklistOrden ?? {} : {}) as any;
        const { data: repNueva, error: repErr } = await supabase
          .from('reparaciones')
          .insert({
            orden_origen_id: orden.id,
            cliente_id: clienteId ?? null,
            modelo: der.modelo.trim(),
            capacidad_gb: der.capacidad,
            color: der.color.trim() || null,
            imei: limpiarImei(der.imei) || null,
            tipo_dispositivo: der.tipoDispositivo,
            tipo_bloqueo: der.tipoBloqueo || null,
            codigo_desbloqueo: der.tipoBloqueo === 'pin' || der.tipoBloqueo === 'contrasena' ? der.codigoDesbloqueo.trim() || null : null,
            patron_desbloqueo: der.tipoBloqueo === 'patron' ? der.patronDesbloqueo || null : null,
            falla_declarada: der.motivo.trim() || null,
            estado: 'recibido',
            ...(await camposRecibidoPor(supabase)),
            prioridad: der.prioritario ? 'urgente' : 'normal',
            enciende: ci.enciende ?? null,
            modulo_ok: ci.modulo_ok ?? null,
            senal_ok: ci.senal_ok ?? null,
            camara_frontal_ok: ci.camara_frontal_ok ?? null,
            camara_trasera_ok: ci.camara_trasera_ok ?? null,
            flash_ok: ci.flash_ok ?? null,
            microfono_superior_ok: ci.microfono_superior_ok ?? null,
            microfono_inferior_ok: ci.microfono_inferior_ok ?? null,
            altavoces_ok: ci.altavoces_ok ?? null,
            boton_silencio_ok: ci.boton_silencio_ok ?? null,
            boton_power_ok: ci.boton_power_ok ?? null,
            boton_volumen_ok: ci.boton_volumen_ok ?? null,
            pin_carga_ok: ci.pin_carga_ok ?? null,
            carga_magsafe_ok: ci.carga_magsafe_ok ?? null,
            biometria_ok: ci.biometria_ok ?? null,
            conectores_ok: ci.conectores_ok ?? null,
            humedad: ci.humedad ?? null,
            garantia_excepcion_manual: ci.garantia_excepcion_manual ?? null,
            ...(sucursalActual.id ? { sucursal_id: sucursalActual.id } : {}),
          })
          .select('id, numero_orden')
          .single();
        if (repErr) {
          alert(`⚠️ ${t('La orden se guardó, pero no pudimos derivar')} "${der.modelo.trim()}" ${t('a Servicio Técnico:')} ${repErr.message}`);
        } else {
          // Fotos de evidencia (opcional) — mismo destino (reparaciones_evidencias)
          // que la recepción en Servicio Técnico, así que aparecen igual ahí y en
          // el portal público de seguimiento sin importar por dónde se cargaron.
          if (der.fotos.length > 0 && repNueva) {
            const { error: evError } = await supabase.from('reparaciones_evidencias').insert(
              der.fotos.map((foto) => ({
                reparacion_id: repNueva.id,
                foto_url: foto,
                nota: t('Foto tomada al recepcionar el equipo.'),
                actor_nombre: actorDerivar?.nombre ?? null,
              }))
            );
            if (evError) {
              alert(`⚠️ ${t('El equipo se derivó bien, pero no pudimos guardar la/s foto/s de evidencia:')} ${evError.message}`);
            }
          }
          await registrarAuditoria(supabase, {
            accion: `derivó a Servicio Técnico un equipo al crear una orden (${der.modelo.trim()}${der.prioritario ? ', prioritario' : ''})`,
            entidad: 'reparacion',
            entidadId: repNueva?.id,
            valorNuevo: { modelo: der.modelo.trim(), motivo: der.motivo.trim() || null, prioridad: der.prioritario ? 'urgente' : 'normal' },
          });
        }
      }

      // Comisiones: el servidor genera los movimientos si el módulo está activo
      // (idempotente). No rompe la venta si falla. Si el módulo está activo pero
      // no se generó comisión por un motivo ACCIONABLE (falta vendedor, plan o
      // reglas), avisamos — para no dejar al usuario a ciegas.
      if (comisionesActivas) {
        try {
          const rc = await generarComisionesAccion(orden.id);
          const motivosSilenciosos = [
            'Comisiones desactivadas',
            'Esta venta no genera comisión',
            'La venta todavía no está cobrada',
            'La comisión de esta venta ya estaba generada',
            'La comisión se genera a medida que se cobran las cuotas',
            'La venta está cancelada',
          ];
          // Los mensajes salen del servidor en español: se traducen acá (los que traen un detalle al final, como "…: <error>", por su inicio).
          if (rc.error) {
            alert(`⚠️ ${t('No se pudo generar la comisión:')} ` + traducirConDetalle(rc.error, t));
          } else if (rc.generadas === 0 && rc.motivo && !motivosSilenciosos.includes(rc.motivo)) {
            alert(`⚠️ ${t('Esta venta no generó comisión:')} ` + t(rc.motivo) + '.');
          }
        } catch {}
      }

      router.push(`/ordenes/${orden.id}/boleta`);
    } catch (err: any) {
      if (dispositivosReservados) {
        await supabase.from('dispositivos').update({ en_stock: true }).in('id', dispositivoIds);
      }
      // Si la orden llegó a crearse pero algo después falló (canjes o
      // ítems), no puede quedar dando vueltas una orden fantasma con un
      // total que no corresponde a nada — se borra. Si ya se había
      // alcanzado a insertar algún canje, canjes.orden_id tiene "on
      // delete set null": el canje no se pierde (el equipo sí se
      // recibió), solo queda sin orden asociada.
      if (ordenCreadaId) {
        await supabase.from('ordenes').delete().eq('id', ordenCreadaId);
      }
      setError(t('No pudimos crear la orden:') + ' ' + (err?.message || t('error desconocido')));
      setGuardando(false);
    }
  };

  if (step === 'cliente') {
    return (
      <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
        <header className="flex items-center gap-3">
          <Link href="/ordenes" className="text-2xl leading-none">
            &larr;
          </Link>
          <span className="text-lg font-medium">{t('Nueva orden')} · {t('Cliente')}</span>
        </header>

        <div className="flex items-center gap-2 text-sm">
          <button
            onClick={() => setModoCliente('existente')}
            className={`flex-1 rounded-xl py-2 font-medium ${
              modoCliente === 'existente' ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
            }`}
          >
            {t('Cliente existente')}
          </button>
          <button
            onClick={() => setModoCliente('nuevo')}
            className={`flex-1 rounded-xl py-2 font-medium ${
              modoCliente === 'nuevo' ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
            }`}
          >
            {t('Cargar nuevo')}
          </button>
        </div>

        <button
          onClick={elegirConsumidorFinal}
          className="w-full rounded-xl py-2 text-sm font-medium border border-dashed border-border dark:border-dark-border text-muted dark:text-dark-text-secondary hover:text-ink dark:hover:text-dark-text hover:border-accent dark:hover:border-dark-accent transition-colors"
        >
          {t('Consumidor final (sin cargar datos)')}
        </button>

        {modoCliente === 'existente' ? (
          <>
            <input
              value={buscarCliente}
              onChange={(e) => setBuscarCliente(e.target.value)}
              placeholder={t('Buscar por nombre o teléfono...')}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
            />
            <div className="flex flex-col gap-2">
              {clientesFiltrados.length === 0 && (
                <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-4">{t('No encontramos clientes con esa búsqueda.')}</p>
              )}
              {clientesFiltrados.map((c) => (
                <button
                  key={c.id}
                  onClick={() => elegirCliente(c)}
                  className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center justify-between text-left"
                >
                  <p className="text-sm font-medium">
                    {c.nombre} {c.apellido || ''}
                  </p>
                  <p className="text-xs text-muted dark:text-dark-text-secondary">{c.telefono || ''}</p>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <Campo label={t('Nombre')} valor={nuevoNombre} onChange={setNuevoNombre} />
            <Campo label={t('Apellido')} valor={nuevoApellido} onChange={setNuevoApellido} />
            <div>
              <Campo label={t('Teléfono')} valor={nuevoTelefono} onChange={setNuevoTelefono} />
              {telefonoIncompleto(nuevoTelefono) && (
                <p className="text-xs text-bad mt-1">
                  {t('Parece incompleto. Completá el número o dejalo vacío.')}
                </p>
              )}
            </div>
            <Campo label={t('Domicilio')} valor={nuevoDomicilio} onChange={setNuevoDomicilio} />
            <Campo label={t('DNI')} valor={nuevoDni} onChange={setNuevoDni} />
            <button
              disabled={!nuevoNombre.trim() || telefonoIncompleto(nuevoTelefono)}
              onClick={confirmarClienteNuevo}
              className="mt-2 w-full rounded-2xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-4 text-center text-base font-medium text-white disabled:opacity-40"
            >
              {t('Continuar')}
            </button>
          </div>
        )}
      </main>
    );
  }

  if (step === 'carrito') {
    return (
      <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
        <header className="flex items-center gap-3">
          <button onClick={() => setStep('cliente')} className="text-2xl leading-none">
            &larr;
          </button>
          <span className="text-lg font-medium">{t('Nueva orden')} · {t('Ítems')}</span>
        </header>

        {error && <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex gap-2">
          <button
            onClick={() => setPanelAbierto(panelAbierto === 'dispositivo' ? null : 'dispositivo')}
            className="flex-1 rounded-xl border border-border dark:border-dark-border py-3 text-sm font-medium"
          >
            + {t('Dispositivo')}
          </button>
          <button
            onClick={() => setPanelAbierto(panelAbierto === 'producto' ? null : 'producto')}
            className="flex-1 rounded-xl border border-border dark:border-dark-border py-3 text-sm font-medium"
          >
            + {t('Accesorio / producto')}
          </button>
          <button
            onClick={() => setPanelAbierto(panelAbierto === 'trabajo' ? null : 'trabajo')}
            className="flex-1 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-300 dark:border-amber-400/50 py-3 text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            🔧 {t('Servicio técnico')}
          </button>
        </div>

        {panelAbierto === 'dispositivo' && (
          <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-3 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() => setModoDispositivo('stock')}
                className={`flex-1 rounded-lg py-2 font-medium ${
                  modoDispositivo === 'stock' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                }`}
              >
                {t('Del stock')}
              </button>
              <button
                onClick={() => setModoDispositivo('nuevo')}
                className={`flex-1 rounded-lg py-2 font-medium ${
                  modoDispositivo === 'nuevo' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                }`}
              >
                {t('Cargar nuevo')}
              </button>
            </div>

            {modoDispositivo === 'stock' ? (
              <>
                <input
                  value={buscarDispositivo}
                  onChange={(e) => setBuscarDispositivo(e.target.value)}
                  placeholder={t('Buscar por modelo o IMEI...')}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                  {dispositivosFiltrados.length === 0 && (
                    <p className="text-xs text-muted dark:text-dark-text-secondary text-center py-2">{t('No hay dispositivos disponibles.')}</p>
                  )}
                  {dispositivosFiltrados.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => agregarDispositivoDelStock(d)}
                      className="rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-surface px-3 py-2 flex items-center justify-between text-left text-sm gap-2"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                      <MiniaturaDispositivo src={imagenPorNombreExacto(d.modelo, imagenesCarpetas)} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate">
                          {d.modelo} {d.capacidad_gb ? `· ${formatearGB(d.capacidad_gb)}` : ''} {d.color ? `· ${d.color}` : ''}
                        </span>
                        {d.imei && (
                          <span className="block text-xs font-bold font-mono text-ink dark:text-dark-text truncate">
                            {d.imei}
                          </span>
                        )}
                      </span>
                      </span>
                      <span className="text-right shrink-0">
                        {d.precio != null && <span className="block font-medium">{moneda}{d.precio.toLocaleString('es-AR')}</span>}
                        {d.precio_lista != null && (
                          <span className="block text-[11px] text-muted dark:text-dark-text-secondary">{t('Lista')} {moneda}{d.precio_lista.toLocaleString('es-AR')}</span>
                        )}
                        <EtiquetaFinanciacion max={guiaDe(d.financiacion_max_cuotas, d.categoria_id)} />
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  value={nuevoModelo}
                  onChange={(e) => setNuevoModelo(e.target.value)}
                  placeholder={t('Modelo (ej. iPhone 13)')}
                  list="carpetas-stock"
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <datalist id="carpetas-stock">
                  {carpetasStock.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <div className="flex gap-2">
                  {STORAGE_OPTIONS.map((gb) => (
                    <button
                      key={gb}
                      onClick={() => setNuevaCapacidad(gb)}
                      className={`flex-1 rounded-lg py-2 text-xs font-medium ${
                        nuevaCapacidad === gb ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                      }`}
                    >
                      {formatearGB(gb)}
                    </button>
                  ))}
                </div>
                <SelectorColorAuto label="Color" modelo={nuevoModelo} value={nuevoColor} onChange={setNuevoColor} />
                <SelectorEstadoDispositivo value={nuevoEstadoDispositivo} onChange={setNuevoEstadoDispositivo} />
                <input
                  value={nuevoImeiDispositivo}
                  onChange={(e) => setNuevoImeiDispositivo(e.target.value)}
                  placeholder={t('IMEI')}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm font-mono"
                />
                <input
                  value={nuevoPrecioDispositivo}
                  onChange={(e) => setNuevoPrecioDispositivo(sanitizarDecimal(e.target.value))}
                  placeholder={t('Precio')}
                  inputMode="decimal"
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <button
                  disabled={!nuevoModelo.trim() || cargandoDispositivo}
                  onClick={agregarDispositivoNuevo}
                  className="w-full rounded-lg bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  {cargandoDispositivo ? t('Agregando...') : t('Agregar al carrito')}
                </button>
              </div>
            )}
          </div>
        )}

        {panelAbierto === 'producto' && (
          <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-3 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() => setModoProducto('catalogo')}
                className={`flex-1 rounded-lg py-2 font-medium ${
                  modoProducto === 'catalogo' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                }`}
              >
                {t('Del catálogo')}
              </button>
              <button
                onClick={() => setModoProducto('manual')}
                className={`flex-1 rounded-lg py-2 font-medium ${
                  modoProducto === 'manual' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                }`}
              >
                {t('Cargar a mano')}
              </button>
            </div>

            {modoProducto === 'catalogo' ? (
              <div className="flex flex-col gap-2">
                <input
                  value={buscarProducto}
                  onChange={(e) => setBuscarProducto(e.target.value)}
                  placeholder={t('Buscar producto...')}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-96 overflow-y-auto">
                {productos.length === 0 && (
                  <p className="col-span-full text-xs text-muted dark:text-dark-text-secondary text-center py-2">
                    {t('Todavía no cargaste productos en Stock > Accesorios.')}
                  </p>
                )}
                {productos.length > 0 && productosFiltrados.length === 0 && (
                  <p className="col-span-full text-xs text-muted dark:text-dark-text-secondary text-center py-2">
                    {t('No hay productos que coincidan.')}
                  </p>
                )}
                {productosFiltrados.map((p, i) => (
                  <button
                    key={p.id}
                    onClick={() => agregarProductoDelCatalogo(p)}
                    className="group rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface p-2.5 flex flex-col items-center gap-1 text-center"
                  >
                    <span className="block animate-flotar" style={{ animationDelay: `${(i % 3) * 0.4}s` }}>
                      {p.imagen_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.imagen_url}
                          alt=""
                          className="h-16 w-16 object-contain transition-transform duration-300 ease-out group-hover:animate-vaivenLateral"
                        />
                      ) : (
                        <div className="h-16 w-16 rounded-lg bg-canvas dark:bg-dark-bg flex items-center justify-center text-2xl">📦</div>
                      )}
                    </span>
                    <span className="text-xs font-medium leading-tight line-clamp-2">{p.nombre}</span>
                    {p.precio != null && <span className="text-xs font-semibold">{moneda}{p.precio.toLocaleString('es-AR')}</span>}
                    {p.precio_lista != null && (
                      <span className="text-[10px] text-muted dark:text-dark-text-secondary">{t('Lista')} {moneda}{p.precio_lista.toLocaleString('es-AR')}</span>
                    )}
                    <EtiquetaFinanciacion max={guiaDe(p.financiacion_max_cuotas, p.categoria_id)} />
                  </button>
                ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  value={productoManualNombre}
                  onChange={(e) => setProductoManualNombre(e.target.value)}
                  placeholder={t('Nombre del ítem')}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <input
                    value={productoManualCantidad}
                    onChange={(e) => setProductoManualCantidad(e.target.value)}
                    placeholder={t('Cantidad')}
                    inputMode="numeric"
                    className="w-1/3 bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                  />
                  <input
                    value={productoManualPrecio}
                    onChange={(e) => setProductoManualPrecio(sanitizarDecimal(e.target.value))}
                    placeholder={t('Precio unitario')}
                    inputMode="decimal"
                    className="flex-1 bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <button
                  disabled={!productoManualNombre.trim()}
                  onClick={agregarProductoManual}
                  className="w-full rounded-lg bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  {t('Agregar al carrito')}
                </button>
              </div>
            )}
          </div>
        )}

        {panelAbierto === 'trabajo' && (
          <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-3 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() => setModoTrabajo('catalogo')}
                className={`flex-1 rounded-lg py-2 font-medium ${
                  modoTrabajo === 'catalogo' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                }`}
              >
                {t('Del catálogo')}
              </button>
              <button
                onClick={() => setModoTrabajo('manual')}
                className={`flex-1 rounded-lg py-2 font-medium ${
                  modoTrabajo === 'manual' ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                }`}
              >
                {t('Cargar a mano')}
              </button>
            </div>

            <div>
              <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">
                {t('Modelo del equipo (opcional, ej. iPhone 13)')}
              </label>
              <input
                value={trabajoModelo}
                onChange={(e) => setTrabajoModelo(e.target.value)}
                placeholder={t('¿A qué iPhone se le hace el arreglo?')}
                list="carpetas-stock-trabajo"
                className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
              />
              <datalist id="carpetas-stock-trabajo">
                {carpetasStockTrabajo.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('IMEI del equipo (opcional)')}</label>
              <input
                value={trabajoImei}
                onChange={(e) => setTrabajoImei(e.target.value)}
                placeholder={t('IMEI')}
                inputMode="numeric"
                className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm font-mono"
              />
            </div>
            <SelectorColorAuto label={t('Color del equipo (opcional)')} modelo={trabajoModelo} value={trabajoColor} onChange={setTrabajoColor} />

            <div className="flex flex-col gap-2 border-t border-border dark:border-dark-border pt-3">
              <SelectorTipoDispositivo value={trabajoTipoDispositivo} onChange={setTrabajoTipoDispositivo} />
              <p className="text-xs font-medium text-muted dark:text-dark-text-secondary">
                {t('¿Cómo entra el equipo? (para saber qué se garantiza al entregarlo)')}
              </p>
              <CheckTri label={t('Enciende')} valor={trabajoEnciende} onChange={setTrabajoEnciende} />
              {trabajoTipoDispositivo === 'celular' &&
                ITEMS_CHECKLIST_INGRESO.map((item) => {
                const deshabilitado = CAMPOS_DEPENDEN_MODULO.includes(item.campo) && trabajoChecklist.modulo_ok === false;
                return (
                  <CheckTri
                    key={item.campo}
                    label={t(item.label)}
                    disabled={deshabilitado}
                    valor={deshabilitado ? null : trabajoChecklist[item.campo] ?? null}
                    onChange={(v) => setTrabajoChecklist((p) => ({ ...p, [item.campo]: v }))}
                  />
                );
              })}
              <CheckTri label={t('Humedad / manipulación')} valor={trabajoHumedad} onChange={setTrabajoHumedad} invertido />
              <textarea
                value={trabajoExcepcionGarantia}
                onChange={(e) => setTrabajoExcepcionGarantia(e.target.value)}
                placeholder={t('Excepción adicional a la garantía (opcional, ej. "por golpe fuerte, no garantizamos Face ID")')}
                rows={2}
                className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
              />
              <TextoCondicionGenerado datos={datosChecklistTrabajo()} />
              <p className="text-[10px] text-muted dark:text-dark-text-secondary -mt-1">
                {t('Al agregar el trabajo al carrito, este texto se suma solo a la nota de la boleta — la garantía general que ya configuraste en Configuración > Datos del negocio sigue apareciendo igual, esto es aparte.')}
              </p>
            </div>

            {modoTrabajo === 'catalogo' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-96 overflow-y-auto">
                {trabajos.length === 0 && (
                  <p className="col-span-full text-xs text-muted dark:text-dark-text-secondary text-center py-2">
                    {t('Todavía no cargaste trabajos en Servicio Técnico.')}
                  </p>
                )}
                {trabajos.map((trab, i) => (
                  <button
                    key={trab.id}
                    onClick={() => agregarTrabajoDelCatalogo(trab)}
                    className="group rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface p-2.5 flex flex-col items-center gap-1 text-center"
                  >
                    <span className="block animate-flotar" style={{ animationDelay: `${(i % 3) * 0.4}s` }}>
                      {trab.imagen_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={trab.imagen_url}
                          alt=""
                          className="h-16 w-16 object-contain transition-transform duration-300 ease-out group-hover:animate-vaivenLateral"
                        />
                      ) : (
                        <div className="h-16 w-16 rounded-lg bg-canvas dark:bg-dark-bg flex items-center justify-center text-2xl">🔧</div>
                      )}
                    </span>
                    <span className="text-xs font-medium leading-tight line-clamp-2">{trab.nombre}</span>
                    {trab.precio != null && <span className="text-xs font-semibold">{moneda}{trab.precio.toLocaleString('es-AR')}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  value={trabajoManualNombre}
                  onChange={(e) => setTrabajoManualNombre(e.target.value)}
                  placeholder={t('Nombre del arreglo')}
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <input
                  value={trabajoManualPrecio}
                  onChange={(e) => setTrabajoManualPrecio(sanitizarDecimal(e.target.value))}
                  placeholder={t('Precio')}
                  inputMode="decimal"
                  className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <button
                  disabled={!trabajoManualNombre.trim()}
                  onClick={agregarTrabajoManual}
                  className="w-full rounded-lg bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  {t('Agregar al carrito')}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {carrito.length === 0 && (
            <p className="text-sm text-muted dark:text-dark-text-secondary text-center mt-4">{t('El carrito está vacío. Agregá al menos un ítem.')}</p>
          )}
          {carrito.map((i) => (
            <div
              key={i.tempId}
              className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card px-4 py-3 flex items-center justify-between"
            >
              <div className="flex-1">
                <p className="text-sm font-medium">{i.descripcion}</p>
                <div className="flex items-center gap-1 text-xs text-muted dark:text-dark-text-secondary mt-0.5">
                  <input
                    value={i.cantidad}
                    onChange={(e) => actualizarCantidadItem(i.tempId, e.target.value)}
                    disabled={i.tipo === 'dispositivo'}
                    title={i.tipo === 'dispositivo' ? t('Un dispositivo del stock siempre se vende de a uno') : undefined}
                    inputMode="numeric"
                    className="w-12 bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded px-1 py-0.5 text-xs text-center disabled:opacity-50"
                  />
                  <span>×</span>
                  <span>{moneda}</span>
                  <InputDecimal
                    value={i.precioUnitario}
                    onChange={(n) => actualizarPrecioItem(i.tempId, n)}
                    className={`w-20 bg-white dark:bg-dark-surface border rounded px-1 py-0.5 text-xs ${
                      i.precioUnitario <= 0 ? 'border-bad text-bad' : 'border-border dark:border-dark-border'
                    }`}
                  />
                </div>
                {i.precioUnitario <= 0 && (
                  <p className="text-[11px] text-bad mt-0.5">⚠️ {t('Cargá el valor de la unidad')}</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <p className="text-sm font-medium">{moneda}{(i.cantidad * i.precioUnitario).toLocaleString('es-AR')}</p>
                <button onClick={() => quitarDelCarrito(i.tempId)} className="text-xs text-bad underline">
                  {t('Quitar')}
                </button>
              </div>
            </div>
          ))}
        </div>

        {carrito.length > 0 && (
          <div className="flex items-center justify-between text-sm font-medium border-t border-border dark:border-dark-border pt-3">
            <span>{t('Subtotal')}</span>
            <span>{moneda}{subtotal.toLocaleString('es-AR')}</span>
          </div>
        )}

        {hayItemSinPrecio && (
          <p className="text-xs text-bad text-center">
            {t('Hay un ítem sin precio cargado — no se puede facturar así. Cargá el valor de la unidad para continuar.')}
          </p>
        )}

        <button
          disabled={carrito.length === 0 || hayItemSinPrecio}
          onClick={() => {
            setAnticipo('');
            setImpuesto('');
            setStep('confirmar');
          }}
          className="mt-auto w-full rounded-2xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-4 text-center text-base font-medium text-white disabled:opacity-40"
        >
          {t('Continuar')}
        </button>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col px-6 py-6 gap-4">
      <header className="flex items-center gap-3">
        <button onClick={() => setStep('carrito')} className="text-2xl leading-none">
          &larr;
        </button>
        <span className="text-lg font-medium">{t('Nueva orden')} · {t('Confirmar')}</span>
      </header>

      {error && <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{error}</p>}

      <div className="rounded-xl bg-white dark:bg-dark-surface border border-border dark:border-dark-border px-4 py-3 text-sm flex flex-col gap-1">
        <p>
          <span className="text-muted dark:text-dark-text-secondary">{t('Cliente:')}</span>{' '}
          {modoCliente === 'existente'
            ? `${clienteElegido?.nombre} ${clienteElegido?.apellido || ''}`
            : modoCliente === 'consumidor_final'
              ? t('Consumidor final')
              : nuevoNombre}
        </p>
        <p>
          <span className="text-muted dark:text-dark-text-secondary">{t('Ítems:')}</span> {carrito.length}
        </p>
      </div>

      {monedasDisponibles.length > 1 && (
        <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-3 flex flex-col gap-2">
          <span className="text-sm font-medium">{t('¿En qué moneda mostrar el monto en la boleta?')}</span>
          <div className="flex gap-2">
            {([
              { v: 'principal', t: `${t('Solo')} ${simboloMoneda(monedasDisponibles[0])}` },
              { v: 'ambas', t: t('Ambas') },
            ] as const).map((op) => (
              <button
                key={op.v}
                type="button"
                onClick={() => {
                  setBoletaMoneda(op.v);
                  setMontoSecundarioTocado(false);
                }}
                className={`flex-1 rounded-xl py-2 text-sm font-medium ${
                  boletaMoneda === op.v
                    ? 'bg-accent dark:bg-dark-accent text-white'
                    : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
                }`}
              >
                {op.t}
              </button>
            ))}
          </div>
          {muestraSecundaria && (
            <>
              <label className="text-xs text-muted dark:text-dark-text-secondary mt-1">
                {t('Monto en')} {monedasDisponibles[1]} {t('(calculado con tu tipo de cambio, lo podés corregir)')}
              </label>
              <input
                value={montoSecundario}
                onChange={(e) => {
                  setMontoSecundario(sanitizarDecimal(e.target.value));
                  setMontoSecundarioTocado(true);
                }}
                inputMode="decimal"
                placeholder={`${t('Monto en')} ${monedasDisponibles[1]}`}
                className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
              />
              <p className="text-xs text-muted dark:text-dark-text-secondary">
                {t('Las Estadísticas siempre se calculan en')} {monedasDisponibles[0]} {t('(tu moneda principal). Esto solo cambia cómo se ve la boleta del cliente.')}
              </p>
            </>
          )}
        </div>
      )}

      <div>
        <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Vendedor')}</label>
        <select
          value={vendedorId}
          onChange={(e) => setVendedorId(e.target.value)}
          className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
        >
          <option value="" disabled>
            {t('Elegí quién atendió esta venta...')}
          </option>
          {vendedores.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nombre}
            </option>
          ))}
        </select>
        {!vendedorId && vendedores.length > 0 && (
          <p className="text-[10px] text-warn mt-1">
            {t('Es obligatorio para poder confirmar la orden — así no queda como "Sin asignar" en Estadísticas.')}
          </p>
        )}
        {vendedores.length === 0 && (
          <p className="text-[10px] text-muted dark:text-dark-text-secondary mt-1">
            {t('Todavía no cargaste vendedores en Configuración — podés confirmar sin elegir uno, pero después no vas a poder saber quién hizo esta venta en Estadísticas.')}
          </p>
        )}
      </div>

      {planes.length > 0 && subtotal > 0 && (
        <div>
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Plan de pago')}</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setCuotasElegidas(0)}
              className={`rounded-xl px-3 py-2 text-sm font-medium ${
                cuotasElegidas === 0 ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
              }`}
            >
              {t('Contado')}
              <span className="block text-[10px] opacity-80 font-normal">{t('ahora · sin recargo')}</span>
            </button>
            {planes.map((p) => (
              <button
                key={p.cuotas}
                onClick={() => setCuotasElegidas(p.cuotas)}
                className={`rounded-xl px-3 py-2 text-sm font-medium text-center ${
                  cuotasElegidas === p.cuotas ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
                }`}
              >
                {t(etiquetaCuotas(p.cuotas))}
                <span className="block text-[10px] opacity-80 font-normal">
                  {t('de')} {moneda}{formatearMonto(valorCuota(subtotal, p.cuotas, p.interes))}
                </span>
              </button>
            ))}
          </div>
          {cuotasElegidas >= 1 && (
            <p className="text-[11px] text-muted dark:text-dark-text-secondary mt-1">
              {cuotasElegidas === 1 ? `${t('Paga a ~1 mes:')} ` : ''}
              {t(etiquetaCuotas(cuotasElegidas))} {t('de')} {moneda}
              {formatearMonto(valorCuota(subtotal, cuotasElegidas, interesPlan))} · {t('total financiado')}{' '}
              {moneda}{formatearMonto(subtotalFinanciado)} ({t('interés')} {interesPlan}%)
            </p>
          )}
        </div>
      )}

      {comisionesActivas && mostrarTipoVenta && (
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs text-muted dark:text-dark-text-secondary">{t('Tipo de venta')}</label>
          <div className="inline-flex items-center gap-1 rounded-xl bg-canvas dark:bg-dark-bg p-0.5">
            {(['minorista', 'mayorista'] as const).map((tv) => (
              <button
                key={tv}
                type="button"
                onClick={() => setTipoVenta(tv)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  tipoVenta === tv
                    ? 'bg-white dark:bg-dark-surface-elevated text-ink dark:text-dark-text shadow-card'
                    : 'text-muted dark:text-dark-text-secondary'
                }`}
              >
                {t(tv)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label className="text-xs text-muted dark:text-dark-text-secondary">{t('Cómo se paga')}</label>
          <button
            onClick={() => {
              const nuevo = !pagoMixto;
              setPagoMixto(nuevo);
              if (nuevo && lineasPago.length === 0) {
                setLineasPago([{ tempId: idTemporal(), medio: 'efectivo', monto: total > 0 ? String(Math.round(total * 100) / 100) : '' }]);
              }
            }}
            className="text-xs text-accent dark:text-dark-accent underline"
          >
            {pagoMixto ? t('Un solo medio') : t('Dividir en varios (mixto)')}
          </button>
        </div>

        {!pagoMixto ? (
          <div className="flex flex-wrap gap-2">
            {medios.map((m) => (
              <button
                key={m.codigo}
                onClick={() => setMedioSimple(m.codigo)}
                className={`rounded-xl px-3 py-2 text-sm font-medium ${
                  medioSimple === m.codigo ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
                }`}
              >
                {m.icono} {t(m.label)}
              </button>
            ))}
            {ctaCteDisponible && (
              <button
                onClick={() => setMedioSimple(CUENTA_CORRIENTE)}
                className={`rounded-xl px-3 py-2 text-sm font-medium ${
                  medioSimple === CUENTA_CORRIENTE ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-white dark:bg-dark-surface border border-border dark:border-dark-border text-ink dark:text-dark-text'
                }`}
              >
                📒 {t('Cuenta corriente')}
              </button>
            )}
            {/* Antes esto era solo un link de texto chico más abajo, separado
                de los demás medios de pago — quedaba invisible al lado de
                los botones grandes de arriba. Ahora es un botón más en la
                misma fila, aunque todavía no esté habilitada para este
                cliente (con otro estilo, para que se note la diferencia). */}
            {!ctaCteDisponible && clienteElegido && !clienteElegido.suspendido && !saldoClienteError && puedeVender && (
              <button
                onClick={() => setHabilitandoCta((v) => !v)}
                className={`rounded-xl px-3 py-2 text-sm font-medium border border-dashed ${
                  habilitandoCta
                    ? 'border-accent dark:border-dark-accent text-accent dark:text-dark-accent bg-accent-soft dark:bg-dark-accent-soft'
                    : 'border-border dark:border-dark-border text-muted dark:text-dark-text-secondary'
                }`}
              >
                📒 {t('Cuenta corriente (habilitar)')}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {lineasPago.map((l) => (
              <div key={l.tempId} className="flex gap-2 items-center">
                <select
                  value={l.medio}
                  onChange={(e) => actualizarLineaPago(l.tempId, 'medio', e.target.value)}
                  className="flex-1 bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-2 py-2 text-sm"
                >
                  {medios.map((m) => (
                    <option key={m.codigo} value={m.codigo}>
                      {t(m.label)}
                    </option>
                  ))}
                  {ctaCteDisponible && <option value={CUENTA_CORRIENTE}>{t('Cuenta corriente')}</option>}
                </select>
                <input
                  value={l.monto}
                  onChange={(e) => actualizarLineaPago(l.tempId, 'monto', sanitizarDecimal(e.target.value))}
                  inputMode="decimal"
                  placeholder={t('Monto')}
                  className="w-28 bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                />
                <button onClick={() => quitarLineaPago(l.tempId)} className="text-bad text-xs font-medium shrink-0">
                  {t('Quitar')}
                </button>
              </div>
            ))}
            <button
              onClick={agregarLineaPago}
              className="rounded-lg border border-border dark:border-dark-border py-2 text-sm font-medium"
            >
              + {t('Agregar medio')}
            </button>
            {/* En modo mixto, cuenta corriente solo aparece en el <select> de
                cada línea si ya está habilitada — acá va el mismo disparador
                del modo simple para poder habilitarla sin cambiar de modo. */}
            {!ctaCteDisponible && clienteElegido && !clienteElegido.suspendido && !saldoClienteError && puedeVender && (
              <button
                onClick={() => setHabilitandoCta((v) => !v)}
                className="self-start text-xs text-accent dark:text-dark-accent underline"
              >
                📒 {t('Habilitar cuenta corriente para este cliente')}
              </button>
            )}
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted dark:text-dark-text-secondary">{t('Asignado')}</span>
              <span className={asignacionOk ? 'text-good font-medium' : 'text-warn font-medium'}>
                {moneda}{formatearMonto(montoAsignado)} / {moneda}{formatearMonto(total)}
                {asignacionOk ? ' ✓' : ''}
              </span>
            </div>
            {!asignacionOk && restantePorAsignar > 0 && ctaCteDisponible && (
              <button
                onClick={() =>
                  setLineasPago((ls) => [
                    ...ls,
                    { tempId: idTemporal(), medio: CUENTA_CORRIENTE, monto: String(Math.round(restantePorAsignar * 100) / 100) },
                  ])
                }
                className="text-xs text-accent dark:text-dark-accent underline self-start"
              >
                {t('Poner el resto')} ({moneda}{formatearMonto(restantePorAsignar)}) {t('en cuenta corriente')}
              </button>
            )}
            {!asignacionOk && (
              <p className="text-[10px] text-warn">
                {t('La suma de los medios tiene que dar el total.')}{' '}
                {restantePorAsignar > 0
                  ? `${t('Falta asignar')} ${moneda}${formatearMonto(restantePorAsignar)}.`
                  : `${t('Te pasaste por')} ${moneda}${formatearMonto(-restantePorAsignar)}.`}
              </p>
            )}
          </div>
        )}

        {ctaCteDisponible && montoCuentaCorriente > 0 && (
          <div className="rounded-lg bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border px-3 py-2 text-xs flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="text-muted dark:text-dark-text-secondary">📒 {t('Queda debiendo')}</span>
              <span className="font-medium">{moneda}{formatearMonto(montoCuentaCorriente)}</span>
            </div>
            {saldoCliente > 0 && (
              <div className="flex justify-between">
                <span className="text-muted dark:text-dark-text-secondary">{t('Deuda anterior del cliente (todas las sucursales)')}</span>
                <span>{moneda}{formatearMonto(saldoCliente)}</span>
              </div>
            )}
            {vencidasCliente && vencidasCliente.cuotas > 0 && (
              <p className="text-bad font-medium">
                ⚠ {t('Tiene')} {vencidasCliente.cuotas} {vencidasCliente.cuotas === 1 ? t('cuota vencida') : t('cuotas vencidas')} ({moneda}
                {formatearMonto(vencidasCliente.monto)})
              </p>
            )}
            {clienteElegido?.limite_credito != null && (
              <div className="flex justify-between">
                <span className="text-muted dark:text-dark-text-secondary">{t('Límite de crédito')}</span>
                <span>{moneda}{formatearMonto(clienteElegido.limite_credito)}</span>
              </div>
            )}
            {excedeLimite && (
              <p className="text-bad">
                {t('Supera el límite de crédito (disponible')} {moneda}
                {formatearMonto(Math.max(0, creditoDisponible))}). {t('No se puede confirmar hasta cobrarle o subirle el límite.')}
              </p>
            )}
          </div>
        )}

        {ctaCteDisponible && montoCuentaCorriente > 0 && puedeGestionarFinanciacion && (
          <div className="rounded-lg border border-dashed border-border dark:border-dark-border p-2.5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                const nuevo = !financiarActivo;
                setFinanciarActivo(nuevo);
                if (nuevo && !financiarPrimeraFecha) {
                  setFinanciarPrimeraFecha(aFechaISO(sumarMesConClamp(new Date(), 1)));
                }
              }}
              className="flex items-center justify-between text-xs font-medium"
            >
              <span>🧾 {t('Financiar en cuotas propias (con vencimientos)')}</span>
              <span className={`rounded-full px-2 py-0.5 ${financiarActivo ? 'bg-accent dark:bg-dark-accent text-white' : 'bg-canvas dark:bg-dark-bg text-muted dark:text-dark-text-secondary'}`}>
                {financiarActivo ? t('Activado') : t('Desactivado')}
              </span>
            </button>
            {!financiarActivo && (
              <p className="text-[10px] text-muted dark:text-dark-text-secondary">
                {t('Si no lo activás, lo que queda debiendo entra como un cargo único a cuenta corriente (como siempre). Activándolo, se arma un cronograma con una cuota y un vencimiento por mes.')}
              </p>
            )}
            {financiarActivo && (
              <>
                {maxCuotasCarrito != null && (
                  <div
                    className={`rounded-lg px-2.5 py-2 text-xs flex flex-col gap-1.5 ${
                      fueraDeGuia ? 'border border-warn/50 bg-warn/10' : 'bg-accent-soft dark:bg-dark-accent-soft'
                    }`}
                  >
                    <p className={fueraDeGuia ? 'font-medium' : ''}>
                      {fueraDeGuia ? '⚠ ' : '💳 '}
                      {mensajeAvisoGuia(maxCuotasCarrito, variosConGuia, t)}
                    </p>
                    {fueraDeGuia && (
                      <>
                        <p className="text-[11px] text-muted dark:text-dark-text-secondary">
                          {t('Podés seguir, pero escribí el motivo: queda registrado en "Créditos fuera de la guía".')}
                        </p>
                        <input
                          value={motivoFueraGuia}
                          onChange={(e) => setMotivoFueraGuia(e.target.value)}
                          placeholder={t('Motivo para financiar fuera de la guía (obligatorio)')}
                          className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                        />
                      </>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-muted dark:text-dark-text-secondary block mb-1">
                      {t('Cantidad de cuotas')} <EtiquetaFinanciacion max={maxCuotasCarrito} className="ml-1" />
                    </label>
                    <input
                      value={financiarCuotas}
                      inputMode="numeric"
                      onChange={(e) => setFinanciarCuotas(e.target.value.replace(/[^\d]/g, ''))}
                      className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted dark:text-dark-text-secondary block mb-1">{t('Fecha de la 1ª cuota')}</label>
                    <CampoFecha value={financiarPrimeraFecha} onChange={setFinanciarPrimeraFecha} ancho="completo" />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted dark:text-dark-text-secondary block mb-1">{t('Recargo por financiar (%)')}</label>
                    <input
                      value={recargoFinanciacion}
                      onChange={(e) => setRecargoFinanciacion(sanitizarDecimal(e.target.value))}
                      inputMode="decimal"
                      placeholder="0"
                      className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  {recargoFinanciacionMonto > 0 && (
                    <div className="flex items-end">
                      <p className="text-[10px] text-muted dark:text-dark-text-secondary pb-2">
                        {t('Se suma')} {moneda}{formatearMonto(recargoFinanciacionMonto)} {t('solo sobre el saldo financiado, no sobre el anticipo.')}
                      </p>
                    </div>
                  )}
                </div>
                {previewFinanciacion ? (
                  <div className="flex flex-col gap-0.5 max-h-32 overflow-y-auto">
                    {previewFinanciacion.map((c) => (
                      <div key={c.numero} className="flex items-center justify-between text-[11px] text-muted dark:text-dark-text-secondary">
                        <span>{t('Cuota')} {c.numero}/{financiarCuotasNum}</span>
                        <span>{new Date(c.fecha_vencimiento + 'T00:00:00').toLocaleDateString('es-AR')}</span>
                        <span className="font-medium text-ink dark:text-dark-text">{moneda}{formatearMonto(c.importe)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-warn">{t('Completá cantidad de cuotas y fecha de la 1ª para ver el cronograma.')}</p>
                )}
              </>
            )}
          </div>
        )}

        {clienteElegido && !ctaCteDisponible && (saldoClienteError || clienteElegido.suspendido) && (
          <p className="text-[10px] text-muted dark:text-dark-text-secondary">
            {saldoClienteError
              ? t('No pudimos confirmar el saldo de este cliente, así que por las dudas no se puede vender a cuenta corriente ahora. Probá de nuevo en un momento.')
              : t('Este cliente está suspendido para cuenta corriente.')}
          </p>
        )}

        {habilitandoCta && !ctaCteDisponible && (
          <div className="rounded-lg bg-canvas dark:bg-dark-bg p-2.5 flex flex-col gap-2">
            <p className="text-[10px] text-muted dark:text-dark-text-secondary">
              {t('Cuenta corriente = la financiación propia del local (fiado, sin interés fijo) — distinta de las cuotas de arriba. Se habilita para este cliente y queda usada en esta misma venta.')}
            </p>
            <div className="flex gap-2">
              <label className="flex-1 flex flex-col gap-0.5">
                <span className="text-[10px] text-muted dark:text-dark-text-secondary">{t('Límite de crédito (opcional)')}</span>
                <input
                  value={limiteCtaInline}
                  onChange={(e) => setLimiteCtaInline(sanitizarDecimal(e.target.value))}
                  inputMode="decimal"
                  placeholder={t('Sin límite')}
                  className="bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-2 py-1.5 text-xs"
                />
              </label>
              <label className="flex-1 flex flex-col gap-0.5">
                <span className="text-[10px] text-muted dark:text-dark-text-secondary">{t('Plazo (días)')}</span>
                <input
                  value={plazoCtaInline}
                  onChange={(e) => setPlazoCtaInline(e.target.value.replace(/\D/g, ''))}
                  inputMode="numeric"
                  className="bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-2 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                disabled={guardandoCtaInline}
                onClick={habilitarCtaCteInline}
                className="flex-1 rounded-lg bg-accent dark:bg-dark-accent text-white py-1.5 text-xs font-medium disabled:opacity-40"
              >
                {guardandoCtaInline ? t('Habilitando...') : t('Habilitar y usar en esta venta')}
              </button>
              <button
                onClick={() => setHabilitandoCta(false)}
                className="rounded-lg border border-border dark:border-dark-border px-3 py-1.5 text-xs font-medium"
              >
                {t('Cancelar')}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <div className="flex-1">
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Anticipo')}</label>
          <input
            value={anticipo}
            onChange={(e) => setAnticipo(sanitizarDecimal(e.target.value))}
            inputMode="decimal"
            placeholder="0"
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
          />
        </div>
        <div className="flex-1">
          <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">{t('Impuesto %')}</label>
          <input
            value={impuesto}
            onChange={(e) => setImpuesto(sanitizarDecimal(e.target.value))}
            inputMode="decimal"
            placeholder="0"
            className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
          />
        </div>
      </div>

      {pais === 'VE' && (
        <label className="flex items-center justify-between gap-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface px-4 py-3 text-sm cursor-pointer">
          <span className="flex flex-col">
            <span className="font-medium">{t('Recargo IGTF (3%)')}</span>
            <span className="text-xs text-muted dark:text-dark-text-secondary">
              {igtfMonto > 0
                ? `${t('Se suma')} ${moneda}${formatearMonto(igtfMonto)}`
                : t('Se sugiere solo si se cobra con Zelle — tildalo a mano si cobraste en efectivo en dólares u otra divisa.')}
            </span>
          </span>
          <input
            type="checkbox"
            checked={igtfActivo}
            onChange={(e) => setIgtfManual(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-accent dark:accent-dark-accent"
          />
        </label>
      )}

      <div>
        <label className="text-xs text-muted dark:text-dark-text-secondary block mb-1">
          {t('Nota para la boleta (opcional)')}
        </label>
        <textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          rows={2}
          placeholder={t('Ej. el equipo tiene un detalle en la pantalla, se vende igual con este descuento')}
          className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-xl px-4 py-3 text-sm"
        />
      </div>

      <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-3 flex items-center justify-between gap-3">
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={incluirGarantia}
            onChange={(e) => setIncluirGarantia(e.target.checked)}
            className="h-5 w-5 accent-ink"
          />
          <span className="text-sm font-medium">{t('Incluir el texto de garantía en la boleta')}</span>
        </label>
        <Link
          href="/configuracion/negocio"
          target="_blank"
          className="text-xs text-accent dark:text-dark-accent underline shrink-0"
        >
          {t('Editar texto')}
        </Link>
      </div>

      <div className="rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-surface shadow-card p-3 flex flex-col gap-3">
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={canjeActivo}
            onChange={(e) => setCanjeActivo(e.target.checked)}
            className="h-5 w-5 accent-ink"
          />
          <span className="text-sm font-medium">{t('Plan canje: recibo uno o más dispositivos como parte de pago')}</span>
        </label>

        {canjesCarrito.length > 0 && (
          <div className="flex flex-col gap-2">
            {canjesCarrito.map((c, idx) => (
              <div
                key={c.tempId}
                className="rounded-lg border border-border dark:border-dark-border px-3 py-2 flex items-center justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-medium flex items-center gap-1.5 flex-wrap">
                    {canjesCarrito.length > 1 ? `${idx + 1}. ` : ''}
                    {c.modelo}
                    {c.capacidad_gb ? ` · ${formatearGB(c.capacidad_gb)}` : ''}
                    {c.color ? ` · ${c.color}` : ''}
                    {c.condicion === 'sellado' && (
                      <span className="text-[10px] font-bold text-black bg-gradient-to-b from-amber-300 to-amber-500 border border-black/40 rounded-full px-2 py-0.5">
                        ✦ {t('SELLADO')}
                      </span>
                    )}
                  </p>
                  {c.imei && <p className="text-xs text-muted dark:text-dark-text-secondary font-mono">{t('IMEI:')} {c.imei}</p>}
                  {c.ubicacion_fisica && <p className="text-xs text-muted dark:text-dark-text-secondary">📍 {c.ubicacion_fisica}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-muted dark:text-dark-text-secondary">{moneda}</span>
                  <input
                    value={c.monto}
                    onChange={(e) => actualizarMontoCanje(c.tempId, sanitizarDecimal(e.target.value))}
                    inputMode="decimal"
                    placeholder={t('Monto')}
                    className="w-24 bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border rounded px-2 py-1 text-sm"
                  />
                  <button onClick={() => quitarCanje(c.tempId)} className="text-bad text-xs font-medium">
                    {t('Quitar')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {canjeActivo && (
          <div className="flex flex-col gap-2">
            <input
              value={canjeModelo}
              onChange={(e) => setCanjeModelo(e.target.value)}
              placeholder={t('Modelo del dispositivo entregado')}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
            />
            <SelectorEstadoDispositivo value={canjeCondicion} onChange={setCanjeCondicion} label={t('Estado')} />
            <div className="flex gap-2">
              {STORAGE_OPTIONS.map((gb) => (
                <button
                  key={gb}
                  onClick={() => setCanjeCapacidad(gb)}
                  className={`flex-1 rounded-lg py-2 text-xs font-medium ${
                    canjeCapacidad === gb ? 'bg-accent dark:bg-dark-accent text-white' : 'border border-border dark:border-dark-border'
                  }`}
                >
                  {formatearGB(gb)}
                </button>
              ))}
            </div>
            <SelectorColorAuto modelo={canjeModelo} value={canjeColor} onChange={setCanjeColor} />
            <input
              value={canjeBateria}
              onChange={(e) => setCanjeBateria(e.target.value)}
              placeholder={t('Batería %')}
              inputMode="numeric"
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
            />
            <input
              value={canjeImei}
              onChange={(e) => setCanjeImei(e.target.value)}
              placeholder={t('IMEI')}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm font-mono"
            />
            <input
              value={canjeUbicacion}
              onChange={(e) => setCanjeUbicacion(e.target.value)}
              placeholder={t('Ubicación física (ej. Estante A-3, Tribuna)')}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
            />
            <input
              value={canjeMonto}
              onChange={(e) => setCanjeMonto(sanitizarDecimal(e.target.value))}
              placeholder={t('Monto reconocido')}
              inputMode="decimal"
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
            />
            <textarea
              value={canjeDetalles}
              onChange={(e) => setCanjeDetalles(e.target.value)}
              placeholder={t('Detalles del dispositivo (ej. no anda el parlante, módulo con detalle)')}
              rows={3}
              className="w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm"
            />
            <button
              onClick={agregarCanje}
              disabled={!canjeModelo.trim()}
              className="rounded-lg border border-border dark:border-dark-border py-2 text-sm font-medium disabled:opacity-40"
            >
              + {t('Agregar este dispositivo')}
            </button>
            <p className="text-xs text-muted dark:text-dark-text-secondary">
              {t('El monto reconocido ya se descuenta del total y el dispositivo se guarda en Plan Canje al confirmar la orden (no entra directo al stock). Usá')} <span className="font-medium">+ {t('Agregar este dispositivo')}</span> {t('solo si vas a cargar más de uno.')}
            </p>
          </div>
        )}
      </div>

      {igtfMonto > 0 && (
        <div className="flex items-center justify-between text-xs text-muted dark:text-dark-text-secondary">
          <span>{t('Recargo IGTF (3%)')}</span>
          <span>{moneda}{formatearMonto(igtfMonto)}</span>
        </div>
      )}

      <div className="flex items-center justify-between text-lg font-medium border-t border-border dark:border-dark-border pt-3">
        <span>{t('Total')}</span>
        <span>{moneda}{total.toLocaleString('es-AR')}</span>
      </div>

      {derivacionTrabajo && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-400/10 dark:border-amber-400/50 p-4 flex flex-col gap-2">
          <p className="font-semibold text-amber-900 dark:text-amber-300">🔧 {t('Este equipo va a Servicio Técnico')}</p>
          <p className="text-xs text-amber-800/90 dark:text-amber-300/70 -mt-1">
            {t('Se deriva automáticamente al confirmar la orden — no hace falta tildar nada. Podés agregar el motivo, la prioridad y fotos de evidencia acá, o completarlas después desde la ficha en Servicio Técnico.')}
          </p>
          <DerivacionCard
            der={derivacionTrabajo}
            t={t}
            mostrarCheckbox={false}
            onChange={actualizarDerivacionTrabajo}
            cargandoFoto={cargandoFotoTrabajo}
            onElegirFoto={elegirFotoTrabajo}
            onQuitarFoto={quitarFotoTrabajo}
          />
        </div>
      )}

      {puedeRecibirServicioTecnico && carrito.some((i) => i.tipo === 'dispositivo') && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-400/10 dark:border-amber-400/50 p-4 flex flex-col gap-2">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={derivarActivo}
              onChange={toggleDerivar}
              className="h-5 w-5 accent-amber-500 mt-0.5 shrink-0"
            />
            <span>
              <span className="font-semibold text-amber-900 dark:text-amber-300">🔧 {t('Derivar un dispositivo vendido a Servicio Técnico')}</span>
              <span className="block text-xs text-amber-800/90 dark:text-amber-300/70 mt-0.5">
                {t('El equipo pasa directo a reparación al hacer la boleta. Recomendado para celulares que se venden con batería baja (ej.: subir batería de un equipo que el cliente ya compró y está esperando).')}
              </span>
            </span>
          </label>

          {derivarActivo && (
            <div className="flex flex-col gap-2 mt-1">
              {derivaciones.length > 1 && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {t('Tildá los equipos que van a Servicio Técnico. Podés derivar varios de una misma boleta.')}
                </p>
              )}
              {derivaciones.map((der) => (
                <DerivacionCard
                  key={der.key}
                  der={der}
                  t={t}
                  mostrarCheckbox
                  onIncluirChange={(v) => actualizarDerivacion(der.key, { incluir: v })}
                  onChange={(cambios) => actualizarDerivacion(der.key, cambios)}
                  cargandoFoto={cargandoFotoDerivacion === der.key}
                  onElegirFoto={(e) => elegirFotoDerivacion(der.key, e)}
                  onQuitarFoto={(idx) => quitarFotoDerivacion(der.key, idx)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {!puedeVender && (
        <p className="text-xs text-bad text-center">{t('No tenés permiso para crear órdenes.')}</p>
      )}
      {hayItemSinPrecio && (
        <p className="text-xs text-bad text-center">
          {t('Hay un ítem sin precio cargado — volvé a "Ítems" y cargá el valor de la unidad.')}
        </p>
      )}
      <button
        disabled={!puedeConfirmar || guardando}
        onClick={handleConfirmar}
        className="mt-auto w-full rounded-2xl bg-accent dark:bg-dark-accent hover:bg-accent-hover dark:hover:bg-dark-accent-hover transition-colors py-4 text-center text-base font-medium text-white disabled:opacity-40"
      >
        {guardando ? t('Creando orden...') : t('Confirmar orden')}
      </button>
    </main>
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
