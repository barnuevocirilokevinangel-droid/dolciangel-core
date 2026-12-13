import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { getProductPrice, getProductStock, getCategoryIcon } from '../services/productUtils';

const PublicCartContext = createContext(null);

export const PACKAGING_FEE_PER_UNIT = 1.0;

export const PublicCartProvider = ({ children }) => {
  const [cart, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('dg_cart') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [cartBadgePulse, setCartBadgePulse] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('dg_cart', JSON.stringify(cart));
    } catch {
      // Silencioso en modo incógnito restringido
    }
  }, [cart]);

  const triggerCartBadgePulse = useCallback(() => {
    setCartBadgePulse(true);
    setTimeout(() => setCartBadgePulse(false), 400);
  }, []);

  const cartCount = useMemo(
    () => cart.reduce((acc, it) => acc + (Number(it.qty) || 0), 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => Number(cart.reduce((acc, it) => acc + (Number(it.precioNum) || 0) * (Number(it.qty) || 0), 0).toFixed(2)),
    [cart]
  );

  const empaqueTotal = useMemo(
    () => Number((cartCount * PACKAGING_FEE_PER_UNIT).toFixed(2)),
    [cartCount]
  );

  const cartTotal = useMemo(
    () => Number((cartSubtotal + empaqueTotal).toFixed(2)),
    [cartSubtotal, empaqueTotal]
  );

  const cartQtyById = useMemo(() => {
    const map = {};
    cart.forEach((it) => {
      map[String(it.id)] = Number(it.qty) || 0;
    });
    return map;
  }, [cart]);

  const addToCart = useCallback((product, qtyToAdd = 1, onNotify) => {
    if (!product) return;
    const stockBA = getProductStock(product, 'BA');
    const price = getProductPrice(product, 'BA');

    if (!product.esPedidoGrande && stockBA <= 0) {
      onNotify?.(`"${product.nombre}" está agotado hoy`, 'warning');
      return;
    }

    let blockedByStock = false;
    setCart((prev) => {
      const existingIdx = prev.findIndex((item) => String(item.id) === String(product.id));
      if (existingIdx !== -1) {
        const currentQty = prev[existingIdx].qty;
        if (!product.esPedidoGrande && currentQty + qtyToAdd > stockBA) {
          blockedByStock = true;
          return prev;
        }
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          qty: currentQty + qtyToAdd
        };
        return updated;
      }

      if (!product.esPedidoGrande && qtyToAdd > stockBA) {
        blockedByStock = true;
        return prev;
      }

      return [
        ...prev,
        {
          id: String(product.id),
          nombre: product.nombre,
          precioNum: price,
          em: getCategoryIcon(product.categoria) || '🍰',
          qty: qtyToAdd,
          esPedidoGrande: Boolean(product.esPedidoGrande)
        }
      ];
    });

    if (blockedByStock) {
      onNotify?.(`Solo quedan ${stockBA} porciones disponibles de "${product.nombre}" hoy`, 'warning');
      return;
    }

    triggerCartBadgePulse();
    onNotify?.(`¡${product.nombre} añadido al pedido! 🍰`, 'success');
  }, [triggerCartBadgePulse]);

  const updateCartQty = useCallback((id, delta, productos = [], onNotify) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => String(i.id) === String(id));
      if (idx === -1) return prev;
      const item = prev[idx];
      const nextQty = item.qty + delta;

      if (nextQty <= 0) {
        return prev.filter((i) => String(i.id) !== String(id));
      }

      if (delta > 0 && !item.esPedidoGrande && Array.isArray(productos)) {
        const prod = productos.find((p) => String(p.id) === String(id));
        if (prod) {
          const maxStock = getProductStock(prod, 'BA');
          if (nextQty > maxStock) {
            onNotify?.(`Stock máximo disponible hoy: ${maxStock} unidades`, 'warning');
            return prev;
          }
        }
      }

      const updated = [...prev];
      updated[idx] = { ...item, qty: nextQty };
      return updated;
    });
    triggerCartBadgePulse();
  }, [triggerCartBadgePulse]);

  const clearCart = useCallback((onNotify) => {
    setCart([]);
    triggerCartBadgePulse();
    onNotify?.('Carrito vaciado', 'info');
  }, [triggerCartBadgePulse]);

  const value = useMemo(
    () => ({
      cart,
      setCart,
      cartCount,
      cartSubtotal,
      empaqueTotal,
      cartTotal,
      cartQtyById,
      cartBadgePulse,
      isCartOpen,
      setIsCartOpen,
      isCheckoutOpen,
      setIsCheckoutOpen,
      addToCart,
      updateCartQty,
      clearCart
    }),
    [
      cart,
      cartCount,
      cartSubtotal,
      empaqueTotal,
      cartTotal,
      cartQtyById,
      cartBadgePulse,
      isCartOpen,
      isCheckoutOpen,
      addToCart,
      updateCartQty,
      clearCart
    ]
  );

  return <PublicCartContext.Provider value={value}>{children}</PublicCartContext.Provider>;
};

export const usePublicCart = () => {
  const ctx = useContext(PublicCartContext);
  if (!ctx) {
    throw new Error('usePublicCart debe usarse dentro de PublicCartProvider');
  }
  return ctx;
};
