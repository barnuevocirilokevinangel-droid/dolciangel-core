// src/services/whatsapp.js

export const WHATSAPP_NUMBER =
  (import.meta.env.VITE_WHATSAPP_NUMBER || '51904610510').replace(/\D/g, '') || '51904610510';

export const WHATSAPP_DISPLAY = '+51 904 610 510';
export const WHATSAPP_LOCAL_EXAMPLE = '904610510';

const LEGACY_NUMBERS = new Set(['51963810237', '963810237']);

/**
 * Resuelve el número oficial de WhatsApp de Dolciangel.
 * Si en Firestore aún figura el número anterior ('51963810237') o está vacío,
 * retorna automáticamente WHATSAPP_NUMBER ('51904610510').
 */
export function resolveWhatsAppNumber(configuredPhone) {
  const digits = String(configuredPhone || '').replace(/\D/g, '');
  if (!digits || LEGACY_NUMBERS.has(digits)) {
    return WHATSAPP_NUMBER;
  }
  return digits;
}

/**
 * Construye el enlace oficial https://wa.me/51904610510 manteniendo ?text=... si aplica.
 */
export function buildWhatsAppUrl(text = '', configuredPhone) {
  const phone = resolveWhatsAppNumber(configuredPhone);
  if (!text) return `https://wa.me/${phone}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
