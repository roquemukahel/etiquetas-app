'use client';

import { useState } from 'react';
import { crearClienteNavegador } from '../../lib/supabase/client';
import { agregarAListaEspera } from '../../lib/listaEspera';
import { Boton } from '../../Boton';
import Modal from '../../Modal';
import { useT } from '../../lib/idioma';

export default function ModalEspera({ onClose, onGuardado }: { onClose: () => void; onGuardado: () => void }) {
  const supabase = crearClienteNavegador();
  const t = useT();
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [queEspera, setQueEspera] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const confirmar = async () => {
    if (!nombre.trim()) {
      setError(t('Poné el nombre del cliente.'));
      return;
    }
    if (!queEspera.trim()) {
      setError(t('Contá qué está esperando.'));
      return;
    }
    setGuardando(true);
    setError(null);
    const resultado = await agregarAListaEspera(supabase, { nombre, telefono, queEspera, nota });
    setGuardando(false);
    if ('error' in resultado) {
      setError(resultado.error);
      return;
    }
    onGuardado();
  };

  const campo = 'w-full bg-white dark:bg-dark-surface border border-border dark:border-dark-border rounded-lg px-3 py-2 text-sm';
  const etiqueta = 'text-xs text-muted dark:text-dark-text-secondary block mb-1';

  return (
    <Modal titulo={t('Agregar a la lista de espera')} onClose={onClose} maxWidth="max-w-md">
      <div className="flex flex-col gap-3">
        {error && <p className="text-sm text-bad bg-bad/10 rounded-lg px-3 py-2">{error}</p>}
        <div>
          <label className={etiqueta}>{t('Nombre del cliente')}</label>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus className={campo} />
        </div>
        <div>
          <label className={etiqueta}>{t('Teléfono (opcional)')}</label>
          <input value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel" className={campo} />
        </div>
        <div>
          <label className={etiqueta}>{t('Qué está esperando')}</label>
          <input
            value={queEspera}
            onChange={(e) => setQueEspera(e.target.value)}
            placeholder={t('Ej. iPhone 13 128GB azul, que baje el dólar...')}
            className={campo}
          />
        </div>
        <div>
          <label className={etiqueta}>{t('Nota (opcional)')}</label>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} className={campo} />
        </div>
        <div className="flex gap-2 mt-1">
          <Boton variante="secundario" tamano="md" onClick={onClose} className="flex-1">
            {t('Cancelar')}
          </Boton>
          <Boton variante="primario" tamano="md" cargando={guardando} onClick={confirmar} className="flex-1">
            {t('Agregar')}
          </Boton>
        </div>
      </div>
    </Modal>
  );
}
