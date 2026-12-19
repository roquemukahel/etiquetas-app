import { describe, expect, it } from 'vitest';
import { resumenPermisos } from './resumenPermisos';
import type { PermisosForm } from '../PermisosEditor';

const t = (s: string) => s;

const base: PermisosForm = {
  esAdministrador: false,
  accesoCompleto: false,
  puedeVender: false,
  puedeEliminar: false,
  puedeAgregarStock: false,
  puedeVerEstadisticas: false,
  puedeRecibirServicioTecnico: false,
  puedeGestionarServicioTecnico: false,
  puedeGestionarFinanciacion: false,
  puedeEliminarDispositivos: false,
  puedeCargarEgresos: false,
  puedeRegistrarPagosProveedores: false,
  puedeVerCostos: false,
};

describe('resumenPermisos', () => {
  it('administrador: puede todo, nada en "no puede"', () => {
    const r = resumenPermisos({ ...base, esAdministrador: true }, true, true, t);
    expect(r.noPuede).toEqual([]);
    expect(r.puede.length).toBe(1);
  });

  it('sin nada tildado: todo en "no puede", incluida Auditoría y gestión de usuarios', () => {
    const r = resumenPermisos(base, false, false, t);
    expect(r.puede).toEqual([]);
    expect(r.noPuede).toContain('entrar a Auditoría');
    expect(r.noPuede).toContain('gestionar otros usuarios');
    expect(r.noPuede).toContain('vender (crear órdenes)');
  });

  it('acceso completo: puede todo lo básico, pero sigue sin Auditoría/usuarios', () => {
    const r = resumenPermisos({ ...base, accesoCompleto: true }, false, false, t);
    expect(r.puede).toContain('vender (crear órdenes)');
    expect(r.puede).toContain('crear financiaciones en cuotas');
    expect(r.noPuede).toEqual(['entrar a Auditoría', 'gestionar otros usuarios']);
  });

  it('acceso completo NO alcanza para los permisos sensibles', () => {
    const r = resumenPermisos({ ...base, accesoCompleto: true }, true, false, t);
    expect(r.noPuede).toContain('ver costos y márgenes');
    expect(r.noPuede).toContain('cargar egresos');
    expect(r.noPuede).toContain('registrar pagos a proveedores');
  });

  it('un permiso sensible tildado aparece en "puede" aunque no tenga acceso completo', () => {
    const r = resumenPermisos({ ...base, puedeVerCostos: true }, true, false, t);
    expect(r.puede).toEqual(['ver costos y márgenes']);
  });

  it('eliminar dispositivos solo se evalúa si mostrarEliminarDispositivos es true', () => {
    const conFlag = resumenPermisos({ ...base, puedeEliminarDispositivos: true }, false, true, t);
    expect(conFlag.puede).toContain('eliminar dispositivos del stock a mano');
    const sinFlag = resumenPermisos({ ...base, puedeEliminarDispositivos: true }, false, false, t);
    expect(sinFlag.puede).not.toContain('eliminar dispositivos del stock a mano');
    expect(sinFlag.noPuede).not.toContain('eliminar dispositivos del stock a mano');
  });
});
