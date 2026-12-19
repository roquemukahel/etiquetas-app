import { describe, expect, it } from 'vitest';
import { completarUltimaLinea, etiquetaDeMedios, lineasCierranConElTotal, lineasIniciales, mediosDeEtiqueta, restanteDeLineas } from './formaPago';

describe('mediosDeEtiqueta / etiquetaDeMedios', () => {
  it('lee un medio simple', () => {
    expect(mediosDeEtiqueta('Efectivo')).toEqual(['efectivo']);
    expect(mediosDeEtiqueta('Débito')).toEqual(['debito']);
  });

  it('lee un pago mixto', () => {
    expect(mediosDeEtiqueta('Efectivo + Transferencia')).toEqual(['efectivo', 'transferencia']);
  });

  it("interpreta el valor viejo 'Tarjeta' como débito", () => {
    expect(mediosDeEtiqueta('Tarjeta')).toEqual(['debito']);
  });

  it('ignora textos desconocidos y vacíos', () => {
    expect(mediosDeEtiqueta('Mixto')).toEqual([]);
    expect(mediosDeEtiqueta(null)).toEqual([]);
    expect(mediosDeEtiqueta('')).toEqual([]);
  });

  it('reconoce cuenta corriente', () => {
    expect(mediosDeEtiqueta('Cuenta corriente')).toEqual(['cuenta_corriente']);
  });

  it('reconoce los medios de Venezuela aunque el negocio ya no esté marcado como VE', () => {
    expect(mediosDeEtiqueta('Pago Móvil + Zelle')).toEqual(['pago_movil', 'zelle']);
    expect(etiquetaDeMedios(['zelle', 'efectivo', 'pago_movil'])).toBe('Efectivo + Pago Móvil + Zelle');
  });

  it('la etiqueta no depende del orden en que se eligieron los medios', () => {
    expect(etiquetaDeMedios(['transferencia', 'efectivo'])).toBe('Efectivo + Transferencia');
    expect(etiquetaDeMedios(['credito', 'debito', 'efectivo'])).toBe('Efectivo + Débito + Crédito');
  });

  it('ida y vuelta', () => {
    const etiqueta = etiquetaDeMedios(['efectivo', 'credito']);
    expect(mediosDeEtiqueta(etiqueta)).toEqual(['efectivo', 'credito']);
  });
});

describe('líneas de cobro', () => {
  it('el primer medio se queda con el total', () => {
    expect(lineasIniciales(['efectivo', 'transferencia'], 1000)).toEqual([
      { medio: 'efectivo', monto: '1000' },
      { medio: 'transferencia', monto: '' },
    ]);
  });

  it('sin medios arranca en efectivo', () => {
    expect(lineasIniciales([], 50)).toEqual([{ medio: 'efectivo', monto: '50' }]);
  });

  it('cierra con el total aunque haya centavos de diferencia por redondeo', () => {
    expect(lineasCierranConElTotal([{ medio: 'efectivo', monto: '600.005' }, { medio: 'transferencia', monto: '399.995' }], 1000)).toBe(true);
  });

  it('detecta lo que falta y lo que sobra', () => {
    expect(restanteDeLineas([{ medio: 'efectivo', monto: '600' }], 1000)).toBe(400);
    expect(restanteDeLineas([{ medio: 'efectivo', monto: '1200' }], 1000)).toBe(-200);
    expect(lineasCierranConElTotal([{ medio: 'efectivo', monto: '600' }], 1000)).toBe(false);
  });
});

describe('completarUltimaLinea ("Completar con lo que falta")', () => {
  it('le suma al último medio lo que falta para llegar al total', () => {
    expect(
      completarUltimaLinea(
        [
          { medio: 'efectivo', monto: '600' },
          { medio: 'transferencia', monto: '100' },
        ],
        1000
      )
    ).toEqual([
      { medio: 'efectivo', monto: '600' },
      { medio: 'transferencia', monto: '400' },
    ]);
  });

  it('resta del último medio si ya se pasó del total', () => {
    expect(
      completarUltimaLinea(
        [
          { medio: 'efectivo', monto: '900' },
          { medio: 'transferencia', monto: '300' },
        ],
        1000
      )
    ).toEqual([
      { medio: 'efectivo', monto: '900' },
      { medio: 'transferencia', monto: '100' },
    ]);
  });

  it('nunca deja un monto negativo', () => {
    expect(
      completarUltimaLinea(
        [
          { medio: 'efectivo', monto: '1500' },
          { medio: 'transferencia', monto: '300' },
        ],
        1000
      )
    ).toEqual([
      { medio: 'efectivo', monto: '1500' },
      { medio: 'transferencia', monto: '0' },
    ]);
  });

  it('con una sola línea, la completa con el total entero', () => {
    expect(completarUltimaLinea([{ medio: 'efectivo', monto: '' }], 1000)).toEqual([{ medio: 'efectivo', monto: '1000' }]);
  });

  it('sin líneas no hace nada', () => {
    expect(completarUltimaLinea([], 1000)).toEqual([]);
  });
});
