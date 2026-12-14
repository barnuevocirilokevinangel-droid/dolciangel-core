import React, { useState, useMemo } from 'react';
import { useApp, SEDES } from '../context/AppContext';
import { 
  db, 
  collections, 
  doc, 
  updateDoc, 
  serverTimestamp, 
  runTransaction,
  writeBatch
} from '../services/firebase';
import { 
  getProductPrice, 
  getProductStock, 
  extractCategories,
  isVisibleInSede
} from '../services/productUtils';
import { ProductImage } from './ProductImage';
import { 
  Package, 
  ArrowUpRight, 
  ArrowDownLeft, 
  AlertTriangle, 
  Plus, 
  Search, 
  Clock, 
  FileText,
  Filter,
  CheckCircle2,
  Crown,
  Trash2,
  Edit3,
  Boxes,
  Store,
  SlidersHorizontal,
  Layers,
  X,
  Save,
  Check,
  AlertCircle,
  Eye,
  EyeOff
} from 'lucide-react';

export const KardexView = () => {
  const { sede, perfil, productos, kardex, adjustProductStock, showToast } = useApp();

  // Selector de Tabs Principal: 'stock' (por defecto) | 'kardex'
  const [inventoryTab, setInventoryTab] = useState('stock');

  // Estado para Tab 1: Stock Actual
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategory, setStockCategory] = useState('todos');
  const [stockStatusFilter, setStockStatusFilter] = useState('todos'); // 'todos', 'agotado_ba', 'agotado_ve', 'con_stock'
  const [posVisibilityFilter, setPosVisibilityFilter] = useState('todos'); // 'todos', 'activos_pos', 'ocultos_pos'
  const [togglingPosId, setTogglingPosId] = useState(null);
  
  // Modal de Ajuste Rápido de Stock
  const [editingStockProd, setEditingStockProd] = useState(null);
  const [quickStockBA, setQuickStockBA] = useState('');
  const [quickStockVE, setQuickStockVE] = useState('');
  const [quickMotivo, setQuickMotivo] = useState('Conteo físico y cuadre de inventario');
  const [isSavingStock, setIsSavingStock] = useState(false);

  // Estado para Tab 2: Movimientos Kardex
  const [activeFilter, setActiveFilter] = useState('TODOS');
  const [searchTerm, setSearchTerm] = useState('');

  // Modales de Kardex
  const [showMermaModal, setShowMermaModal] = useState(false);
  const [selectedProdMerma, setSelectedProdMerma] = useState('');
  const [cantidadMerma, setCantidadMerma] = useState('');
  const [motivoMerma, setMotivoMerma] = useState('Vencimiento');
  const [justificacionMerma, setJustificacionMerma] = useState('');

  const [showIngresoModal, setShowIngresoModal] = useState(false);
  const [selectedProdIngreso, setSelectedProdIngreso] = useState('');
  const [cantidadIngreso, setCantidadIngreso] = useState('');
  const [origenIngreso, setOrigenIngreso] = useState('Producción Interna');
  const [isSubmittingKardex, setIsSubmittingKardex] = useState(false);

  // Edición de Movimiento Kardex (Exclusivo Dueño 👑)
  const [editingKardex, setEditingKardex] = useState(null);
  const [editMotivo, setEditMotivo] = useState('');
  const [editJustificacion, setEditJustificacion] = useState('');
  const [editResponsable, setEditResponsable] = useState('');

  const isDueno = perfil?.isDueno ?? false;
  const stockField = sede ? SEDES[sede].stockKey : 'stock_BA';

  // Categorías extraídas dinámicamente
  const categories = useMemo(() => extractCategories(productos), [productos]);

  // Métricas Consolidadas de Stock (Solo productos con control de stock activo)
  const stockStats = useMemo(() => {
    const controlledProds = (productos || []).filter(p => p && p.controla_stock !== false && p.en_inventario !== false);
    let totalItems = controlledProds.length;
    let totalUnitsBA = 0;
    let totalUnitsVE = 0;
    let agotadosBA = 0;
    let agotadosVE = 0;

    controlledProds.forEach(p => {
      const ba = getProductStock(p, 'BA');
      const ve = getProductStock(p, 'VE');
      totalUnitsBA += ba;
      totalUnitsVE += ve;
      if (ba <= 0) agotadosBA++;
      if (ve <= 0) agotadosVE++;
    });

    return { totalItems, totalUnitsBA, totalUnitsVE, agotadosBA, agotadosVE };
  }, [productos]);

  // Filtrado de productos para la vista "Stock Actual"
  const filteredStockProducts = useMemo(() => {
    return productos.filter(p => {
      // Excluir productos sin control de stock / fuera de vitrina
      if (p.controla_stock === false || p.en_inventario === false) return false;

      const matchSearch = (p.nombre || '').toLowerCase().includes(stockSearch.toLowerCase()) ||
                          (p.categoria || '').toLowerCase().includes(stockSearch.toLowerCase()) ||
                          (p.id || '').toLowerCase().includes(stockSearch.toLowerCase());
      
      const matchCategory = stockCategory === 'todos' || 
                            (p.categoria && p.categoria.toLowerCase() === stockCategory.toLowerCase()) ||
                            p.categoria === stockCategory;

      const ba = getProductStock(p, 'BA');
      const ve = getProductStock(p, 'VE');
      const ownStock = sede === 'VE' ? ve : ba;

      let matchStatus = true;
      if (isDueno) {
        if (stockStatusFilter === 'agotado_ba') {
          matchStatus = ba <= 0;
        } else if (stockStatusFilter === 'agotado_ve') {
          matchStatus = ve <= 0;
        } else if (stockStatusFilter === 'agotado_cualquiera') {
          matchStatus = ba <= 0 || ve <= 0;
        } else if (stockStatusFilter === 'con_stock') {
          matchStatus = ba > 0 && ve > 0;
        }
      } else {
        if (stockStatusFilter === 'con_stock') {
          matchStatus = ownStock > 0;
        } else if (stockStatusFilter === 'agotado') {
          matchStatus = ownStock <= 0;
        }
      }

      const isVisibleBA = isVisibleInSede(p, 'BA');
      const isVisibleVE = isVisibleInSede(p, 'VE');
      const isVisibleOwn = sede === 'VE' ? isVisibleVE : isVisibleBA;
      let matchPos = true;
      if (isDueno) {
        if (posVisibilityFilter === 'activos_ba') {
          matchPos = isVisibleBA;
        } else if (posVisibilityFilter === 'activos_ve') {
          matchPos = isVisibleVE;
        } else if (posVisibilityFilter === 'ocultos_pos') {
          matchPos = !isVisibleBA || !isVisibleVE;
        }
      } else {
        if (posVisibilityFilter === 'activos_pos') {
          matchPos = isVisibleOwn;
        } else if (posVisibilityFilter === 'ocultos_pos') {
          matchPos = !isVisibleOwn;
        }
      }

      return matchSearch && matchCategory && matchStatus && matchPos;
    });
  }, [productos, stockSearch, stockCategory, stockStatusFilter, posVisibilityFilter, isDueno, sede]);

  // Toggle rápido independiente de visibilidad en POS por sede ('BA' | 'VE') — solo Dueño
  const handleToggleVisiblePOS = async (prod, targetSede) => {
    if (!isDueno || !prod?.id || !targetSede) return;
    const toggleKey = `${prod.id}_${targetSede}`;
    if (togglingPosId === toggleKey) return;

    const currentlyVisible = isVisibleInSede(prod, targetSede);
    const nextVisible = !currentlyVisible;
    const field = targetSede === 'VE' ? 'visiblePOS_VE' : 'visiblePOS_BA';
    const sedeLabel = targetSede === 'VE' ? 'Villa España (VE)' : 'Buenos Aires (BA)';

    setTogglingPosId(toggleKey);
    try {
      await updateDoc(doc(db, 'productos', String(prod.id)), {
        [field]: nextVisible,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextVisible
          ? `"${prod.nombre}" visible en POS ${sedeLabel}`
          : `"${prod.nombre}" oculto en POS ${sedeLabel} (stock e historial intactos)`,
        nextVisible ? 'success' : 'info'
      );
    } catch (err) {
      console.error(`Error actualizando ${field}:`, err);
      showToast('No se pudo actualizar visibilidad en POS: ' + (err?.message || 'Error'), 'error');
    } finally {
      setTogglingPosId(null);
    }
  };

  // Filtrado de movimientos Kardex
  const filteredKardex = useMemo(() => {
    return kardex.filter(item => {
      const matchSede = !item.sede || item.sede === sede;
      const matchSearch = (item.productoNombre || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (item.motivo || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (item.justificacion || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchType = activeFilter === 'TODOS' || item.tipo === activeFilter;
      return matchSede && matchSearch && matchType;
    });
  }, [kardex, sede, searchTerm, activeFilter]);

  // 1. Abrir Modal de Ajuste Rápido de Stock
  const handleOpenQuickStock = (prod) => {
    setEditingStockProd(prod);
    setQuickStockBA(getProductStock(prod, 'BA').toString());
    setQuickStockVE(getProductStock(prod, 'VE').toString());
    setQuickMotivo('Conteo físico y cuadre de inventario');
  };

  // 2. Guardar Ajuste Rápido de Stock en Firestore (validado por rol/sede y auditado en Kardex inmutable)
  const handleSaveQuickStock = async (e) => {
    e.preventDefault();
    if (!editingStockProd) return;

    const payload = {
      motivo: quickMotivo.trim() || 'Conteo físico y cuadre de inventario'
    };

    if (isDueno) {
      const valBA = parseInt(quickStockBA, 10);
      const valVE = parseInt(quickStockVE, 10);
      if (isNaN(valBA) || valBA < 0 || isNaN(valVE) || valVE < 0) {
        showToast('Ingresa números válidos (0 o mayores) para ambas sedes', 'error');
        return;
      }
      payload.stockBA = valBA;
      payload.stockVE = valVE;
    } else if (sede === 'VE') {
      const valVE = parseInt(quickStockVE, 10);
      if (isNaN(valVE) || valVE < 0) {
        showToast('Ingresa un número válido (0 o mayor) para Villa España', 'error');
        return;
      }
      payload.stockVE = valVE;
    } else {
      const valBA = parseInt(quickStockBA, 10);
      if (isNaN(valBA) || valBA < 0) {
        showToast('Ingresa un número válido (0 o mayor) para Buenos Aires', 'error');
        return;
      }
      payload.stockBA = valBA;
    }

    setIsSavingStock(true);
    try {
      await adjustProductStock(editingStockProd, payload);
      showToast(`Stock de "${editingStockProd.nombre}" actualizado correctamente`, 'success');
      setEditingStockProd(null);
    } catch (err) {
      console.error('Error al actualizar stock:', err);
      showToast('Error al actualizar stock: ' + err.message, 'error');
    } finally {
      setIsSavingStock(false);
    }
  };

  // 3. Registrar Merma / Pérdida con Transacción Atómica (no permite stock negativo)
  const handleRegistrarMerma = async (e) => {
    e.preventDefault();
    if (isSubmittingKardex) return;
    if (!selectedProdMerma) {
      showToast('Selecciona un producto para la merma', 'error');
      return;
    }
    const cant = parseInt(cantidadMerma, 10);
    if (isNaN(cant) || cant <= 0) {
      showToast('Ingresa una cantidad válida mayor a 0', 'error');
      return;
    }
    if (!justificacionMerma.trim()) {
      showToast('La justificación de la merma es obligatoria', 'error');
      return;
    }

    const prod = productos.find(p => p.id === selectedProdMerma);
    if (!prod) return;

    setIsSubmittingKardex(true);
    try {
      const kardexId = `K-MERMA-${Date.now()}`;
      const kardexRef = doc(db, 'kardex', kardexId);
      const prodRef = doc(db, 'productos', String(prod.id));
      const nestedKey = sede === 'BA' ? 'stock.buenosAires' : 'stock.villaEspana';

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(prodRef);
        const currentStock = snap.exists() ? getProductStock({ id: snap.id, ...snap.data() }, sede) : 0;
        const deltaAplicado = Math.min(cant, currentStock);
        const newStock = Math.max(0, currentStock - deltaAplicado);

        tx.set(kardexRef, {
          id: kardexId,
          fecha: new Date().toISOString(),
          timestamp: serverTimestamp(),
          sede,
          tipo: 'RETIRO_STOCK',
          subtipo: 'MERMA',
          productoId: prod.id,
          productoNombre: prod.nombre,
          stockAntes: currentStock,
          stockDespues: newStock,
          diferencia: -deltaAplicado,
          cantidad: -deltaAplicado,
          motivo: motivoMerma,
          justificacion: justificacionMerma.trim(),
          operadorNombre: perfil?.nombre || 'Colaborador',
          operadorRol: perfil?.rol || 'Colaborador',
          responsable: perfil?.nombre || 'Colaborador',
          origen: 'Registro Manual de Pérdida'
        });

        if (snap.exists()) {
          tx.update(prodRef, {
            [stockField]: newStock,
            [nestedKey]: newStock,
            updatedAt: serverTimestamp()
          });
        }
      });

      showToast(`Merma registrada: -${cant} ${prod.nombre}`, 'warning');
      setShowMermaModal(false);
      setCantidadMerma('');
      setJustificacionMerma('');
      setSelectedProdMerma('');
    } catch (err) {
      console.error('Error al registrar merma:', err);
      showToast('Error al registrar la merma: ' + err.message, 'error');
    } finally {
      setIsSubmittingKardex(false);
    }
  };

  // 4. Registrar Ingreso de Mercadería (Transacción Atómica)
  const handleRegistrarIngreso = async (e) => {
    e.preventDefault();
    if (isSubmittingKardex) return;
    if (!selectedProdIngreso) {
      showToast('Selecciona un producto', 'error');
      return;
    }
    const cant = parseInt(cantidadIngreso, 10);
    if (isNaN(cant) || cant <= 0) {
      showToast('Ingresa una cantidad válida mayor a 0', 'error');
      return;
    }

    const prod = productos.find(p => p.id === selectedProdIngreso);
    if (!prod) return;

    setIsSubmittingKardex(true);
    try {
      const kardexId = `K-INGRESO-${Date.now()}`;
      const kardexRef = doc(db, 'kardex', kardexId);
      const prodRef = doc(db, 'productos', String(prod.id));
      const nestedKey = sede === 'BA' ? 'stock.buenosAires' : 'stock.villaEspana';

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(prodRef);
        const currentStock = snap.exists() ? getProductStock({ id: snap.id, ...snap.data() }, sede) : 0;
        const newStock = currentStock + cant;

        tx.set(kardexRef, {
          id: kardexId,
          fecha: new Date().toISOString(),
          timestamp: serverTimestamp(),
          sede,
          tipo: 'INGRESO_STOCK',
          subtipo: 'INGRESO',
          productoId: prod.id,
          productoNombre: prod.nombre,
          stockAntes: currentStock,
          stockDespues: newStock,
          diferencia: cant,
          cantidad: cant,
          motivo: `Ingreso: ${origenIngreso}`,
          justificacion: `Abastecimiento desde ${origenIngreso}`,
          operadorNombre: perfil?.nombre || 'Colaborador',
          operadorRol: perfil?.rol || 'Colaborador',
          responsable: perfil?.nombre || 'Colaborador',
          origen: origenIngreso
        });

        if (snap.exists()) {
          tx.update(prodRef, {
            [stockField]: newStock,
            [nestedKey]: newStock,
            disponible: true,
            updatedAt: serverTimestamp()
          });
        }
      });

      showToast(`Stock ingresado: +${cant} ${prod.nombre}`, 'success');
      setShowIngresoModal(false);
      setCantidadIngreso('');
      setSelectedProdIngreso('');
    } catch (err) {
      console.error('Error al ingresar mercadería:', err);
      showToast('Error al ingresar mercadería: ' + err.message, 'error');
    } finally {
      setIsSubmittingKardex(false);
    }
  };

  // 5. Anular Movimiento de Kardex (Exclusivo Dueño 👑 - Transacción Atómica)
  const handleAnularKardex = async (item) => {
    if (!isDueno || isSubmittingKardex) return;
    const confirmMsg = `¿Deseas ANULAR este movimiento de kardex?\n\n` +
      `Producto: ${item.productoNombre}\n` +
      `Cantidad: ${item.cantidad > 0 ? '+' : ''}${item.cantidad}\n` +
      `Tipo: ${item.tipo}\n\n` +
      `✓ Se revertirá el stock de este producto en el inventario.`;

    if (!window.confirm(confirmMsg)) return;

    setIsSubmittingKardex(true);
    try {
      const targetSede = item.sede === 'VE' ? 'VE' : 'BA';
      const targetField = targetSede === 'VE' ? 'stock_VE' : 'stock_BA';
      const nestedKey = targetSede === 'VE' ? 'stock.villaEspana' : 'stock.buenosAires';
      const kRef = doc(db, 'kardex', String(item.id));

      await runTransaction(db, async (tx) => {
        let prodSnap = null;
        let prodRef = null;
        if (item.productoId) {
          prodRef = doc(db, 'productos', String(item.productoId));
          prodSnap = await tx.get(prodRef);
        }

        if (prodRef && prodSnap?.exists()) {
          const curr = getProductStock({ id: prodSnap.id, ...prodSnap.data() }, targetSede);
          const reverted = Math.max(0, curr - Number(item.cantidad || 0));
          tx.update(prodRef, {
            [targetField]: reverted,
            [nestedKey]: reverted,
            updatedAt: serverTimestamp()
          });
        }
        tx.delete(kRef);
      });

      showToast(`Movimiento anulado y stock revertido correctamente`, 'success');
    } catch (err) {
      console.error('Error al anular kardex:', err);
      showToast('Error al anular movimiento: ' + err.message, 'error');
    } finally {
      setIsSubmittingKardex(false);
    }
  };

  // 6. Editar Movimiento (Exclusivo Dueño 👑)
  const handleOpenEditKardex = (item) => {
    setEditingKardex(item);
    setEditMotivo(item.motivo || '');
    setEditJustificacion(item.justificacion || '');
    setEditResponsable(item.responsable || perfil.nombre);
  };

  const handleSaveEditKardex = async (e) => {
    e.preventDefault();
    if (!editingKardex || !isDueno) return;

    try {
      const kRef = doc(collections.kardex, editingKardex.id);
      await updateDoc(kRef, {
        motivo: editMotivo.trim(),
        justificacion: editJustificacion.trim(),
        responsable: editResponsable.trim(),
        editadoPor: perfil.nombre,
        fechaEdicion: new Date().toISOString(),
        updatedAt: serverTimestamp()
      });

      showToast('Movimiento de Kardex actualizado');
      setEditingKardex(null);
    } catch (err) {
      console.error('Error al editar kardex:', err);
      showToast('Error al editar: ' + err.message, 'error');
    }
  };

  return (
    <div className="pb-28 max-w-7xl mx-auto px-4 pt-4">
      {/* Banner Superior Principal */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 rounded-3xl p-6 text-white shadow-xl mb-6 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur flex items-center justify-center text-2xl shadow-inner border border-white/10">
              📦
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-pink-300 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/20">
                  Gestión Integral de Inventarios
                </span>
                {isDueno && (
                  <span className="text-[10px] font-extrabold bg-gold-400 text-slate-950 px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                    <Crown className="w-3 h-3" />
                    <span>Modo Dueño</span>
                  </span>
                )}
              </div>
              <h2 className="text-xl md:text-2xl font-serif font-bold mt-1">
                Control de Stock & Kardex Multisede
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Sede Activa en POS: <span className="font-bold text-gold-300">{SEDES[sede]?.nombre}</span> • Sincronización en tiempo real
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowMermaModal(true)}
              className="px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs border border-rose-500/30 transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
            >
              <AlertTriangle className="w-4 h-4 text-rose-200" />
              <span>- Registrar Merma</span>
            </button>
            <button
              onClick={() => setShowIngresoModal(true)}
              className="px-4 py-2.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 font-extrabold text-xs shadow-md transition-all active:scale-95 flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>+ Ingreso Stock</span>
            </button>
          </div>
        </div>
      </div>

      {/* SELECTOR DE VISTAS PRINCIPALES (TABS) */}
      <div className="flex items-center gap-2 bg-slate-200/90 p-1.5 rounded-2xl mb-6 shadow-inner max-w-md">
        <button
          onClick={() => setInventoryTab('stock')}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 ${
            inventoryTab === 'stock'
              ? 'bg-white text-slate-900 shadow-md scale-[1.02]'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Boxes className="w-4 h-4 text-brand-700" />
          <span>Stock Actual ({stockStats.totalItems})</span>
        </button>

        <button
          onClick={() => setInventoryTab('kardex')}
          className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 ${
            inventoryTab === 'kardex'
              ? 'bg-white text-slate-900 shadow-md scale-[1.02]'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Clock className="w-4 h-4 text-brand-700" />
          <span>Movimientos Kardex ({kardex.length})</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: STOCK ACTUAL CONSOLIDADO POR SEDES                     */}
      {/* ============================================================== */}
      {inventoryTab === 'stock' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Tarjetas KPI de Resumen de Inventario (Aisladas por sede para empleados) */}
          <div className={`grid gap-3 ${isDueno ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'}`}>
            <div className="bg-white p-4 rounded-2xl border border-pink-100 shadow-sm">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Catálogo</span>
              <span className="text-xl font-extrabold text-slate-800 mt-1 block">{stockStats.totalItems} ítems</span>
            </div>

            {(isDueno || sede === 'BA') && (
              <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-sm">
                <span className="text-[10px] font-bold text-emerald-600 uppercase block">Stock Buenos Aires</span>
                <span className="text-xl font-extrabold text-emerald-700 mt-1 block">{stockStats.totalUnitsBA} unids</span>
              </div>
            )}

            {(isDueno || sede === 'VE') && (
              <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-sm">
                <span className="text-[10px] font-bold text-blue-600 uppercase block">Stock Villa España</span>
                <span className="text-xl font-extrabold text-blue-700 mt-1 block">{stockStats.totalUnitsVE} unids</span>
              </div>
            )}

            {(isDueno || sede === 'BA') && (
              <div className="bg-white p-4 rounded-2xl border border-rose-100 shadow-sm">
                <span className="text-[10px] font-bold text-rose-500 uppercase block">Agotados B. Aires</span>
                <span className={`text-xl font-extrabold mt-1 block ${stockStats.agotadosBA > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                  {stockStats.agotadosBA} prods
                </span>
              </div>
            )}

            {(isDueno || sede === 'VE') && (
              <div className="bg-white p-4 rounded-2xl border border-rose-100 shadow-sm">
                <span className="text-[10px] font-bold text-rose-500 uppercase block">Agotados V. España</span>
                <span className={`text-xl font-extrabold mt-1 block ${stockStats.agotadosVE > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                  {stockStats.agotadosVE} prods
                </span>
              </div>
            )}
          </div>

          {/* Barra de Filtros y Búsqueda para Stock Actual */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-pink-100 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Buscar producto por nombre o código..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:border-brand-500 focus:bg-white"
                />
              </div>

              {/* Filtro rápido por estado de stock (Aislado por sede para empleados) */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar w-full sm:w-auto">
                {(isDueno
                  ? [
                      { id: 'todos', label: 'Todos' },
                      { id: 'con_stock', label: 'Con Stock en Ambas' },
                      { id: 'agotado_ba', label: 'Agotados en BA' },
                      { id: 'agotado_ve', label: 'Agotados en VE' },
                    ]
                  : [
                      { id: 'todos', label: 'Todos' },
                      { id: 'con_stock', label: 'Con Stock' },
                      { id: 'agotado', label: 'Agotados' },
                    ]
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStockStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                      stockStatusFilter === f.id
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filtro rápido por visibilidad en POS por sede */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 whitespace-nowrap">
                Visibilidad POS:
              </span>
              {(isDueno
                ? [
                    { id: 'todos', label: 'Todos' },
                    { id: 'activos_ba', label: 'Activos en BA' },
                    { id: 'activos_ve', label: 'Activos en VE' },
                    { id: 'ocultos_pos', label: 'Ocultos' },
                  ]
                : [
                    { id: 'todos', label: 'Todos' },
                    { id: 'activos_pos', label: 'Activos en POS' },
                    { id: 'ocultos_pos', label: 'Ocultos' },
                  ]
              ).map((pf) => (
                <button
                  key={pf.id}
                  type="button"
                  onClick={() => setPosVisibilityFilter(pf.id)}
                  className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1 ${
                    posVisibilityFilter === pf.id
                      ? pf.id === 'ocultos_pos'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {(pf.id === 'activos_ba' || pf.id === 'activos_ve' || pf.id === 'activos_pos') && <Eye className="w-3 h-3" />}
                  {pf.id === 'ocultos_pos' && <EyeOff className="w-3 h-3" />}
                  <span>{pf.label}</span>
                </button>
              ))}
            </div>

            {/* Categorías dinámicas */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
              <button
                onClick={() => setStockCategory('todos')}
                className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                  stockCategory === 'todos'
                    ? 'bg-brand-700 text-white'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                Todas las Categorías
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id || cat.label}
                  onClick={() => setStockCategory(cat.id || cat.label)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    stockCategory === (cat.id || cat.label)
                      ? 'bg-brand-700 text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <span>{cat.icon || '🍰'}</span>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* TABLA PRINCIPAL DE STOCK CONSOLIDADO */}
          <div className="bg-white rounded-2xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Boxes className="w-4 h-4 text-brand-700" />
                <span>Inventario Físico Actual ({filteredStockProducts.length} productos)</span>
              </h3>
              <span className="text-xs text-slate-500 hidden sm:inline">
                {isDueno
                  ? 'Sedes: Buenos Aires (BA) • Villa España (VE)'
                  : `Sede asignada: ${sede === 'VE' ? 'Villa España (VE)' : 'Buenos Aires (BA)'}`}
              </span>
            </div>

            {/* VISTA MÓVIL (< md): LISTA DE TARJETAS APILADAS */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredStockProducts.length === 0 ? (
                <div className="p-10 text-center text-slate-400">
                  <Package className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-sm">No se encontraron productos</p>
                </div>
              ) : (
                filteredStockProducts.map((prod) => {
                  const stockBA = getProductStock(prod, 'BA');
                  const stockVE = getProductStock(prod, 'VE');
                  const precioBA = getProductPrice(prod, 'BA');
                  const precioVE = getProductPrice(prod, 'VE');
                  const isVisibleBA = isVisibleInSede(prod, 'BA');
                  const isVisibleVE = isVisibleInSede(prod, 'VE');
                  const isVisibleOwn = sede === 'VE' ? isVisibleVE : isVisibleBA;
                  const hiddenCard = isDueno ? (!isVisibleBA && !isVisibleVE) : !isVisibleOwn;
                  const isTogglingBA = togglingPosId === `${prod.id}_BA`;
                  const isTogglingVE = togglingPosId === `${prod.id}_VE`;

                  return (
                    <div key={prod.id} className={`p-3.5 space-y-2.5 transition-opacity ${hiddenCard ? 'opacity-65 bg-slate-50/80' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-sm text-slate-900 leading-tight">
                              {prod.nombre}
                            </span>
                            {isDueno ? (
                              !isVisibleBA && !isVisibleVE ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase">
                                  <EyeOff className="w-2.5 h-2.5" />
                                  Oculto BA/VE
                                </span>
                              ) : (!isVisibleBA || !isVisibleVE) && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-black uppercase">
                                  <EyeOff className="w-2.5 h-2.5" />
                                  {!isVisibleBA ? 'Oculto BA' : 'Oculto VE'}
                                </span>
                              )
                            ) : !isVisibleOwn && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase">
                                <EyeOff className="w-2.5 h-2.5" />
                                Oculto en POS
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 font-semibold block mt-0.5">
                            {isDueno
                              ? `${prod.categoria || 'General'} • BA: S/ ${precioBA.toFixed(2)} | VE: S/ ${precioVE.toFixed(2)}`
                              : `${prod.categoria || 'General'} • S/ ${(sede === 'VE' ? precioVE : precioBA).toFixed(2)}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isDueno ? (
                            <>
                              <button
                                type="button"
                                disabled={isTogglingBA}
                                onClick={() => handleToggleVisiblePOS(prod, 'BA')}
                                title={isVisibleBA ? 'Ocultar en POS Buenos Aires' : 'Mostrar en POS Buenos Aires'}
                                className={`px-2 py-2 rounded-xl border font-extrabold text-[11px] flex items-center gap-1 transition-all active:scale-95 disabled:opacity-50 ${
                                  isVisibleBA
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-slate-100 text-slate-400 border-slate-200 hover:bg-slate-200'
                                }`}
                              >
                                {isVisibleBA ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                <span>BA</span>
                              </button>
                              <button
                                type="button"
                                disabled={isTogglingVE}
                                onClick={() => handleToggleVisiblePOS(prod, 'VE')}
                                title={isVisibleVE ? 'Ocultar en POS Villa España' : 'Mostrar en POS Villa España'}
                                className={`px-2 py-2 rounded-xl border font-extrabold text-[11px] flex items-center gap-1 transition-all active:scale-95 disabled:opacity-50 ${
                                  isVisibleVE
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-slate-100 text-slate-400 border-slate-200 hover:bg-slate-200'
                                }`}
                              >
                                {isVisibleVE ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                <span>VE</span>
                              </button>
                            </>
                          ) : (
                            <span
                              className={`px-2 py-2 rounded-xl border font-extrabold text-[11px] flex items-center gap-1 ${
                                isVisibleOwn
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-400 border-slate-200'
                              }`}
                            >
                              {isVisibleOwn ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                              <span>{sede}</span>
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenQuickStock(prod)}
                            className="px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-brand-700 text-white font-bold text-xs flex items-center gap-1 active:scale-95"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-gold-400" />
                            <span>Ajustar</span>
                          </button>
                        </div>
                      </div>

                      <div className={`grid gap-2 ${isDueno ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        {(isDueno || sede === 'BA') && (
                          <div
                            className={`p-2 rounded-xl border flex items-center justify-between text-xs font-extrabold ${
                              stockBA > 0
                                ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            <span>🏔️ B. Aires:</span>
                            <span>{stockBA > 0 ? `${stockBA} un.` : 'AGOTADO (0)'}</span>
                          </div>
                        )}
                        {(isDueno || sede === 'VE') && (
                          <div
                            className={`p-2 rounded-xl border flex items-center justify-between text-xs font-extrabold ${
                              stockVE > 0
                                ? 'bg-blue-50/70 text-blue-800 border-blue-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            <span>🏖️ V. España:</span>
                            <span>{stockVE > 0 ? `${stockVE} un.` : 'AGOTADO (0)'}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* VISTA TABLET/ESCRITORIO (md:): TABLA COMPLETA (Aislada por sede para empleados) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Producto</th>
                    <th className="py-3 px-4">Categoría</th>
                    {(isDueno || sede === 'BA') && (
                      <th className="py-3 px-4 text-center">Stock Buenos Aires</th>
                    )}
                    {(isDueno || sede === 'VE') && (
                      <th className="py-3 px-4 text-center">Stock Villa España</th>
                    )}
                    <th className="py-3 px-4 text-center">
                      {isDueno ? 'Precio BA / VE' : `Precio (${sede})`}
                    </th>
                    <th className="py-3 px-4 text-center">Visible en POS</th>
                    <th className="py-3 px-4 text-center">Ajuste Rápido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStockProducts.length === 0 ? (
                    <tr>
                      <td colSpan={isDueno ? 7 : 6} className="py-12 text-center text-slate-400">
                        <Package className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                        <p className="font-semibold text-sm">No se encontraron productos</p>
                        <p className="text-xs text-slate-400 mt-1">Prueba cambiando los filtros de búsqueda o categoría</p>
                      </td>
                    </tr>
                  ) : (
                    filteredStockProducts.map((prod) => {
                      const stockBA = getProductStock(prod, 'BA');
                      const stockVE = getProductStock(prod, 'VE');
                      const precioBA = getProductPrice(prod, 'BA');
                      const precioVE = getProductPrice(prod, 'VE');
                      const isVisibleBA = isVisibleInSede(prod, 'BA');
                      const isVisibleVE = isVisibleInSede(prod, 'VE');
                      const isVisibleOwn = sede === 'VE' ? isVisibleVE : isVisibleBA;
                      const hiddenRow = isDueno ? (!isVisibleBA && !isVisibleVE) : !isVisibleOwn;
                      const isTogglingBA = togglingPosId === `${prod.id}_BA`;
                      const isTogglingVE = togglingPosId === `${prod.id}_VE`;

                      return (
                        <tr key={prod.id} className={`transition-all ${hiddenRow ? 'opacity-60 bg-slate-50/70' : 'hover:bg-pink-50/20'}`}>
                          {/* 1. Imagen y Nombre del producto */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200 shadow-sm">
                                <ProductImage 
                                  src={prod.foto_url || prod.imagen || prod.image || prod.url || prod.fotoUrl || prod.imagenUrl || prod.imagen_url || prod.foto || prod.img} 
                                  alt={prod.nombre} 
                                  categoria={prod.categoria} 
                                  objectFit="object-cover"
                                />
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-slate-900 text-sm leading-tight">
                                    {prod.nombre}
                                  </span>
                                  {isDueno ? (
                                    !isVisibleBA && !isVisibleVE ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase">
                                        <EyeOff className="w-2.5 h-2.5" />
                                        Oculto BA/VE
                                      </span>
                                    ) : (!isVisibleBA || !isVisibleVE) && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-black uppercase">
                                        <EyeOff className="w-2.5 h-2.5" />
                                        {!isVisibleBA ? 'Oculto BA' : 'Oculto VE'}
                                      </span>
                                    )
                                  ) : !isVisibleOwn && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase">
                                      <EyeOff className="w-2.5 h-2.5" />
                                      Oculto en POS
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                                  ID: {prod.id}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* 2. Categoría */}
                          <td className="py-3 px-4">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                              {prod.categoria || 'Sin categoría'}
                            </span>
                          </td>

                          {/* 3. Stock Buenos Aires (solo Dueño o empleado BA) */}
                          {(isDueno || sede === 'BA') && (
                            <td className="py-3 px-4 text-center">
                              {stockBA > 0 ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black shadow-xs">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                  {stockBA} unids
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-black shadow-xs">
                                  ⚠️ AGOTADO (0)
                                </span>
                              )}
                            </td>
                          )}

                          {/* 4. Stock Villa España (solo Dueño o empleado VE) */}
                          {(isDueno || sede === 'VE') && (
                            <td className="py-3 px-4 text-center">
                              {stockVE > 0 ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black shadow-xs">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                  {stockVE} unids
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-black shadow-xs">
                                  ⚠️ AGOTADO (0)
                                </span>
                              )}
                            </td>
                          )}

                          {/* 5. Precios (ambos para Dueño, solo su sede para empleado) */}
                          <td className="py-3 px-4 text-center">
                            {isDueno ? (
                              <div className="text-xs">
                                <span className="font-bold text-slate-800 block">
                                  BA: S/ {precioBA.toFixed(2)}
                                </span>
                                <span className="text-slate-500 font-medium block text-[11px]">
                                  VE: S/ {precioVE.toFixed(2)}
                                </span>
                              </div>
                            ) : (
                              <span className="font-bold text-slate-800 text-xs">
                                S/ {(sede === 'VE' ? precioVE : precioBA).toFixed(2)}
                              </span>
                            )}
                          </td>

                          {/* 6. Visibilidad en POS (toggles BA/VE para Dueño, estado solo lectura para empleado) */}
                          <td className="py-3 px-4 text-center">
                            {isDueno ? (
                              <div className="inline-flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isTogglingBA}
                                  onClick={() => handleToggleVisiblePOS(prod, 'BA')}
                                  title={isVisibleBA ? 'Ocultar en POS Buenos Aires' : 'Mostrar en POS Buenos Aires'}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-extrabold transition-all active:scale-95 disabled:opacity-50 ${
                                    isVisibleBA
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                      : 'bg-slate-100 text-slate-400 border-slate-200 hover:bg-slate-200'
                                  }`}
                                >
                                  {isVisibleBA ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                  <span>BA</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isTogglingVE}
                                  onClick={() => handleToggleVisiblePOS(prod, 'VE')}
                                  title={isVisibleVE ? 'Ocultar en POS Villa España' : 'Mostrar en POS Villa España'}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-extrabold transition-all active:scale-95 disabled:opacity-50 ${
                                    isVisibleVE
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                      : 'bg-slate-100 text-slate-400 border-slate-200 hover:bg-slate-200'
                                  }`}
                                >
                                  {isVisibleVE ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                  <span>VE</span>
                                </button>
                              </div>
                            ) : (
                              <span
                                title="Solo el Dueño puede cambiar la visibilidad en POS"
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-extrabold ${
                                  isVisibleOwn
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-400 border-slate-200'
                                }`}
                              >
                                {isVisibleOwn ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                <span>{isVisibleOwn ? `Activo (${sede})` : `Oculto (${sede})`}</span>
                              </span>
                            )}
                          </td>

                          {/* 7. Botón de Ajuste Rápido de Stock Directo */}
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => handleOpenQuickStock(prod)}
                              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 mx-auto active:scale-95"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-gold-400" />
                              <span>Ajustar Stock</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: MOVIMIENTOS KARDEX (HISTORIAL CRONOLÓGICO)             */}
      {/* ============================================================== */}
      {inventoryTab === 'kardex' && (
        <div className="space-y-5 animate-fadeIn">
          {/* Controles de Filtros y Búsqueda de Kardex */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-pink-100">
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por producto, motivo o justificación..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:border-brand-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar w-full sm:w-auto">
                {[
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'VENTA', label: 'Ventas POS' },
                  { id: 'INGRESO', label: 'Ingresos' },
                  { id: 'MERMA', label: 'Mermas' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setActiveFilter(f.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                      activeFilter === f.id
                        ? 'bg-brand-700 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tabla Cronológica de Kardex */}
          <div className="bg-white rounded-2xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-brand-700" />
                <span>Movimientos Registrados ({filteredKardex.length})</span>
              </h3>
              <span className="text-xs text-slate-500">
                Historial cronológico en tiempo real
              </span>
            </div>

            {/* VISTA MÓVIL (< md): CARD LIST DE MOVIMIENTOS KARDEX */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredKardex.length === 0 ? (
                <div className="p-10 text-center text-slate-400">
                  <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-sm">No hay movimientos registrados</p>
                </div>
              ) : (
                filteredKardex.map((item) => {
                  const isIngreso = item.tipo === 'INGRESO' || (item.cantidad > 0 && item.tipo !== 'MERMA');
                  const isMerma = item.tipo === 'MERMA';

                  return (
                    <div key={item.id} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            isIngreso
                              ? 'bg-emerald-100 text-emerald-800'
                              : isMerma
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {item.tipo}
                        </span>
                        <span className="text-[11px] text-slate-400 font-semibold">
                          {new Date(item.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}{' '}
                          {new Date(item.fecha).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-sm text-slate-900">{item.productoNombre}</span>
                        <span
                          className={`font-mono font-black text-base ${
                            isIngreso ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {item.cantidad > 0 ? `+${item.cantidad}` : item.cantidad}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">
                          {item.motivo || 'Sin motivo'} {item.justificacion ? `("${item.justificacion}")` : ''}
                        </span>
                        <span className="shrink-0 font-semibold">{item.responsable || 'Sistema'}</span>
                      </div>

                      {isDueno && (
                        <div className="flex justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditKardex(item)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAnularKardex(item)}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold text-[11px] flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Revertir</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* VISTA TABLET/ESCRITORIO (md:): TABLA COMPLETA */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Fecha / Hora</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Producto</th>
                    <th className="py-3 px-4 text-center">Cantidad</th>
                    <th className="py-3 px-4">Motivo / Justificación</th>
                    <th className="py-3 px-4">Responsable</th>
                    {isDueno && <th className="py-3 px-4 text-center">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredKardex.length === 0 ? (
                    <tr>
                      <td colSpan={isDueno ? 7 : 6} className="py-12 text-center text-slate-400">
                        <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                        <p className="font-semibold text-sm">No hay movimientos registrados</p>
                        <p className="text-xs text-slate-400 mt-1">Los ingresos, ventas y mermas aparecerán aquí</p>
                      </td>
                    </tr>
                  ) : (
                    filteredKardex.map((item) => {
                      const isIngreso = item.tipo === 'INGRESO' || (item.cantidad > 0 && item.tipo !== 'MERMA');
                      const isMerma = item.tipo === 'MERMA';

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            <span className="font-bold text-slate-700 block">
                              {new Date(item.fecha).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(item.fecha).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              isIngreso 
                                ? 'bg-emerald-100 text-emerald-800' 
                                : isMerma 
                                ? 'bg-rose-100 text-rose-800' 
                                : 'bg-blue-100 text-blue-800'
                            }`}>
                              {item.tipo}
                            </span>
                          </td>

                          <td className="py-3 px-4 font-bold text-slate-800">
                            {item.productoNombre}
                          </td>

                          <td className="py-3 px-4 text-center">
                            <span className={`font-mono font-bold text-sm ${
                              isIngreso 
                                ? 'text-emerald-600' 
                                : 'text-rose-600'
                            }`}>
                              {item.cantidad > 0 ? `+${item.cantidad}` : item.cantidad}
                            </span>
                          </td>

                          <td className="py-3 px-4 max-w-xs">
                            <span className="font-medium text-slate-700 block">
                              {item.motivo || 'Sin motivo registrado'}
                            </span>
                            {item.justificacion && (
                              <span className="text-[11px] text-slate-500 block italic mt-0.5">
                                "{item.justificacion}"
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-slate-600">
                            {item.responsable || 'Sistema'}
                          </td>

                          {/* BITÁCORA INMUTABLE */}
                          {isDueno && (
                            <td className="py-3 px-4 text-center">
                              <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-500 border border-slate-200">
                                🔒 Inmutable
                              </span>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: AJUSTE RÁPIDO DE STOCK DIRECTO (92dvh en móvil)         */}
      {/* ============================================================== */}
      {editingStockProd && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl shadow-2xl border border-pink-100 flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-pink-600 bg-pink-50 px-2 py-0.5 rounded-md">
                  {editingStockProd.categoria || 'Producto'}
                </span>
                <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 mt-0.5 leading-tight">
                  {editingStockProd.nombre}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingStockProd(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickStock} className="flex-1 flex flex-col justify-between overflow-y-auto text-xs">
              <div className="p-4 sm:p-5 space-y-4">
                <div className={`grid gap-3 ${isDueno ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {(isDueno || sede === 'BA') && (
                    <div className="bg-emerald-50/50 p-3 rounded-2xl border border-emerald-200">
                      <label className="font-bold text-emerald-800 block mb-1">
                        Stock Buenos Aires *
                      </label>
                      <span className="text-[10px] text-emerald-600 block mb-1.5 font-medium">
                        Actual: {getProductStock(editingStockProd, 'BA')} unids
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={quickStockBA}
                        onChange={(e) => setQuickStockBA(e.target.value)}
                        required
                        className="w-full px-3 py-2.5 rounded-xl border border-emerald-300 font-black text-base text-emerald-900 bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  {(isDueno || sede === 'VE') && (
                    <div className="bg-blue-50/50 p-3 rounded-2xl border border-blue-200">
                      <label className="font-bold text-blue-800 block mb-1">
                        Stock Villa España *
                      </label>
                      <span className="text-[10px] text-blue-600 block mb-1.5 font-medium">
                        Actual: {getProductStock(editingStockProd, 'VE')} unids
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={quickStockVE}
                        onChange={(e) => setQuickStockVE(e.target.value)}
                        required
                        className="w-full px-3 py-2.5 rounded-xl border border-blue-300 font-black text-base text-blue-900 bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Motivo / Justificación *</label>
                  <input
                    type="text"
                    value={quickMotivo}
                    onChange={(e) => setQuickMotivo(e.target.value)}
                    placeholder="Ej. Conteo físico y cuadre de inventario"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-slate-100 flex gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSavingStock}
                  onClick={() => setEditingStockProd(null)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingStock}
                  className="flex-1 py-3 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-extrabold shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingStock ? 'Guardando...' : 'Confirmar Ajuste'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR MOVIMIENTO KARDEX (92dvh en móvil) */}
      {editingKardex && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl shadow-2xl border border-pink-100 flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-amber-100 text-amber-800">
                  <Crown className="w-5 h-5" />
                </span>
                <h3 className="font-serif font-bold text-lg text-slate-900">
                  Modificar Registro de Kardex
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingKardex(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditKardex} className="flex-1 flex flex-col justify-between overflow-y-auto text-xs">
              <div className="p-4 sm:p-5 space-y-3.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Producto</label>
                  <input
                    type="text"
                    disabled
                    value={editingKardex.productoNombre}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-600 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Motivo *</label>
                  <input
                    type="text"
                    value={editMotivo}
                    onChange={(e) => setEditMotivo(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-semibold text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Justificación Detallada</label>
                  <textarea
                    value={editJustificacion}
                    onChange={(e) => setEditJustificacion(e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Responsable</label>
                  <input
                    type="text"
                    value={editResponsable}
                    onChange={(e) => setEditResponsable(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-slate-100 flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingKardex(null)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-extrabold shadow-md"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR MERMA / PÉRDIDA (92dvh en móvil) */}
      {showMermaModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl shadow-2xl border border-pink-100 flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-serif font-bold text-lg text-slate-900">
                  ⚠️ Registrar Merma / Baja
                </h3>
                <p className="text-xs text-slate-500">Sede: {SEDES[sede]?.nombre}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMermaModal(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegistrarMerma} className="flex-1 flex flex-col justify-between overflow-y-auto">
              <div className="p-4 sm:p-5 space-y-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Producto a dar de baja *
                  </label>
                  <select
                    value={selectedProdMerma}
                    onChange={(e) => setSelectedProdMerma(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold bg-white"
                  >
                    <option value="">-- Selecciona el producto --</option>
                    {productos
                      .filter((p) => p.controla_stock !== false && p.en_inventario !== false)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre} (Stock actual: {getProductStock(p, sede)})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Cantidad *</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={cantidadMerma}
                      onChange={(e) => setCantidadMerma(e.target.value)}
                      placeholder="Ej. 2"
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Motivo *</label>
                    <select
                      value={motivoMerma}
                      onChange={(e) => setMotivoMerma(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold bg-white"
                    >
                      <option value="Vencimiento">Vencimiento</option>
                      <option value="Daño / Caída">Daño / Caída</option>
                      <option value="Falla de Refrigeración">Falla de frío</option>
                      <option value="Consumo de Personal">Consumo personal</option>
                      <option value="Muestra Comercial">Degustación / Muestra</option>
                      <option value="Error de Producción">Error producción</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Justificación Detallada *
                  </label>
                  <textarea
                    value={justificacionMerma}
                    onChange={(e) => setJustificacionMerma(e.target.value)}
                    placeholder="Explica qué ocurrió con el producto..."
                    required
                    rows={2}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-medium"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-slate-100 flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMermaModal(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow-md"
                >
                  Confirmar Merma
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR INGRESO DE STOCK (92dvh en móvil) */}
      {showIngresoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl shadow-2xl border border-pink-100 flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-serif font-bold text-lg text-slate-900">
                  📥 Ingreso de Mercadería
                </h3>
                <p className="text-xs text-slate-500">Sede: {SEDES[sede]?.nombre}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIngresoModal(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegistrarIngreso} className="flex-1 flex flex-col justify-between overflow-y-auto">
              <div className="p-4 sm:p-5 space-y-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Producto a ingresar *
                  </label>
                  <select
                    value={selectedProdIngreso}
                    onChange={(e) => setSelectedProdIngreso(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold bg-white"
                  >
                    <option value="">-- Selecciona el producto --</option>
                    {productos
                      .filter((p) => p.controla_stock !== false && p.en_inventario !== false)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre} (Stock actual: {getProductStock(p, sede)})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Cantidad a sumar *
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={cantidadIngreso}
                      onChange={(e) => setCantidadIngreso(e.target.value)}
                      placeholder="Ej. 10"
                      required
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Origen / Lote
                    </label>
                    <select
                      value={origenIngreso}
                      onChange={(e) => setOrigenIngreso(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold bg-white"
                    >
                      <option value="Producción Interna">Taller / Cocina Central</option>
                      <option value="Proveedor Externo">Compra Proveedor</option>
                      <option value="Traslado de Sede">Traslado entre sedes</option>
                      <option value="Ajuste positivo">Ajuste de inventario</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="sticky bottom-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-slate-100 flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowIngresoModal(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-extrabold text-xs shadow-md"
                >
                  Sumar al Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
