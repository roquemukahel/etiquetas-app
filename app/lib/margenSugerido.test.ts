import { describe, expect, it } from 'vitest';
import { precioSugerido } from './margenSugerido';

describe('precioSugerido', () => {
  it('aplica el margen sobre el costo', () => {
    expect(precioSugerido(400, 20)).toBe(480);
    expect(precioSugerido(100, 50)).toBe(150);
  });

  it('con margen 0 devuelve el mismo costo', () => {
    expect(precioSugerido(400, 0)).toBe(400);
  });

  it('es null si falta el costo o el margen', () => {
    expect(precioSugerido(null, 20)).toBeNull();
    expect(precioSugerido(400, null)).toBeNull();
    expect(precioSugerido(undefined, undefined)).toBeNull();
  });

  it('es null con costo 0 o negativo', () => {
    expect(precioSugerido(0, 20)).toBeNull();
    expect(precioSugerido(-100, 20)).toBeNull();
  });

  it('es null con valores no numéricos', () => {
    expect(precioSugerido(NaN, 20)).toBeNull();
    expect(precioSugerido(400, NaN)).toBeNull();
  });
});
