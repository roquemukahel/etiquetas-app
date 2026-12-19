import { describe, expect, it } from 'vitest';
import { validar } from './listaEspera';

describe('validar (lista de espera)', () => {
  it('pide nombre y qué está esperando', () => {
    expect(validar({ nombre: '', queEspera: 'iPhone 13' })).toBe('Poné el nombre del cliente.');
    expect(validar({ nombre: 'Juan', queEspera: '' })).toBe('Contá qué está esperando.');
    expect(validar({ nombre: '   ', queEspera: 'iPhone 13' })).toBe('Poné el nombre del cliente.');
  });

  it('pasa con los dos campos completos', () => {
    expect(validar({ nombre: 'Juan', queEspera: 'iPhone 13' })).toBeNull();
  });
});
