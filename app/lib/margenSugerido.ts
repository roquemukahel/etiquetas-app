// Sugerencia de precio de venta a partir del costo. El % se configura por
// negocio (Configuración > Financiación, negocios.margen_sugerido_pct) y es
// opcional: si el negocio no lo configuró, no se sugiere nada.
//
// Idea sacada de un competidor (Gestu): al cargar un equipo con su costo, si
// todavía no se escribió un precio, se ofrece un precio sugerido con el
// margen configurado, para no tener que calcularlo a mano cada vez.

// Precio sugerido para un costo dado un margen (%) sobre ese costo.
// precio = costo * (1 + margen/100). Null si falta algún dato o no son
// números válidos.
export function precioSugerido(costo: number | null | undefined, margenPct: number | null | undefined): number | null {
  if (costo == null || margenPct == null) return null;
  if (!Number.isFinite(costo) || !Number.isFinite(margenPct)) return null;
  if (costo <= 0) return null;
  return costo * (1 + margenPct / 100);
}
