import React, { useState, useEffect, useMemo, useRef } from 'react';
import { db, collections, doc, getDoc, setDoc, onSnapshot, serverTimestamp } from '../services/firebase';
import { getProductPrice, sortProductsForCarta, getProductUrgencyBadge, getProductDiscountInfo, isVisibleInSede } from '../services/productUtils';
import { WHATSAPP_NUMBER, WHATSAPP_DISPLAY, resolveWhatsAppNumber, buildWhatsAppUrl } from '../services/whatsapp';
import { usePublicCart } from '../context/PublicCartContext';
import { PublicCartOverlay } from './PublicCartOverlay';
import { LegalModals } from './LegalModals';
import { 
  Sparkles, 
  MapPin, 
  Clock, 
  PhoneCall, 
  MessageCircle, 
  Heart, 
  Award, 
  ShieldCheck, 
  ChevronRight, 
  Lock,
  ArrowRight,
  BookOpen,
  FileText,
  Share2
} from 'lucide-react';

const DEFAULT_CONFIG = {
  titulo: 'Hay momentos que\nmerecen quedarse.',
  subtitulo: 'Elaboración diaria con ingredientes seleccionados.\nEncuéntranos en Villa España y Nuevo Chimbote.',
  imagenUrl: 'assets/hero/cheesecake-maracuya.png',
  avisoSuperior: '✨ Atención hoy en Buenos Aires de 3:00 PM a 10:00 PM • Pedidos y delivery vía WhatsApp',
  telefonoWhatsapp: WHATSAPP_NUMBER
};

export const LandingPageView = ({ onNavigate }) => {
  const [webConfig, setWebConfig] = useState(DEFAULT_CONFIG);
  const { cartCount, cartQtyById, addToCart, updateCartQty } = usePublicCart();
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = (message, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  };

  // Estados de Modales Legales
  const [isLibroOpen, setIsLibroOpen] = useState(false);
  const [isTerminosOpen, setIsTerminosOpen] = useState(false);
  const [isPrivacidadOpen, setIsPrivacidadOpen] = useState(false);

  // Productos reales desde Firestore para "Nuestros Favoritos"
  const [productos, setProductos] = useState([]);
  const [productosLoaded, setProductosLoaded] = useState(false);

  // Club Dolciangel Form
  const [clubName, setClubName] = useState('');
  const [clubPhone, setClubPhone] = useState('');
  const [clubJoined, setClubJoined] = useState(false);
  const [clubSubmitting, setClubSubmitting] = useState(false);
  const [clubError, setClubError] = useState('');
  const [clubWaUrl, setClubWaUrl] = useState('');
  const [clubAlreadyMember, setClubAlreadyMember] = useState(false);

  // 1. Suscripción en tiempo real a 'configuracion/web_publica'
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'configuracion', 'web_publica'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setWebConfig(prev => ({
          ...prev,
          titulo: data.titulo || prev.titulo,
          subtitulo: data.subtitulo || prev.subtitulo,
          imagenUrl: data.imagenUrl || prev.imagenUrl,
          avisoSuperior: data.avisoSuperior !== undefined ? data.avisoSuperior : prev.avisoSuperior,
          telefonoWhatsapp: resolveWhatsAppNumber(data.telefonoWhatsapp || prev.telefonoWhatsapp)
        }));
      }
    }, (err) => {
      console.warn('Aviso leyendo configuracion/web_publica en Landing:', err);
    });

    return () => unsub();
  }, []);

  // 2. Suscripción en tiempo real a 'productos' para mostrar favoritos con fotos reales
  useEffect(() => {
    const unsubProds = onSnapshot(collections.productos, (snapshot) => {
      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      setProductos(list);
      setProductosLoaded(true);
    }, (err) => {
      console.warn('Aviso leyendo productos en Landing:', err);
      setProductosLoaded(true);
    });

    return () => unsubProds();
  }, []);

  const getRealProductImage = (p) => {
    const candidates = [p?.imagen, p?.foto, p?.foto_url, p?.image, p?.imagenUrl, p?.imagen_url, p?.url, p?.img];
    const valid = candidates.find(
      (c) => typeof c === 'string' && c.trim().length > 8 && /^https?:\/\//i.test(c.trim())
    );
    return valid ? valid.trim() : null;
  };

  // Los 4 primeros productos visibles en BA ordenados por ordenCarta que tengan foto real
  const featuredProducts = useMemo(() => {
    const elegibles = productos.filter(
      (p) => p && isVisibleInSede(p, 'BA') && Boolean(getRealProductImage(p))
    );
    return sortProductsForCarta(elegibles).slice(0, 4);
  }, [productos]);

  const handleOpenWhatsApp = () => {
    const msg = '¡Hola Dolciangel! 🧁 Deseo consultar por disponibilidad de postres y pedidos.';
    window.open(buildWhatsAppUrl(msg, webConfig.telefonoWhatsapp), '_blank');
  };

  const handleClubSubmit = async (e) => {
    e.preventDefault();
    const cleanName = clubName.trim();
    const rawDigits = clubPhone.replace(/\D/g, '');
    const phoneId = rawDigits.length >= 9 ? rawDigits.slice(-9) : rawDigits;

    if (!cleanName) {
      setClubError('Por favor ingresa tu nombre completo.');
      return;
    }
    if (phoneId.length !== 9) {
      setClubError('Ingresa un número de celular válido de 9 dígitos.');
      return;
    }

    setClubError('');
    setClubSubmitting(true);
    setClubAlreadyMember(false);

    try {
      const cliRef = doc(db, 'clientes_fidelidad', phoneId);
      const existingSnap = await getDoc(cliRef);
      const nowIso = new Date().toISOString();

      if (!existingSnap.exists()) {
        await setDoc(cliRef, {
          id: phoneId,
          telefono: phoneId,
          nombre: cleanName,
          nivel: 'CLASICA',
          sellos: 0,
          totalVisitas: 0,
          premiosCanjeados: 0,
          totalGastado: 0,
          fechaRegistro: nowIso,
          sedeRegistro: 'Web / Club Dolciangel',
          origen: 'CLUB_WEB',
          historial: [],
          premiosRecibidos: [],
          updatedAt: serverTimestamp()
        });

        const logId = `HF-CLUB-${phoneId}-${Date.now()}`;
        await setDoc(doc(db, 'historial_fidelidad', logId), {
          id: logId,
          clienteId: phoneId,
          clienteNombre: cleanName,
          clienteTelefono: phoneId,
          accion: 'REGISTRO_CLIENTE',
          detalle: 'Registro desde formulario web "Únete a la familia" (Club Dolciangel)',
          sellosAntes: 0,
          sellosDespues: 0,
          nivelAntes: 'CLASICA',
          nivelDespues: 'CLASICA',
          sede: 'BA',
          sedeNombre: 'Web / Club Dolciangel',
          operadorNombre: 'Registro Web',
          operadorRol: 'Cliente Web',
          fecha: nowIso,
          timestamp: serverTimestamp()
        }).catch(() => {});
      } else {
        setClubAlreadyMember(true);
      }
    } catch (err) {
      console.warn('Aviso al guardar miembro del Club en Firestore:', err);
    } finally {
      const waText = `¡Hola Dolciangel! Soy ${cleanName}, mi número es ${clubPhone.trim()} y me acabo de unir al Club Dolciangel.`;
      const waUrl = buildWhatsAppUrl(waText, webConfig.telefonoWhatsapp);
      setClubWaUrl(waUrl);
      setClubJoined(true);
      setClubSubmitting(false);
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="landing-body selection:bg-amber-800 selection:text-white" style={{ background: 'var(--page)', color: 'var(--ink)' }}>
      
      {/* 0. Noise texture background */}
      <div className="noise" aria-hidden="true"></div>

      {/* 1. BARRA DE AVISO / TICKER SUPERIOR */}
      {webConfig.avisoSuperior && (
        <div className="bg-gradient-to-r from-[#2C1810] via-[#4A2411] to-[#2C1810] text-[#FFFDF8] text-xs font-semibold py-2 px-4 shadow-sm text-center flex items-center justify-center gap-2 border-b border-amber-900/20">
          <span className="text-amber-400">✨</span>
          <span className="tracking-wide text-xs">{webConfig.avisoSuperior}</span>
        </div>
      )}

      {/* 2. NAV LANDING BOUTIQUE (1:1 de dolciangel-carta-web) */}
      <nav className="nav" id="mainNav" aria-label="Navegación principal">
        <div className="container nav__inner">
          <a href="#top" className="nav__logo font-serif">Dolciangel</a>

          <ul className="nav__links">
            <li><a href="#historia" onClick={(e) => { e.preventDefault(); scrollToSection('historia'); }} className="nav__link">Historia</a></li>
            <li><a href="#destacados" onClick={(e) => { e.preventDefault(); scrollToSection('destacados'); }} className="nav__link">Favoritos</a></li>
            <li><a href="#fidelidad" onClick={(e) => { e.preventDefault(); scrollToSection('fidelidad'); }} className="nav__link">Club</a></li>
            <li><a href="#sedes" onClick={(e) => { e.preventDefault(); scrollToSection('sedes'); }} className="nav__link">Visítanos</a></li>
          </ul>

          <div className="nav__actions flex items-center gap-2">
            <button
              onClick={() => onNavigate && onNavigate('carta')}
              className="btn btn--outline btn--sm hidden sm:inline-flex"
            >
              Carta Digital 🍰
            </button>
            <button 
              className="btn btn--wa btn--sm nav__wa" 
              onClick={handleOpenWhatsApp}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" aria-hidden="true">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              <span>Pedir</span>
            </button>
          </div>
        </div>
      </nav>

      {/* 3. HERO EDITORIAL BOUTIQUE — DOLCIANGEL (1:1 de dolciangel-carta-web) */}
      <section className="hero hero-boutique" id="top" aria-label="Portada boutique Dolciangel">
        <div className="hero-boutique__container">
          
          {/* Lado Izquierdo: Copy Editorial */}
          <div className="hero-boutique__left">
            <div className="hero-boutique__badge">
              🍰 BOUTIQUE DE POSTRES ARTESANALES
            </div>
            <h1 className="hero-boutique__title">
              <em>{webConfig.titulo}</em>
            </h1>
            <p className="hero-boutique__sub">
              {webConfig.subtitulo}
            </p>
            <div className="hero-boutique__actions">
              <button 
                className="btn-boutique-gold" 
                onClick={() => onNavigate && onNavigate('carta')}
              >
                <span>Explorar Carta Web</span>
                <span aria-hidden="true">👉</span>
              </button>
              <button 
                className="btn-boutique-outline" 
                type="button" 
                onClick={() => scrollToSection('sedes')}
              >
                <span aria-hidden="true">📍</span>
                <span>Nuestras Sedes</span>
              </button>
            </div>
          </div>

          {/* Lado Derecho: Composición 2.5D con postres y frutas flotantes */}
          <div className="hero-boutique__right">
            <div 
              className="hero-boutique__stage hero-interactive" 
              onClick={() => onNavigate && onNavigate('carta')} 
              role="button" 
              tabIndex={0} 
              aria-label="Explorar postres en la Carta Web"
            >
              {/* Postre 1: Torta de Chocolate */}
              <div className="boutique-cake boutique-cake--chocolate hero-interactive">
                <img src="assets/hero/torta-chocolate.png" alt="Torta Suprema de Chocolate" draggable="false" />
                <div className="boutique-cake__shadow"></div>
              </div>

              {/* Postre 2: Cheesecake de Maracuyá */}
              <div className="boutique-cake boutique-cake--maracuya hero-interactive">
                <img src={webConfig.imagenUrl || "assets/hero/cheesecake-maracuya.png"} alt="Cheesecake de Maracuyá" draggable="false" />
                <div className="boutique-cake__shadow boutique-cake__shadow--large"></div>
              </div>

              {/* Frutas e ingredientes satélites flotantes */}
              <div className="boutique-sat boutique-sat--berry">
                <img src="assets/hero/strawberry-top.png" alt="" draggable="false" />
              </div>
              <div className="boutique-sat boutique-sat--mint">
                <img src="assets/hero/mint-top.png" alt="" draggable="false" />
              </div>
              <div className="boutique-sat boutique-sat--blueberry">
                <img src="assets/hero/blueberry-right.png" alt="" draggable="false" />
              </div>
              <div className="boutique-sat boutique-sat--whole-berry">
                <img src="assets/hero/strawberry-small.png" alt="" draggable="false" />
              </div>
            </div>
          </div>

        </div>

        {/* Borde Inferior: Marquee continuo animado de 20s */}
        <div className="marquee-container py-3 border-t border-amber-900/10 bg-amber-50/40 select-none" aria-hidden="true">
          <div className="marquee-content font-semibold tracking-widest text-xs uppercase text-amber-950/70">
            <span className="inline-flex gap-8 px-4">
              <span>✨ BOUTIQUE ARTESANAL</span> <span>•</span>
              <span>🍰 HORNEADO DIARIO EN VILLA ESPAÑA Y BUENOS AIRES</span> <span>•</span>
              <span>🍓 FRUTAS FRESCAS SELECCIONADAS</span> <span>•</span>
              <span>🤎 HECHO CON AMOR Y PASIÓN</span> <span>•</span>
            </span>
            <span className="inline-flex gap-8 px-4">
              <span>✨ BOUTIQUE ARTESANAL</span> <span>•</span>
              <span>🍰 HORNEADO DIARIO EN VILLA ESPAÑA Y BUENOS AIRES</span> <span>•</span>
              <span>🍓 FRUTAS FRESCAS SELECCIONADAS</span> <span>•</span>
              <span>🤎 HECHO CON AMOR Y PASIÓN</span> <span>•</span>
            </span>
          </div>
        </div>
      </section>

      {/* 4. HISTORIA Y MOMENTOS (1:1 de dolciangel-carta-web) */}
      <section className="momentos scroll-mt-24" id="historia" aria-label="Momentos Dolciangel">
        <div className="container">
          <div className="momentos__hd reveal-item">
            <span className="momentos__eyebrow">✦ Momentos Dolciangel</span>
            <h2 className="momentos__title">Lo que pasa cuando nos visitas</h2>
            <p className="momentos__sub">Un dulce nunca es solo un dulce. Es una pausa, un reencuentro, una celebración o simplemente darte el gusto que te mereces.</p>
          </div>

          <div className="momentos__quotes">
            <blockquote className="momentos__quote reveal-item">
              <p>"Nunca me habían atendido así. Salí pensando: tengo que traer a alguien especial."</p>
              <cite>— Andrea M., cliente habitual</cite>
            </blockquote>
            <blockquote className="momentos__quote reveal-item">
              <p>"El cheesecake de maracuyá es un antes y un después. Siempre fresco, siempre perfecto."</p>
              <cite>— Sofía R., Villa España</cite>
            </blockquote>
            <blockquote className="momentos__quote reveal-item">
              <p>"Un lugar que se siente como hogar pero con la elegancia de algo muy especial."</p>
              <cite>— Miguel T., Buenos Aires</cite>
            </blockquote>
          </div>
        </div>
      </section>

      {/* 5. FAVORITOS DESTACADOS (PRODUCTOS Y FOTOS REALES DESDE FIRESTORE) */}
      <section className="featured scroll-mt-24" id="destacados">
        <div className="container">
          <div className="featured__hd reveal-item">
            <h2 className="section-title">Nuestros favoritos</h2>
            <p className="section-sub">Los postres más queridos de la familia Dolciangel</p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5" id="featuredGrid">
            {!productosLoaded ? (
              [1, 2, 3, 4].map((n) => (
                <div key={n} className="feat-card animate-pulse">
                  <div className="feat-card__img aspect-square bg-amber-100/60" />
                  <div className="feat-card__body space-y-2">
                    <div className="h-4 w-2/3 bg-amber-100 rounded-lg" />
                    <div className="h-3 w-full bg-amber-50 rounded-lg" />
                    <div className="h-8 w-full bg-amber-100 rounded-xl mt-3" />
                  </div>
                </div>
              ))
            ) : featuredProducts.length > 0 ? (
              featuredProducts.map((prod) => {
                const imgUrl = getRealProductImage(prod);
                const price = getProductPrice(prod, 'BA');
                const urgency = getProductUrgencyBadge(prod, 'BA');
                const discount = getProductDiscountInfo(prod, 'BA');
                const qtyInCart = cartQtyById[String(prod.id)] || 0;

                return (
                  <div
                    key={prod.id}
                    className={`feat-card group reveal-item flex flex-col justify-between bg-white rounded-2xl border border-amber-900/15 overflow-hidden shadow-xs hover:shadow-lg transition-all ${
                      urgency.isAgotado ? 'opacity-75' : ''
                    }`}
                  >
                    <div
                      className="relative aspect-square w-full overflow-hidden bg-[#FDFBF7] cursor-pointer"
                      onClick={() => onNavigate && onNavigate('carta')}
                    >
                      <img
                        src={imgUrl}
                        alt={prod.nombre}
                        loading="lazy"
                        className="object-cover w-full h-full transition-transform duration-500 group-hover:scale-105"
                      />
                      <span
                        className={`absolute top-2 left-2 text-[9px] sm:text-[10px] font-extrabold px-2 py-0.5 rounded-full border shadow-xs ${
                          urgency.type === 'agotado'
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : urgency.type === 'urgencia'
                            ? 'bg-amber-100 text-amber-950 border-amber-400'
                            : urgency.type === 'pedido'
                            ? 'bg-sky-100 text-sky-900 border-sky-300'
                            : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                        }`}
                      >
                        {urgency.text}
                      </span>
                      {discount.hasDiscount && (
                        <span className="absolute bottom-2 left-2 text-[9px] sm:text-[10px] font-black px-2 py-0.5 rounded-full bg-[#1E3F2B] text-[#DEC07A] shadow-xs">
                          Ahorra S/ {discount.savings.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <div className="font-serif font-bold text-sm sm:text-base text-[#1C0C04] leading-snug line-clamp-2">
                          {prod.nombre}
                        </div>
                        <div className="hidden sm:block text-xs text-[#5B3920]/75 line-clamp-2 mt-1">
                          {prod.descripcion || 'Horneado artesanalmente cada día con ingredientes seleccionados.'}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-amber-900/10 space-y-2">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="font-serif font-black text-base sm:text-lg text-[#1C0C04]">
                            S/ {price.toFixed(2)}
                          </span>
                          {discount.hasDiscount && (
                            <span className="text-xs font-semibold text-amber-900/50 line-through">
                              S/ {discount.precioAnterior.toFixed(2)}
                            </span>
                          )}
                        </div>

                        {qtyInCart > 0 && !urgency.isAgotado ? (
                          <div className="flex items-center justify-between gap-1 rounded-xl bg-[#1E3F2B] text-[#FFFDF8] p-1 shadow-xs">
                            <button
                              type="button"
                              onClick={() => updateCartQty(prod.id, -1, productos, showToast)}
                              aria-label="Restar unidad"
                              className="w-8 h-8 rounded-lg hover:bg-[#163020] flex items-center justify-center font-black text-base"
                            >
                              −
                            </button>
                            <span className="text-xs font-extrabold">{qtyInCart} en pedido</span>
                            <button
                              type="button"
                              onClick={() => addToCart(prod, 1, showToast)}
                              aria-label="Sumar unidad"
                              className="w-8 h-8 rounded-lg hover:bg-[#163020] flex items-center justify-center font-black text-base"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={urgency.isAgotado}
                            onClick={() => addToCart(prod, 1, showToast)}
                            className={`w-full py-2 px-3 rounded-xl font-extrabold text-xs transition-all active:scale-95 ${
                              urgency.isAgotado
                                ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                : 'bg-[#1E3F2B] hover:bg-[#163020] text-[#FFFDF8] shadow-xs'
                            }`}
                          >
                            {urgency.isAgotado ? 'Agotado hoy' : '+ Añadir al pedido'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full text-center py-8 text-sm text-amber-900/70">
                Explora nuestra carta completa para descubrir los postres disponibles hoy.
              </div>
            )}
          </div>

          <div className="featured__more reveal-item text-center mt-6">
            <button 
              type="button"
              className="text-xs sm:text-sm font-bold text-[#1E3F2B] hover:text-[#8A6018] underline underline-offset-4 transition-colors" 
              onClick={() => onNavigate && onNavigate('carta')}
            >
              Ver carta completa →
            </button>
          </div>
        </div>
      </section>

      {/* 6. CLUB DOLCIANGEL (1:1 de dolciangel-carta-web) */}
      <section className="loyalty scroll-mt-24" id="fidelidad">
        <div className="container">
          <div className="loyalty__inner">
            <div className="loyalty__copy reveal-item">
              <span className="loyalty__badge-tag">✦ Club Dolciangel</span>
              <h2 className="section-title">Únete a la familia</h2>
              <p className="loyalty__text">Regístrate y sé parte de la comunidad Dolciangel. Los miembros del club reciben lo mejor antes que nadie: promociones exclusivas, sorpresas en tu cumpleaños y acceso anticipado a nuevas creaciones.</p>
              <ul className="loyalty__perks">
                <li className="loyalty__perk"><span className="loyalty__perk-ico">🎁</span>Promociones exclusivas para miembros</li>
                <li className="loyalty__perk"><span className="loyalty__perk-ico">🎂</span>Regalo especial en tu cumpleaños</li>
                <li className="loyalty__perk"><span className="loyalty__perk-ico">🌟</span>Acceso anticipado a novedades</li>
                <li className="loyalty__perk"><span className="loyalty__perk-ico">💚</span>Descuentos especiales del club</li>
              </ul>
            </div>

            <div className="loyalty__form-wrap reveal-item">
              {clubJoined ? (
                <div className="loyalty-success p-6 text-center space-y-3">
                  <span className="text-4xl block">🎉</span>
                  <h3 className="font-serif font-bold text-lg text-slate-900">
                    {clubAlreadyMember
                      ? `¡Qué alegría verte de nuevo, ${clubName}!`
                      : `¡Ya eres parte del club, ${clubName}!`}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {clubAlreadyMember
                      ? 'Tu número ya estaba registrado en nuestro Club Dolciangel. Abrimos WhatsApp para saludarte.'
                      : 'Registramos tus datos en el Club Dolciangel y abrimos WhatsApp para darte la bienvenida.'}
                  </p>
                  {clubWaUrl && (
                    <a
                      href={clubWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition-all"
                    >
                      Abrir mensaje en WhatsApp →
                    </a>
                  )}
                </div>
              ) : (
                <form className="loyalty-form" onSubmit={handleClubSubmit}>
                  <div className="form-field">
                    <label className="form-label" htmlFor="flName">Nombre completo *</label>
                    <input 
                      className="form-input" 
                      id="flName" 
                      type="text" 
                      placeholder="Tu nombre" 
                      required 
                      value={clubName}
                      onChange={(e) => setClubName(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="flPhone">WhatsApp / Teléfono *</label>
                    <input 
                      className="form-input" 
                      id="flPhone" 
                      type="tel" 
                      inputMode="numeric"
                      placeholder={WHATSAPP_DISPLAY} 
                      required 
                      value={clubPhone}
                      onChange={(e) => setClubPhone(e.target.value)}
                    />
                  </div>
                  {clubError && (
                    <p className="text-xs font-bold text-rose-600">{clubError}</p>
                  )}
                  <button
                    className="btn btn--green btn--lg form-submit w-full disabled:opacity-50"
                    type="submit"
                    disabled={clubSubmitting}
                  >
                    {clubSubmitting ? 'Registrando...' : 'Unirme al club ✦'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 7. SEDES / VISÍTANOS (CHIMBOTE & NUEVO CHIMBOTE) */}
      <section className="sedes scroll-mt-24" id="sedes">
        <div className="container">
          <div className="text-center mb-8">
            <h2 className="section-title">Dónde encontrarnos</h2>
            <p className="section-sub">Locales en Chimbote y Nuevo Chimbote • Consulta disponibilidad antes de venir</p>
          </div>

          <div className="sedes__grid">
            {/* Sede Villa España */}
            <article className="sede reveal-item">
              <div className="sede__pin">📍</div>
              <h3 className="sede__name">Villa España</h3>
              <p className="sede__city">Chimbote, Perú</p>
              <div className="sede__hours">
                <Clock className="w-3.5 h-3.5 mr-1" />
                Lun–Sáb: 3:30pm – 9:30pm
              </div>
              <p className="sede__nota">Taller artesanal & despacho de pedidos para llevar</p>
              <div className="sede__actions">
                <button 
                  className="btn btn--gold-outline btn--sm" 
                  onClick={handleOpenWhatsApp}
                >
                  WhatsApp
                </button>
                <a 
                  className="btn btn--map btn--sm" 
                  href="https://maps.app.goo.gl/iQpv4ecNKVDnbCVe9?g_st=iw" 
                  target="_blank" 
                  rel="noopener noreferrer"
                >
                  Ver en Maps
                </a>
              </div>
            </article>

            {/* Sede Buenos Aires */}
            <article className="sede reveal-item">
              <div className="sede__pin">📍</div>
              <h3 className="sede__name">Buenos Aires</h3>
              <p className="sede__city">Nuevo Chimbote, Perú</p>
              <div className="sede__hours">
                <Clock className="w-3.5 h-3.5 mr-1" />
                Lun–Dom: 3:00pm – 10:00pm
              </div>
              <p className="sede__nota">Av. Pacífico Mz. B Lt. 12 • Cafetería, salón y delivery</p>
              <div className="sede__actions">
                <button 
                  className="btn btn--gold-outline btn--sm" 
                  onClick={handleOpenWhatsApp}
                >
                  WhatsApp
                </button>
                <a 
                  className="btn btn--map btn--sm" 
                  href="https://maps.app.goo.gl/DthVDCXZtbMooR1N7?g_st=iw" 
                  target="_blank" 
                  rel="noopener noreferrer"
                >
                  Ver en Maps
                </a>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 8. CTA FINAL */}
      <section className="cta-final">
        <div className="container">
          <div className="cta-final__inner reveal-item">
            <span className="cta-final__em" aria-hidden="true">🍰</span>
            <h2 className="cta-final__heading">Hoy también puede ser un buen día para un postre.</h2>
            <p className="cta-final__sub">Hecho con amor, pensado para ti.</p>
            <div className="cta-final__actions">
              <button 
                className="btn btn--ghost btn--lg" 
                onClick={() => onNavigate && onNavigate('carta')}
              >
                Explorar la carta
              </button>
              <button 
                className="btn btn--wa btn--lg" 
                onClick={handleOpenWhatsApp}
              >
                Pedir por WhatsApp
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 9. FOOTER CORPORATIVO CON REQUISITOS LEGALES PERÚ (INDECOPI & LEY 29733) */}
      <footer className="footer" id="footer">
        <div className="container">
          <div className="footer__top">
            <div className="footer__brand">
              <span className="footer__logo font-serif">Dolciangel</span>
              <p className="footer__tagline">Postres artesanales hechos con amor</p>
              <p className="text-[11px] text-amber-200/60 mt-1">
                RUTH PATRICIA CIRILO JARA • RUC: 10427321351
              </p>
              <p className="text-[11px] text-amber-200/60">
                Chimbote & Nuevo Chimbote, Áncash - Perú
              </p>
            </div>

            <nav className="footer__nav" aria-label="Navegación footer">
              <a href="#historia" onClick={(e) => { e.preventDefault(); scrollToSection('historia'); }} className="footer__nav-link">Historia</a>
              <a href="#destacados" onClick={(e) => { e.preventDefault(); scrollToSection('destacados'); }} className="footer__nav-link">Favoritos</a>
              <a href="#fidelidad" onClick={(e) => { e.preventDefault(); scrollToSection('fidelidad'); }} className="footer__nav-link">Club</a>
              <a href="#sedes" onClick={(e) => { e.preventDefault(); scrollToSection('sedes'); }} className="footer__nav-link">Sedes</a>
              <button onClick={() => onNavigate && onNavigate('carta')} className="footer__nav-link text-left">Carta</button>
            </nav>

            <div className="footer__right">
              <p className="footer__hours-lbl">Horario</p>
              <p className="footer__hours-txt">Lun–Dom · 3pm – 10pm</p>
              
              {/* Botón Libro de Reclamaciones Oficial */}
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setIsLibroOpen(true)}
                  className="inline-flex items-center gap-2 bg-[#FFFDF8] hover:bg-amber-100/90 text-[#2C1810] px-3.5 py-1.5 rounded-xl border border-amber-300 font-bold text-xs shadow-sm transition-all active:scale-95 text-left"
                >
                  <span className="text-base">📖</span>
                  <div>
                    <span className="block leading-tight font-black text-[10px] uppercase tracking-wider text-brand-900">
                      Libro de Reclamaciones
                    </span>
                    <span className="block text-[9px] text-slate-500 font-normal">
                      Conforme al Código de Protección al Consumidor
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Enlaces Legales y Copyright */}
          <div className="pt-6 mt-6 border-t border-amber-900/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-amber-200/70">
            <p className="footer__copy m-0">
              Dolciangel © {new Date().getFullYear()} · Hecho con amor · Todos los derechos reservados
            </p>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setIsTerminosOpen(true)}
                className="hover:text-white underline transition-colors"
              >
                Términos y Condiciones
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={() => setIsPrivacidadOpen(true)}
                className="hover:text-white underline transition-colors"
              >
                Política de Privacidad
              </button>
              <span>•</span>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('core')}
                  className="hover:text-white text-amber-300/80 transition-colors flex items-center gap-1"
                >
                  <Lock className="w-3 h-3" />
                  <span>Acceso POS</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* FAB WhatsApp Flotante (oculto en móvil cuando hay Sticky Cart o en < md para evitar solapes) */}
      <button 
        type="button"
        className={`fab !hidden md:!flex ${cartCount > 0 ? '!bottom-24' : ''}`} 
        id="fabWa" 
        onClick={handleOpenWhatsApp} 
        aria-label="Pedir por WhatsApp"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" width="26" height="26" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
        <span className="fab__ring"></span>
      </button>

      {/* Carrito Compartido + Sticky Cart Móvil + Upsell + Checkout WhatsApp */}
      <PublicCartOverlay
        productos={productos}
        telefonoWhatsapp={webConfig.telefonoWhatsapp}
        onNotify={showToast}
      />

      {/* Toast ligero de confirmación */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-2xl shadow-xl text-xs font-extrabold border animate-fadeIn ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-500'
              : toast.type === 'warning'
              ? 'bg-amber-100 text-amber-950 border-amber-300'
              : 'bg-[#1E3F2B] text-[#FFFDF8] border-[#DEC07A]/40'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Modales Legales Reutilizables */}
      <LegalModals
        isLibroOpen={isLibroOpen}
        onCloseLibro={() => setIsLibroOpen(false)}
        isTerminosOpen={isTerminosOpen}
        onCloseTerminos={() => setIsTerminosOpen(false)}
        isPrivacidadOpen={isPrivacidadOpen}
        onClosePrivacidad={() => setIsPrivacidadOpen(false)}
      />
    </div>
  );
};

export default LandingPageView;
