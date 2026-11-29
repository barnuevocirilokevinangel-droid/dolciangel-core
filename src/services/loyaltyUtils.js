/**
 * Configuración oficial y helpers del Programa de Clientes & Fidelidad Dolciangel.
 * Preserva retrocompatibilidad total con documentos migrados (tier/nivel/nivelActual, stamps/sellos/puntos).
 */

export const LOYALTY_LEVELS = {
  CLASICA: {
    nivel: 'CLASICA',
    label: 'Clásica',
    metaSellos: 7,
    siguienteNivel: 'BLACK',
    badgeStyle: 'bg-pink-100 text-brand-800 border border-pink-200',
    headerBadgeStyle: 'bg-pink-100 text-brand-900 border border-pink-200',
    premioTexto: '1 Porción de Postre Gratis (Nivel Clásica • 7 Sellos)',
  },
  BLACK: {
    nivel: 'BLACK',
    label: 'Black',
    metaSellos: 10,
    siguienteNivel: 'GOLD',
    badgeStyle: 'bg-slate-900 text-amber-300 border border-amber-500/50',
    headerBadgeStyle: 'bg-slate-900 text-amber-300 border border-amber-400/60',
    premioTexto: '1 Porción de Postre Gratis (Nivel Black • 10 Sellos)',
  },
  GOLD: {
    nivel: 'GOLD',
    label: 'Gold',
    metaSellos: 14,
    siguienteNivel: 'GOLD',
    badgeStyle: 'bg-gradient-to-r from-amber-300 to-yellow-400 text-amber-950 border border-amber-500',
    headerBadgeStyle: 'bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-300 text-amber-950 border border-amber-500',
    premioTexto: '1 Porción de Postre Gratis (Nivel Gold • 14 Sellos)',
  },
};

export const LOYALTY_LEVEL_OPTIONS = [
  { value: 'CLASICA', label: 'Clásica (Meta: 7 sellos)' },
  { value: 'BLACK', label: 'Black (Meta: 10 sellos)' },
  { value: 'GOLD', label: 'Gold (Meta: 14 sellos)' },
];

function extractRawLevel(clienteOrLevel) {
  if (!clienteOrLevel) return '';
  if (typeof clienteOrLevel === 'string') return clienteOrLevel;
  if (typeof clienteOrLevel === 'object') {
    const candidates = [
      clienteOrLevel.nivel,
      clienteOrLevel.tier,
      clienteOrLevel.nivelActual,
      clienteOrLevel.level,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate;
      }
    }
  }
  return '';
}

/**
 * Normaliza el nivel de fidelidad a 'CLASICA' | 'BLACK' | 'GOLD'.
 * Si el campo viene vacío o desconocido, asume 'CLASICA'.
 */
export function normalizeLoyaltyLevel(clienteOrLevel) {
  const raw = extractRawLevel(clienteOrLevel)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  if (raw === 'GOLD' || raw === 'ORO' || raw.includes('GOLD')) {
    return 'GOLD';
  }
  if (raw === 'BLACK' || raw === 'NEGRO' || raw.includes('BLACK')) {
    return 'BLACK';
  }
  return 'CLASICA';
}

/**
 * Devuelve la configuración dinámica del nivel para un cliente o string de nivel:
 * { nivel, label, metaSellos, siguienteNivel, badgeStyle, headerBadgeStyle, premioTexto }
 */
export function getLoyaltyConfig(cliente) {
  const nivel = normalizeLoyaltyLevel(cliente);
  return LOYALTY_LEVELS[nivel] || LOYALTY_LEVELS.CLASICA;
}

/**
 * Lee de forma segura los sellos acumulados desde campos actuales o migrados
 * (`sellos`, `stamps`, `puntos`) sin perder datos existentes.
 */
export function getClientStamps(cliente) {
  if (!cliente || typeof cliente !== 'object') return 0;
  const raw = cliente.sellos ?? cliente.stamps ?? cliente.puntos ?? 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

/**
 * Calcula el resultado exacto de canjear el premio actual de un cliente.
 * Descuenta la meta del nivel activo manteniendo excedentes y asciende al siguiente nivel.
 */
export function computeRedemptionOutcome(cliente) {
  const config = getLoyaltyConfig(cliente);
  const previousSellos = getClientStamps(cliente);
  const canRedeem = previousSellos >= config.metaSellos;
  const remainingSellos = canRedeem
    ? Math.max(0, previousSellos - config.metaSellos)
    : previousSellos;
  const nextNivel = canRedeem ? config.siguienteNivel : config.nivel;
  const nextConfig = getLoyaltyConfig(nextNivel);

  return {
    canRedeem,
    previousNivel: config.nivel,
    previousLabel: config.label,
    previousSellos,
    metaSellos: config.metaSellos,
    remainingSellos,
    nextNivel: nextConfig.nivel,
    nextLabel: nextConfig.label,
    nextMetaSellos: nextConfig.metaSellos,
    premioTexto: config.premioTexto,
  };
}

/**
 * Busca un cliente por ID o número de teléfono normalizado a 9 dígitos.
 */
export function findLoyaltyClientByPhone(clientes, rawPhone) {
  if (!Array.isArray(clientes) || !rawPhone) return null;
  const digits = String(rawPhone).replace(/\D/g, '').slice(-9);
  if (!digits) return null;
  return (
    clientes.find((c) => {
      if (!c) return false;
      const cId = String(c.id || '').replace(/\D/g, '').slice(-9);
      const cTel = String(c.telefono || c.celular || '').replace(/\D/g, '').slice(-9);
      return c.id === digits || cId === digits || cTel === digits;
    }) || null
  );
}
