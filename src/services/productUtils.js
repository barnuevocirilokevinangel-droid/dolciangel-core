/**
 * UTILIDADES DE PRODUCTOS, PRECIOS, COSTOS Y CATEGORÍAS
 * Dolciangel Core POS
 */

import { CATEGORIAS as BASE_CATEGORIAS } from '../data/initialCatalog';

/**
 * Obtiene el precio estricto de un producto según la sede activa
 * @param {Object} prod - Documento de producto
 * @param {string} sede - 'BA' | 'VE' o nombre de la sede
 * @returns {number} Precio unitario en S/.
 */
export function getProductPrice(prod, sede = 'BA') {
  if (!prod) return 0;

  const isBA = sede === 'BA' || sede === 'buenosAires' || sede === 'Buenos Aires';
  const isVE = sede === 'VE' || sede === 'villaEspana' || sede === 'Villa España';

  if (isBA) {
    if (prod.precios?.buenosAires !== undefined && prod.precios.buenosAires !== null && !isNaN(prod.precios.buenosAires)) {
      return Number(prod.precios.buenosAires);
    }
    if (prod.precio_BA !== undefined && prod.precio_BA !== null && !isNaN(prod.precio_BA)) {
      return Number(prod.precio_BA);
    }
  }

  if (isVE) {
    if (prod.precios?.villaEspana !== undefined && prod.precios.villaEspana !== null && !isNaN(prod.precios.villaEspana)) {
      return Number(prod.precios.villaEspana);
    }
    if (prod.precio_VE !== undefined && prod.precio_VE !== null && !isNaN(prod.precio_VE)) {
      return Number(prod.precio_VE);
    }
  }

  // Fallbacks universales
  if (prod.precio !== undefined && prod.precio !== null && !isNaN(prod.precio)) {
    return Number(prod.precio);
  }
  if (prod.precios?.buenosAires !== undefined) return Number(prod.precios.buenosAires);
  if (prod.precios?.villaEspana !== undefined) return Number(prod.precios.villaEspana);
  return 0;
}

/**
 * Obtiene el stock disponible de un producto según la sede activa
 */
export function getProductStock(prod, sede = 'BA') {
  if (!prod) return 0;

  // Si el producto no controla stock (servicios, venta libre, ítems personalizados)
  if (prod.controla_stock === false || prod.en_inventario === false || prod.es_personalizado || prod.id?.toString().startsWith('custom-')) {
    return 9999;
  }

  const isVE = sede === 'VE' || sede === 'villaEspana' || sede === 'Villa España';

  if (isVE) {
    if (prod.stock?.villaEspana !== undefined && !isNaN(prod.stock.villaEspana)) {
      return Number(prod.stock.villaEspana);
    }
    if (prod.stock_VE !== undefined && !isNaN(prod.stock_VE)) {
      return Number(prod.stock_VE);
    }
  } else {
    if (prod.stock?.buenosAires !== undefined && !isNaN(prod.stock.buenosAires)) {
      return Number(prod.stock.buenosAires);
    }
    if (prod.stock_BA !== undefined && !isNaN(prod.stock_BA)) {
      return Number(prod.stock_BA);
    }
  }

  return 0;
}

/**
 * Obtiene el costo de elaboración estimado de un producto
 */
export function getProductCost(prod) {
  if (!prod) return 0;
  return Number(prod.costoElaboracion || prod.costo || 0);
}

/**
 * Asigna un icono emoji dinámico según el nombre de la categoría
 */
export function getCategoryIcon(catName = '') {
  if (!catName) return '🍰';
  const s = catName.toLowerCase().trim();
  if (s.includes('torta') || s.includes('pastel') || s.includes('tres leches') || s.includes('selva')) return '🎂';
  if (s.includes('cheesecake') || s.includes('postre') || s.includes('porción')) return '🍰';
  if (s.includes('pie') || s.includes('tartaleta') || s.includes('tarta')) return '🥧';
  if (s.includes('keke') || s.includes('queque') || s.includes('muffin') || s.includes('cupcake')) return '🥮';
  if (s.includes('bocado') || s.includes('alfajor') || s.includes('empanada') || s.includes('snack') || s.includes('salado')) return '🥟';
  if (s.includes('jugo') || s.includes('batido') || s.includes('frappe') || s.includes('bebida') || s.includes('gaseosa') || s.includes('refresco')) return '🥤';
  if (s.includes('cafe') || s.includes('café') || s.includes('infusion') || s.includes('infusión') || s.includes('té') || s.includes('te')) return '☕';
  if (s.includes('catering') || s.includes('evento') || s.includes('pedido') || s.includes('ciento')) return '📦';
  if (s.includes('combo') || s.includes('pack') || s.includes('promo')) return '🎁';
  return '🍰';
}

/**
 * Da formato amigable al nombre de la categoría
 */
export function formatCategoryLabel(catId = '') {
  if (!catId) return 'Varios';
  const clean = catId.trim();
  const base = BASE_CATEGORIAS.find(c => c.id === clean.toLowerCase());
  if (base) return base.label;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Extrae dinámicamente todas las categorías existentes a partir de los productos en Firestore
 * Evita depender de una lista fija en código, manteniendo resiliencia antifrágil.
 */
export function extractCategories(productos = []) {
  const safeList = Array.isArray(productos) ? productos : [];
  const safeBase = Array.isArray(BASE_CATEGORIAS) ? BASE_CATEGORIAS : [];
  const categoryMap = new Map();

  // Categorías base iniciales con validación de nulidad
  safeBase.forEach(c => {
    if (c && c.id) {
      categoryMap.set(c.id.toLowerCase(), {
        id: c.id.toLowerCase(),
        label: c.label || c.id,
        icon: c.icon || '🍰',
        order: c.order || 99
      });
    }
  });

  // Agregar categorías dinámicas encontradas en productos de forma segura
  safeList.forEach(p => {
    if (p && p.categoria && typeof p.categoria === 'string' && p.categoria.trim()) {
      const catKey = p.categoria.trim().toLowerCase();
      if (!categoryMap.has(catKey)) {
        categoryMap.set(catKey, {
          id: catKey,
          label: formatCategoryLabel(p.categoria),
          icon: getCategoryIcon(p.categoria),
          order: 50
        });
      }
    }
  });

  return Array.from(categoryMap.values()).sort((a, b) => (a.order || 50) - (b.order || 50));
}

/**
 * Calcula la rentabilidad real descontando el IGV (18%) del precio de venta:
 * - Ingreso Neto = Precio / 1.18
 * - IGV = Precio - Ingreso Neto
 * - Ganancia Neta = Ingreso Neto - Costo
 * - Margen Neto (%) = (Ganancia Neta / Ingreso Neto) * 100
 */
export function calculateNetMargin(precioConIgv = 0, costoElaboracion = 0) {
  const precio = Number(precioConIgv) || 0;
  const costo = Number(costoElaboracion) || 0;
  const ingresoNeto = precio > 0 ? precio / 1.18 : 0;
  const igv = precio > 0 ? precio - ingresoNeto : 0;
  const gananciaNeta = ingresoNeto - costo;
  const margenPct = ingresoNeto > 0 ? (gananciaNeta / ingresoNeto) * 100 : 0;

  let status = 'red';
  if (margenPct >= 50) status = 'green';
  else if (margenPct >= 30) status = 'amber';

  return {
    precio,
    ingresoNeto,
    igv,
    costo,
    gananciaNeta,
    margenPct,
    status
  };
}

/**
 * Sugiere un precio de venta final (con IGV 18% incluido) a partir del costo
 * y un porcentaje de margen neto objetivo sobre la venta neta.
 */
export function suggestPriceWithIgv(costo = 0, targetNetMarginPct = 55) {
  const c = Number(costo) || 0;
  if (c <= 0) return 0;
  const m = Math.min(Math.max(Number(targetNetMarginPct) || 0, 0), 95) / 100;
  const ingresoNetoObjetivo = m < 1 ? c / (1 - m) : c;
  return Number((ingresoNetoObjetivo * 1.18).toFixed(2));
}

/**
 * Ordena productos para la Carta Web usando `ordenCarta` ascendente
 * (`(a.ordenCarta ?? 9999) - (b.ordenCarta ?? 9999)`), y orden alfabético por `nombre`
 * como desempate cuando no tienen `ordenCarta` asignado.
 */
export function sortProductsForCarta(productos = []) {
  const list = Array.isArray(productos) ? productos : [];
  return [...list].sort((a, b) => {
    const ordA = typeof a?.ordenCarta === 'number' && Number.isFinite(a.ordenCarta) ? a.ordenCarta : 9999;
    const ordB = typeof b?.ordenCarta === 'number' && Number.isFinite(b.ordenCarta) ? b.ordenCarta : 9999;
    if (ordA !== ordB) return ordA - ordB;
    return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es', { sensitivity: 'base' });
  });
}

/**
 * Devuelve el badge de urgencia real de stock para la web pública (Landing y Carta):
 * - 1..5: "¡Última porción!" / "¡Últimas N porciones!" (terracota/dorado)
 * - >5: "Recién hecho hoy" (verde sutil, sin número)
 * - <=0: "Agotado hoy"
 */
export function getProductUrgencyBadge(product, sede = 'BA') {
  if (!product) {
    return { type: 'agotado', text: 'Agotado hoy', isAgotado: true };
  }
  if (product.esPedidoGrande) {
    return { type: 'pedido', text: '🎂 A Pedido', isAgotado: false };
  }
  const stock = getProductStock(product, sede);
  if (stock <= 0) {
    return { type: 'agotado', text: 'Agotado hoy', isAgotado: true };
  }
  if (stock === 1) {
    return { type: 'urgencia', text: '¡Última porción!', isAgotado: false };
  }
  if (stock <= 5) {
    return { type: 'urgencia', text: `¡Últimas ${stock} porciones!`, isAgotado: false };
  }
  return { type: 'fresco', text: 'Recién hecho hoy', isAgotado: false };
}

/**
 * Calcula si un producto tiene descuento real (precioAnterior > precio actual).
 */
export function getProductDiscountInfo(product, sede = 'BA') {
  const price = getProductPrice(product, sede);
  const rawPrev = Number(product?.precioAnterior || 0);
  if (Number.isFinite(rawPrev) && rawPrev > price && price > 0) {
    return {
      hasDiscount: true,
      precioAnterior: Number(rawPrev.toFixed(2)),
      savings: Number((rawPrev - price).toFixed(2))
    };
  }
  return { hasDiscount: false, precioAnterior: 0, savings: 0 };
}

/**
 * Determina si un producto está visible en el POS de una sede específica ('BA' | 'VE'),
 * manteniendo retrocompatibilidad total con el campo legado `visiblePOS`.
 */
export function isVisibleInSede(producto, sede = 'BA') {
  if (!producto) return false;
  const fallback = producto.visiblePOS !== false;
  const isVE = sede === 'VE' || sede === 'villaEspana' || sede === 'Villa España';
  if (isVE) {
    return producto.visiblePOS_VE !== undefined ? Boolean(producto.visiblePOS_VE) : fallback;
  }
  return producto.visiblePOS_BA !== undefined ? Boolean(producto.visiblePOS_BA) : fallback;
}
