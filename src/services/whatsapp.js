// src/services/whatsapp.js

export const WHATSAPP_NUMBER =
  (import.meta.env.VITE_WHATSAPP_NUMBER || '51979432882').replace(/\D/g, '') || '51979432882';

export const WHATSAPP_DISPLAY = '+51 979 432 882';
export const WHATSAPP_LOCAL_EXAMPLE = '979432882';

const LEGACY_NUMBERS = new Set(['51963810237', '963810237', '51904610510', '904610510']);

/**
 * Resuelve el número oficial de WhatsApp de Dolciangel.
 * Si en Firestore aún figura un número anterior o está vacío,
 * retorna automáticamente WHATSAPP_NUMBER ('51979432882').
 */
export function resolveWhatsAppNumber(configuredPhone) {
  const digits = String(configuredPhone || '').replace(/\D/g, '');
  if (!digits || LEGACY_NUMBERS.has(digits)) {
    return WHATSAPP_NUMBER;
  }
  return digits;
}

/**
 * Construye el enlace oficial https://wa.me/51979432882 manteniendo ?text=... si aplica.
 */
export function buildWhatsAppUrl(text = '', configuredPhone) {
  const phone = resolveWhatsAppNumber(configuredPhone);
  if (!text) return `https://wa.me/${phone}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
