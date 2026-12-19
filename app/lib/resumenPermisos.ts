import type { PermisosForm } from '../PermisosEditor';

// "Puede / No puede" en texto llano, a partir del estado de los checkboxes
// de PermisosEditor (idea de un competidor, Gestu: mostrar esto al lado del
// rol en vez de que el dueño tenga que leer cada checkbox e inferirlo).
export type ResumenPermisos = { puede: string[]; noPuede: string[] };

export function resumenPermisos(
  v: PermisosForm,
  mostrarSensibles: boolean,
  mostrarEliminarDispositivos: boolean,
  t: (texto: string) => string
): ResumenPermisos {
  if (v.esAdministrador) {
    return { puede: [t('todo, incluida Estadísticas, Proveedores, Auditoría y gestión de otros usuarios')], noPuede: [] };
  }

  const basicos: { activo: boolean; etiqueta: string }[] = [
    { activo: v.accesoCompleto || v.puedeVender, etiqueta: t('vender (crear órdenes)') },
    { activo: v.accesoCompleto || v.puedeEliminar, etiqueta: t('eliminar (órdenes, clientes, stock, canjes, compras)') },
    ...(mostrarEliminarDispositivos
      ? [{ activo: v.accesoCompleto || v.puedeEliminarDispositivos, etiqueta: t('eliminar dispositivos del stock a mano') }]
      : []),
    { activo: v.accesoCompleto || v.puedeAgregarStock, etiqueta: t('agregar dispositivos al stock') },
    { activo: v.accesoCompleto || v.puedeVerEstadisticas, etiqueta: t('ver Estadísticas') },
    { activo: v.accesoCompleto || v.puedeRecibirServicioTecnico, etiqueta: t('recibir equipos de Servicio Técnico') },
    { activo: v.accesoCompleto || v.puedeGestionarServicioTecnico, etiqueta: t('gestionar Servicio Técnico') },
    { activo: v.accesoCompleto || v.puedeGestionarFinanciacion, etiqueta: t('crear financiaciones en cuotas') },
  ];

  const puede = basicos.filter((b) => b.activo).map((b) => b.etiqueta);
  const noPuede = basicos.filter((b) => !b.activo).map((b) => b.etiqueta);
  // Reservado al administrador, ni siquiera "acceso completo" alcanza (ver app/lib/permisos.ts).
  noPuede.push(t('entrar a Auditoría'), t('gestionar otros usuarios'));

  // Permisos sensibles: apagados por defecto, valen aunque tenga acceso
  // completo — por eso se evalúan aparte de los básicos de arriba.
  if (mostrarSensibles) {
    const sensibles: { activo: boolean; etiqueta: string }[] = [
      { activo: v.puedeVerCostos, etiqueta: t('ver costos y márgenes') },
      { activo: v.puedeCargarEgresos, etiqueta: t('cargar egresos') },
      { activo: v.puedeRegistrarPagosProveedores, etiqueta: t('registrar pagos a proveedores') },
    ];
    for (const s of sensibles) (s.activo ? puede : noPuede).push(s.etiqueta);
  }

  return { puede, noPuede };
}
