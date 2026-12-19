// Arma un link de WhatsApp con el mensaje ya escrito. El empleado solo
// tiene que apretar "Enviar" — no hay ninguna cuenta ni API que configurar.
export function armarLinkWhatsApp(telefono: string | null | undefined, mensaje: string, codigoPais = '54') {
  const digitos = (telefono ?? '').replace(/\D/g, '');
  // Heurística simple: si el número no arranca ya con el código de país del
  // negocio (configurable en Configuración > Negocio), se lo anteponemos.
  const numeroCompleto = digitos && !digitos.startsWith(codigoPais) ? `${codigoPais}${digitos}` : digitos;

  const params = new URLSearchParams({ text: mensaje });
  return numeroCompleto
    ? `https://wa.me/${numeroCompleto}?${params.toString()}`
    : `https://api.whatsapp.com/send?${params.toString()}`;
}

export function mensajeSeguimientoServicio(nombreCliente: string, modelo: string, urlSeguimiento: string, codigoSeguimiento?: string | null) {
  const codigo = codigoSeguimiento ? ` Tu código de seguimiento es ${codigoSeguimiento}.` : '';
  return `Hola ${nombreCliente}! Gracias por elegirnos 🙌 Ya registramos tu ${modelo} para el servicio técnico.${codigo} Podés seguir el estado de tu reparación en este link: ${urlSeguimiento}`;
}

export function mensajeListoServicio(nombreCliente: string, modelo: string, urlSeguimiento: string) {
  return `Hola ${nombreCliente}! Te contamos que tu ${modelo} ya está listo ✅ Podés pasar a retirarlo cuando quieras. Más detalles acá: ${urlSeguimiento}`;
}

export function mensajePresupuesto(nombreCliente: string, modelo: string, monto: string, urlSeguimiento: string) {
  return `Hola ${nombreCliente}! Ya diagnosticamos tu ${modelo}. El presupuesto es de ${monto}. Avisanos si lo aprobás para arrancar con la reparación. Más detalles acá: ${urlSeguimiento}`;
}

export function mensajeEsperandoRepuesto(nombreCliente: string, modelo: string, urlSeguimiento: string) {
  return `Hola ${nombreCliente}! Te contamos que tu ${modelo} está esperando un repuesto para poder terminar la reparación. Te avisamos apenas llegue. Más detalles acá: ${urlSeguimiento}`;
}

// t opcional — quien llama desde un componente cliente pasa su useT() para
// que el mensaje salga en el idioma que esa persona tiene elegido (mismo
// criterio que la boleta que este comprobante acompaña).
export function mensajeComprobantePlanAhorro(
  nombreCliente: string,
  monto: string,
  modelo: string,
  urlComprobante: string,
  t: (texto: string) => string = (s) => s
) {
  return `${t('Hola')} ${nombreCliente}! ${t('Te confirmamos tu pago de')} ${monto} ${t('para el plan de ahorro de')} ${modelo}. ${t('Acá tenés tu comprobante:')} ${urlComprobante}`;
}

// Recordatorio de cobranza — usado desde la planilla de Cuentas por cobrar
// para avisarle a un cliente que tiene una cuota pendiente, sin tener que
// entrar a su ficha para armar el mensaje a mano.
export function mensajeRecordatorioCobranza(
  nombreCliente: string,
  monto: string,
  fecha: string | null,
  t: (texto: string) => string = (s) => s
) {
  const cuando = fecha ? ` ${t('con vencimiento el')} ${fecha}` : '';
  return `${t('Hola')} ${nombreCliente}! ${t('Te recordamos que tenés un pago pendiente de')} ${monto}${cuando}. ${t('¡Gracias!')}`;
}

export function mensajeConsultaProveedor(nombreRepuesto: string) {
  return `Hola! Te consulto por precio y disponibilidad de: ${nombreRepuesto}`;
}

// Lista de espera de clientes: avisarle que ya está disponible lo que esperaba.
export function mensajeListaEspera(nombreCliente: string, queEspera: string, t: (texto: string) => string = (s) => s) {
  return `${t('Hola')} ${nombreCliente}! ${t('Te contamos que ya tenemos disponible lo que estabas esperando:')} ${queEspera}. ${t('¡Pasá cuando quieras!')}`;
}

// Mensaje que arma un cliente anónimo desde el catálogo público de Stock
// (/stock-publico/[token]) al tocar "Consultar por WhatsApp" en un equipo.
export function mensajeConsultaStockPublico(nombreNegocio: string, modelo: string, detalle: string) {
  return `Hola ${nombreNegocio}! Te escribo por el ${modelo}${detalle ? ` (${detalle})` : ''} que vi en su catálogo. ¿Sigue disponible?`;
}

// El link que acompaña es el portal público de cuenta corriente
// (/cuenta/[token], ver middleware.ts) — no un comprobante de un solo
// movimiento, porque ese movimiento no tiene su propio token público.
// Mostrar el estado de cuenta completo es igual de útil para el cliente
// y evita crear una segunda ruta pública solo para esto.
export function mensajeComprobanteCuentaCorriente(
  nombreCliente: string,
  monto: string,
  esPago: boolean,
  urlPortal: string | null,
  t: (texto: string) => string = (s) => s
) {
  const base = esPago
    ? `${t('Hola')} ${nombreCliente}! ${t('Te confirmamos que registramos tu pago de')} ${monto}.`
    : `${t('Hola')} ${nombreCliente}! ${t('Te registramos un movimiento en tu cuenta por')} ${monto}.`;
  return urlPortal ? `${base} ${t('Podés ver el detalle de tu cuenta acá:')} ${urlPortal}` : base;
}
