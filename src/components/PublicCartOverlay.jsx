import React, { useState, useMemo } from 'react';
import { db, doc, setDoc, serverTimestamp } from '../services/firebase';
import { usePublicCart } from '../context/PublicCartContext';
import { getProductPrice, getProductStock, getCategoryIcon, sortProductsForCarta, isVisibleInSede } from '../services/productUtils';
import { resolveWhatsAppNumber, buildWhatsAppUrl } from '../services/whatsapp';

const COMPLEMENTARY_KEYS = ['cafes', 'jugos', 'bocados', 'bebidas', 'cafe', 'infusion', 'frappe', 'bocado', 'bebida'];

const resolveUpsellImg = (p) => {
  const candidates = [p?.imagen, p?.foto, p?.foto_url, p?.image, p?.imagenUrl, p?.imagen_url, p?.url, p?.img];
  const valid = candidates.find(
    (c) => typeof c === 'string' && c.trim().length > 8 && /^https?:\/\//i.test(c.trim())
  );
  return valid ? valid.trim() : null;
};

export const PublicCartOverlay = ({ productos = [], telefonoWhatsapp, onNotify }) => {
  const {
    cart,
    setCart,
    cartCount,
    cartSubtotal,
    empaqueTotal,
    cartTotal,
    cartQtyById,
    isCartOpen,
    setIsCartOpen,
    isCheckoutOpen,
    setIsCheckoutOpen,
    addToCart,
    updateCartQty,
    clearCart
  } = usePublicCart();

  // Formulario Checkout E-commerce
  const [chkNombre, setChkNombre] = useState('');
  const [chkTelefono, setChkTelefono] = useState('');
  const [chkTipoEntrega, setChkTipoEntrega] = useState('DELIVERY');
  const [chkDireccion, setChkDireccion] = useState('');
  const [chkNotas, setChkNotas] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);

  // Upsell ("¿Algo más para acompañar?"): hasta 3 sugerencias complementarias económicas no presentes en el carrito
  const upsellProducts = useMemo(() => {
    const eligible = sortProductsForCarta(productos).filter((p) => {
      if (!p) return false;
      if (!isVisibleInSede(p, 'BA')) return false;
      if (p.mostrar_en_carta === false || p.visible_BA === false) return false;
      if (p.esPedidoGrande) return false;
      if (getProductStock(p, 'BA') <= 0) return false;
      if (cartQtyById[String(p.id)]) return false;
      return true;
    });

    const isComplementary = (p) => {
      const cat = String(p.categoria || '').toLowerCase();
      return COMPLEMENTARY_KEYS.some((k) => cat.includes(k));
    };

    const tier1 = eligible.filter((p) => isComplementary(p) && getProductPrice(p, 'BA') > 0 && getProductPrice(p, 'BA') <= 12);
    const tier2 = eligible.filter((p) => isComplementary(p) && getProductPrice(p, 'BA') > 12);
    const tier3 = eligible.filter((p) => !isComplementary(p) && getProductPrice(p, 'BA') > 0 && getProductPrice(p, 'BA') <= 12);

    const combined = [...tier1, ...tier2, ...tier3];
    const unique = [];
    const seen = new Set();
    for (const item of combined) {
      const idStr = String(item.id);
      if (!seen.has(idStr)) {
        seen.add(idStr);
        unique.push(item);
      }
      if (unique.length >= 3) break;
    }
    return unique;
  }, [productos, cartQtyById]);

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;

    if (!chkNombre.trim()) {
      onNotify?.('Por favor ingresa tu nombre y apellido', 'error');
      return;
    }

    const cleanPhone = chkTelefono.replace(/\D/g, '').trim();
    if (cleanPhone.length !== 9 || !cleanPhone.startsWith('9')) {
      onNotify?.('Ingresa un número de celular peruano válido (9 dígitos comenzando con 9)', 'error');
      return;
    }

    if (chkTipoEntrega === 'DELIVERY' && chkDireccion.trim().length < 5) {
      onNotify?.('Por favor ingresa tu dirección exacta de entrega y referencia', 'error');
      return;
    }

    setIsSubmittingOrder(true);
    const orderId = `WEB-${Date.now().toString().slice(-6)}`;
    const subtotalProductos = cartSubtotal;
    const empaqueUnidades = cartCount;
    const empaqueMonto = empaqueTotal;
    const total = cartTotal;
    const direccionFinal =
      chkTipoEntrega === 'DELIVERY'
        ? chkDireccion.trim()
        : 'Local Buenos Aires: Av. Pacífico Mz. B Lt. 12, Nuevo Chimbote';

    const orderPayload = {
      id: orderId,
      fecha: new Date().toISOString(),
      cliente: {
        nombre: chkNombre.trim(),
        telefono: cleanPhone,
        tipoEntrega: chkTipoEntrega,
        direccion: direccionFinal,
        notas: chkNotas.trim() || ''
      },
      items: cart.map((i) => ({
        id: String(i.id),
        nombre: i.nombre,
        cantidad: i.qty,
        precio: i.precioNum,
        subtotal: Number((i.precioNum * i.qty).toFixed(2))
      })),
      subtotalProductos: Number(subtotalProductos.toFixed(2)),
      empaqueUnidades,
      empaqueTotal: Number(empaqueMonto.toFixed(2)),
      total: Number(total.toFixed(2)),
      sede: 'BA',
      sedeNombre: 'Buenos Aires',
      estado: 'PENDIENTE_YAPE',
      origen: 'CARTA_WEB_ECOMMERCE'
    };

    try {
      await setDoc(doc(db, 'pedidos_web', orderId), {
        ...orderPayload,
        timestamp: serverTimestamp()
      });
    } catch (err) {
      console.warn('Aviso guardando en pedidos_web:', err);
    }

    const itemsText = cart
      .map((i) => `• *${i.qty}x* ${i.nombre} — S/ ${(i.precioNum * i.qty).toFixed(2)}`)
      .join('\n');
    const entregaLinea =
      chkTipoEntrega === 'DELIVERY'
        ? `🛵 *Entrega:* Delivery: ${chkDireccion.trim()}`
        : `🏪 *Entrega:* Recojo en Tienda (Buenos Aires, Nuevo Chimbote)`;
    const notasLinea = chkNotas.trim() ? `\n📝 *Notas:* ${chkNotas.trim()}` : '';

    const waMessage =
      `🧁 *¡NUEVO PEDIDO WEB DOLCIANGEL!* 🍰\n\n` +
      `🆔 *Código:* #${orderId}\n` +
      `👤 *Cliente:* ${chkNombre.trim()}\n` +
      `📱 *WhatsApp:* ${cleanPhone}\n` +
      `${entregaLinea}${notasLinea}\n\n` +
      `🛒 *DETALLE DEL PEDIDO:*\n${itemsText}\n\n` +
      `🧾 *Subtotal productos:* S/ ${subtotalProductos.toFixed(2)}\n` +
      `📦 *Empaque / Taper (${empaqueUnidades} unid.):* S/ ${empaqueMonto.toFixed(2)}\n` +
      `💰 *TOTAL A PAGAR: S/ ${total.toFixed(2)}*\n` +
      `⚡ *Método de Pago:* Yape / Plin / Efectivo\n\n` +
      `¡Hola Dolciangel! Acabo de confirmar mi pedido en la carta web. ¿Me confirman para realizar el pago por Yape? ¡Muchas gracias! ✨`;

    window.open(buildWhatsAppUrl(waMessage, telefonoWhatsapp), '_blank', 'noopener,noreferrer');

    setCart([]);
    setIsCheckoutOpen(false);
    setIsCartOpen(false);
    setIsSubmittingOrder(false);
    onNotify?.('¡Pedido enviado con éxito! Abriendo WhatsApp... ✨', 'success');
  };

  return (
    <>
      {/* 1. DRAWER DEL CARRITO CON UPSELL ("¿Algo más para acompañar?") */}
      {isCartOpen && (
        <div className="cart-drawer" id="cartDrawer" role="dialog" aria-modal="true" aria-label="Mi carrito">
          <div className="cart-drawer__overlay" onClick={() => setIsCartOpen(false)}></div>
          <div className="cart-drawer__panel">
            <div className="cart-drawer__hd">
              <h3 className="cart-drawer__title">Mi pedido ({cartCount})</h3>
              <button
                className="cart-drawer__close"
                type="button"
                onClick={() => setIsCartOpen(false)}
                aria-label="Cerrar carrito"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="18" height="18" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="cart-drawer__body">
              {cart.length === 0 ? (
                <div className="cart-empty" id="cartEmpty" style={{ display: 'flex' }}>
                  <span className="cart-empty__ico">🛒</span>
                  <p className="cart-empty__txt">Tu carrito está vacío</p>
                  <button
                    className="px-4 py-2.5 rounded-xl border border-amber-900/20 text-[#2C1810] font-bold text-xs"
                    type="button"
                    onClick={() => setIsCartOpen(false)}
                  >
                    Explorar la carta
                  </button>
                </div>
              ) : (
                <div className="cart-items" id="cartItems">
                  {cart.map((item, i) => (
                    <div key={item.id} className="cart-item" style={{ animationDelay: `${Math.min(i * 0.05, 0.3)}s` }}>
                      <span className="cart-item__emoji">{item.em || '🍰'}</span>
                      <div className="cart-item__info">
                        <div className="cart-item__name">{item.nombre}</div>
                        <div className="cart-item__price">
                          S/ {item.precioNum.toFixed(2)} × {item.qty} = <strong>S/ {(item.precioNum * item.qty).toFixed(2)}</strong>
                        </div>
                      </div>
                      <div className="cart-item__qty">
                        <button
                          className="cart-item__qty-btn"
                          type="button"
                          onClick={() => updateCartQty(item.id, -1, productos, onNotify)}
                          aria-label="Menos"
                        >
                          −
                        </button>
                        <span className="cart-item__qty-num">{item.qty}</span>
                        <button
                          className="cart-item__qty-btn"
                          type="button"
                          onClick={() => updateCartQty(item.id, 1, productos, onNotify)}
                          aria-label="Más"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="cart-drawer__ft" id="cartFoot" style={{ display: 'flex' }}>
                {/* Bloque de Upsell: "¿Algo más para acompañar?" */}
                {upsellProducts.length > 0 && (
                  <div className="pb-2.5 mb-2 border-b border-amber-900/10">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1E3F2B]">
                        ✨ ¿Algo más para acompañar?
                      </span>
                      <span className="text-[10px] font-semibold text-amber-900/60">1 clic</span>
                    </div>
                    <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                      {upsellProducts.map((up) => {
                        const upImg = resolveUpsellImg(up);
                        const upPrice = getProductPrice(up, 'BA');
                        return (
                          <div
                            key={up.id}
                            className="flex items-center gap-2 p-2 rounded-2xl bg-[#FDFBF7] border border-amber-900/15 shrink-0 w-[210px] shadow-xs"
                          >
                            <div className="w-11 h-11 rounded-xl overflow-hidden bg-amber-50 shrink-0 flex items-center justify-center">
                              {upImg ? (
                                <img
                                  src={upImg}
                                  alt={up.nombre}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <span className="text-xl">{getCategoryIcon(up.categoria) || '☕'}</span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-[#2C1810] line-clamp-1">
                                {up.nombre}
                              </div>
                              <div className="flex items-center justify-between gap-1 mt-1">
                                <span className="text-[11px] font-black text-[#8A6018]">
                                  S/ {upPrice.toFixed(2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addToCart(up, 1, onNotify)}
                                  className="px-2 py-1 rounded-lg bg-[#1E3F2B] hover:bg-[#163020] text-[#FFFDF8] text-[10px] font-extrabold transition-all active:scale-95 whitespace-nowrap"
                                >
                                  + Agregar
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 text-xs text-[#4A2D19] pb-2 border-b border-amber-900/10">
                  <div className="flex items-center justify-between">
                    <span>Subtotal productos</span>
                    <span className="font-bold">S/ {cartSubtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between text-amber-900/80">
                    <span>Empaque / Taper ({cartCount} unid. × S/ 1.00)</span>
                    <span className="font-bold">S/ {empaqueTotal.toFixed(2)}</span>
                  </div>
                </div>
                <div className="cart-total-row">
                  <span>Total a Pagar</span>
                  <strong id="cartTotal">S/ {cartTotal.toFixed(2)}</strong>
                </div>
                <button
                  className="w-full py-3.5 px-4 rounded-xl bg-[#1E3F2B] hover:bg-[#163020] text-[#FFFDF8] font-extrabold text-sm shadow-md transition-all active:scale-95 flex items-center justify-center gap-2"
                  id="btnGoCheckout"
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    setIsCheckoutOpen(true);
                  }}
                >
                  Continuar Pedido →
                </button>
                <button
                  className="cart-clear-btn"
                  type="button"
                  onClick={() => clearCart(onNotify)}
                >
                  Vaciar carrito
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. BARRA FIJA INFERIOR (STICKY CART) VERDE BOSQUE EN MÓVIL Y FLOTANTE EN DESKTOP */}
      {cartCount > 0 && !isCartOpen && !isCheckoutOpen && (
        <div className="fixed bottom-0 inset-x-0 md:bottom-6 md:left-auto md:right-6 md:w-[360px] z-40 px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:p-0 pointer-events-none">
          <button
            type="button"
            id="cartFloatBar"
            onClick={() => setIsCartOpen(true)}
            aria-label="Ver mi pedido"
            className="pointer-events-auto w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-[#1E3F2B] hover:bg-[#163020] text-[#FFFDF8] shadow-[0_10px_30px_rgba(30,63,43,0.42)] border border-[#DEC07A]/35 transition-all active:scale-[0.98]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                id="floatBadge"
                className="min-w-[28px] h-7 px-2 rounded-full bg-[#DEC07A] text-[#1C0C04] font-black text-xs flex items-center justify-center shadow-xs"
              >
                {cartCount}
              </span>
              <span className="font-extrabold text-sm tracking-tight truncate">
                Ver mi pedido
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span id="floatTotal" className="font-serif font-black text-base text-[#F8E7C8]">
                S/ {cartTotal.toFixed(2)}
              </span>
              <span className="font-black text-base text-[#DEC07A]" aria-hidden="true">
                →
              </span>
            </div>
          </button>
        </div>
      )}

      {/* 3. MODAL DE CHECKOUT E-COMMERCE */}
      {isCheckoutOpen && (
        <div className="checkout-modal" id="checkoutModal" role="dialog" aria-modal="true" aria-labelledby="chkTitle">
          <div className="checkout-modal__overlay" onClick={() => setIsCheckoutOpen(false)}></div>
          <div className="checkout-modal__panel">
            <div className="checkout-modal__header">
              <div className="checkout-modal__icon">🧁</div>
              <div style={{ flex: 1 }}>
                <h3 className="checkout-modal__title" id="chkTitle">Confirmar Pedido Web</h3>
                <p className="checkout-modal__sub">Dolciangel • Sede Buenos Aires (Nuevo Chimbote)</p>
              </div>
              <button
                className="checkout-modal__close"
                type="button"
                onClick={() => setIsCheckoutOpen(false)}
                aria-label="Cerrar modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCheckoutSubmit} className="checkout-modal__body">
              <div className="chk-field">
                <label htmlFor="chkNombre" className="chk-label">
                  Nombre y Apellido <span className="chk-req text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  id="chkNombre"
                  value={chkNombre}
                  onChange={(e) => setChkNombre(e.target.value)}
                  className="chk-input"
                  required
                  placeholder="Ej. Ana García"
                  autoComplete="name"
                />
              </div>

              <div className="chk-field">
                <label htmlFor="chkTelefono" className="chk-label">
                  Teléfono / WhatsApp (9 dígitos) <span className="chk-req text-rose-600">*</span>
                </label>
                <input
                  type="tel"
                  id="chkTelefono"
                  inputMode="numeric"
                  value={chkTelefono}
                  onChange={(e) => setChkTelefono(e.target.value)}
                  className="chk-input"
                  required
                  pattern="[0-9]{9}"
                  maxLength={9}
                  placeholder="9XXXXXXXX"
                  autoComplete="tel"
                />
                <small className="chk-hint text-xs text-amber-900/60 mt-1">
                  Te contactaremos para validar tu pedido y verificar la captura Yape.
                </small>
              </div>

              <div className="chk-field">
                <label className="chk-label">
                  Modalidad de Entrega <span className="chk-req text-rose-600">*</span>
                </label>
                <div className="chk-delivery-toggle">
                  <button
                    type="button"
                    id="btnTipoDelivery"
                    className={`chk-toggle-btn ${chkTipoEntrega === 'DELIVERY' ? 'is-active' : ''}`}
                    onClick={() => setChkTipoEntrega('DELIVERY')}
                  >
                    🛵 Delivery
                  </button>
                  <button
                    type="button"
                    id="btnTipoRecojo"
                    className={`chk-toggle-btn ${chkTipoEntrega === 'RECOJO' ? 'is-active' : ''}`}
                    onClick={() => setChkTipoEntrega('RECOJO')}
                  >
                    🏪 Recojo en Tienda
                  </button>
                </div>
              </div>

              {chkTipoEntrega === 'DELIVERY' ? (
                <div className="chk-field" id="chkDireccionWrap">
                  <label htmlFor="chkDireccion" className="chk-label">
                    Dirección exacta y referencia <span className="chk-req text-rose-600">*</span>
                  </label>
                  <textarea
                    id="chkDireccion"
                    value={chkDireccion}
                    onChange={(e) => setChkDireccion(e.target.value)}
                    className="chk-textarea"
                    rows="2"
                    required={chkTipoEntrega === 'DELIVERY'}
                    placeholder="Urbanización, calle, número/lote y punto de referencia"
                  ></textarea>
                </div>
              ) : (
                <div className="chk-recojo-box" id="chkRecojoBox" style={{ display: 'flex' }}>
                  <span className="chk-recojo-icon">📍</span>
                  <div>
                    <strong>Sede Buenos Aires:</strong>
                    <p>Av. Pacífico Mz. B Lt. 12, Nuevo Chimbote. Tu pedido estará preparado listo para recoger.</p>
                  </div>
                </div>
              )}

              <div className="chk-field">
                <label htmlFor="chkNotas" className="chk-label">Notas o dedicatoria especial (opcional)</label>
                <input
                  type="text"
                  id="chkNotas"
                  value={chkNotas}
                  onChange={(e) => setChkNotas(e.target.value)}
                  className="chk-input"
                  placeholder="Ej. Velita, dedicatoria, servilletas extra..."
                />
              </div>

              <div className="chk-summary">
                <h4 className="chk-summary__title">Resumen de tu compra</h4>
                <div className="chk-summary__items" id="chkSummaryItems">
                  {cart.map((item) => (
                    <div key={item.id} className="flex justify-between items-center text-xs py-1 border-b border-amber-900/5">
                      <span>{item.qty}x {item.nombre}</span>
                      <strong>S/ {(item.precioNum * item.qty).toFixed(2)}</strong>
                    </div>
                  ))}
                </div>
                <div className="space-y-1 pt-2 mt-1 border-t border-amber-900/10 text-xs text-[#4A2D19]">
                  <div className="flex justify-between items-center">
                    <span>Subtotal productos:</span>
                    <strong>S/ {cartSubtotal.toFixed(2)}</strong>
                  </div>
                  <div className="flex justify-between items-center text-amber-900/80">
                    <span>Empaque / Taper ({cartCount} unid. × S/ 1.00):</span>
                    <strong>S/ {empaqueTotal.toFixed(2)}</strong>
                  </div>
                </div>
                <div className="chk-summary__total-row">
                  <span>Total a Pagar:</span>
                  <strong id="chkSummaryTotal">S/ {cartTotal.toFixed(2)}</strong>
                </div>
              </div>

              <div className="chk-yape-notice">
                ⚡ <span>Al confirmar, serás derivado a nuestro <strong>WhatsApp oficial ({resolveWhatsAppNumber(telefonoWhatsapp)})</strong> para coordinar el comprobante de Yape/Plin.</span>
              </div>

              <div className="flex items-stretch gap-2.5 pt-2">
                <button
                  type="button"
                  className="px-4 py-3 rounded-xl border border-amber-900/20 bg-white hover:bg-amber-50 text-[#2C1810] font-bold text-xs sm:text-sm transition-all shrink-0"
                  onClick={() => setIsCheckoutOpen(false)}
                >
                  Volver
                </button>
                <button
                  type="submit"
                  className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-[#1E3F2B] hover:bg-[#163020] disabled:opacity-50 text-[#FFFDF8] font-extrabold text-xs sm:text-sm shadow-md transition-all active:scale-95 text-center leading-tight"
                  disabled={isSubmittingOrder}
                >
                  {isSubmittingOrder ? 'Registrando...' : 'Confirmar Pedido vía WhatsApp 🚀'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
