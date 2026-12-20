'use client';

import { useT } from './lib/idioma';
import { resumenPermisos } from './lib/resumenPermisos';
import ToggleSwitch from './ToggleSwitch';

// Fila clickable entera (no solo la barrita), como eran los <label> con
// checkbox de antes — tocar el texto también tilda/destilda.
function FilaPermiso({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 cursor-pointer" onClick={() => onChange(!checked)}>
      <span className="text-sm">{label}</span>
      <ToggleSwitch checked={checked} onChange={onChange} />
    </div>
  );
}

// Mismo bloque de permisos para vendedores y técnicos (comparten las
// mismas columnas — ver app/lib/actor.ts) para no duplicar este
// formulario en las dos pantallas de Configuración.
export type PermisosForm = {
  esAdministrador: boolean;
  accesoCompleto: boolean;
  puedeVender: boolean;
  puedeEliminar: boolean;
  puedeAgregarStock: boolean;
  puedeVerEstadisticas: boolean;
  puedeRecibirServicioTecnico: boolean;
  puedeGestionarServicioTecnico: boolean;
  puedeGestionarFinanciacion: boolean;
  // Solo se muestra si el negocio corrió dispositivos_registro_permisos_supabase.sql.
  puedeEliminarDispositivos: boolean;
  // Permisos sensibles (permisos_sensibles_supabase.sql): apagados por defecto, valen aunque tenga acceso completo.
  puedeCargarEgresos: boolean;
  puedeRegistrarPagosProveedores: boolean;
  puedeVerCostos: boolean;
};

export default function PermisosEditor({
  valor,
  onChange,
  tienePin,
  mostrarSensibles = false,
  mostrarEliminarDispositivos = false,
}: {
  valor: PermisosForm;
  onChange: (v: PermisosForm) => void;
  tienePin: boolean;
  // Solo si el negocio ya corrió permisos_sensibles_supabase.sql.
  mostrarSensibles?: boolean;
  // Solo si el negocio ya corrió dispositivos_registro_permisos_supabase.sql.
  mostrarEliminarDispositivos?: boolean;
}) {
  const t = useT();
  const set = (k: keyof PermisosForm, v: boolean) => onChange({ ...valor, [k]: v });

  // Una cuenta con acceso alto (administrador o acceso completo) sin PIN es
  // el agujero de seguridad más grande: desde "Cambiar" cualquiera se puede
  // elegir como ella y quedar con todos los permisos. Por eso el aviso de
  // "ponele un PIN" tiene que verse SIEMPRE que no haya PIN, no solo en las
  // cuentas limitadas (antes solo aparecía ahí), y más fuerte en las de
  // acceso alto.
  const accesoAlto = valor.esAdministrador || valor.accesoCompleto;
  const { puede, noPuede } = resumenPermisos(valor, mostrarSensibles, mostrarEliminarDispositivos, t);

  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <p className="text-xs font-medium text-muted dark:text-dark-text-secondary">{t('Permisos')}</p>

      <FilaPermiso
        label={t('Administrador (acceso total: Estadísticas, Proveedores, Auditoría y gestión de otros usuarios)')}
        checked={valor.esAdministrador}
        onChange={(v) => set('esAdministrador', v)}
      />

      {!valor.esAdministrador && (
        <div className="flex flex-col gap-1.5 pl-6">
          <FilaPermiso
            label={t('Acceso completo (todas las tareas del día a día, pero no Auditoría ni gestión de usuarios)')}
            checked={valor.accesoCompleto}
            onChange={(v) => set('accesoCompleto', v)}
          />
          {!valor.accesoCompleto && (
            <div className="flex flex-col gap-1.5 pl-6">
              <FilaPermiso label={t('Puede vender (crear órdenes)')} checked={valor.puedeVender} onChange={(v) => set('puedeVender', v)} />
              <FilaPermiso
                label={t('Puede eliminar (órdenes, clientes, stock, canjes, compras)')}
                checked={valor.puedeEliminar}
                onChange={(v) => set('puedeEliminar', v)}
              />
              {mostrarEliminarDispositivos && (
                <FilaPermiso
                  label={t('Puede eliminar dispositivos del stock a mano (sin venderlos)')}
                  checked={valor.puedeEliminarDispositivos}
                  onChange={(v) => set('puedeEliminarDispositivos', v)}
                />
              )}
              <FilaPermiso
                label={t('Puede agregar dispositivos al stock')}
                checked={valor.puedeAgregarStock}
                onChange={(v) => set('puedeAgregarStock', v)}
              />
              <FilaPermiso label={t('Puede ver Estadísticas')} checked={valor.puedeVerEstadisticas} onChange={(v) => set('puedeVerEstadisticas', v)} />
              <FilaPermiso
                label={t('Puede recibir equipos de Servicio Técnico')}
                checked={valor.puedeRecibirServicioTecnico}
                onChange={(v) => set('puedeRecibirServicioTecnico', v)}
              />
              <FilaPermiso
                label={t('Puede gestionar Servicio Técnico (cambiar estado, cobrar, entregar)')}
                checked={valor.puedeGestionarServicioTecnico}
                onChange={(v) => set('puedeGestionarServicioTecnico', v)}
              />
              <FilaPermiso
                label={t('Puede crear financiaciones en cuotas y registrar sus pagos')}
                checked={valor.puedeGestionarFinanciacion}
                onChange={(v) => set('puedeGestionarFinanciacion', v)}
              />
            </div>
          )}
        </div>
      )}

      {!valor.esAdministrador && mostrarSensibles && (
        <div className="flex flex-col gap-1.5 pl-6 pt-1">
          <p className="text-xs font-medium text-muted dark:text-dark-text-secondary">{t('Acceso a información sensible (apagado por defecto)')}</p>
          <FilaPermiso
            label={t('Puede cargar egresos (gastos operativos): ve solo los que cargó, sin categorías de dueños ni Retiro/Ajuste')}
            checked={valor.puedeCargarEgresos}
            onChange={(v) => set('puedeCargarEgresos', v)}
          />
          <FilaPermiso
            label={t('Puede registrar pagos a proveedores (sin ver saldos, compras ni precios de compra)')}
            checked={valor.puedeRegistrarPagosProveedores}
            onChange={(v) => set('puedeRegistrarPagosProveedores', v)}
          />
          <FilaPermiso
            label={t('Puede ver costos y márgenes (costo y ganancia en Productos, Stock, repuestos, órdenes y demás pantallas)')}
            checked={valor.puedeVerCostos}
            onChange={(v) => set('puedeVerCostos', v)}
          />
        </div>
      )}

      <div className="rounded-xl bg-canvas dark:bg-dark-bg border border-border dark:border-dark-border px-3 py-2.5 text-xs flex flex-col gap-1 mt-1">
        {puede.length > 0 && (
          <p>
            <span className="font-medium text-good">{t('Puede')}:</span> {puede.join(', ')}.
          </p>
        )}
        {noPuede.length > 0 && (
          <p>
            <span className="font-medium text-bad">{t('No puede')}:</span> {noPuede.join(', ')}.
          </p>
        )}
      </div>

      {!tienePin && (
        <p className={`text-[11px] mt-1 ${accesoAlto ? 'text-bad font-medium' : 'text-warn'}`}>
          {accesoAlto ? (
            <>
              ⚠️ {t('Esta cuenta no tiene PIN. Como tiene acceso alto, cualquiera puede elegirse como esta persona desde "Cambiar" (arriba a la derecha) y quedar con todos los permisos. Ponele un PIN de 4 a 6 dígitos para que nadie se pueda hacer pasar por ella.')}
            </>
          ) : (
            <>
              {t('Sin un PIN cargado, cualquiera puede elegirse como esta persona sin escribir nada — para que el límite tenga efecto, cargale también un PIN.')}
            </>
          )}
        </p>
      )}
    </div>
  );
}
