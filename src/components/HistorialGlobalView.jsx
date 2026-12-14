import React, { useState, useMemo, useEffect } from 'react';
import { useApp, SEDES } from '../context/AppContext';
import { 
  db, 
  collections, 
  doc, 
  updateDoc, 
  deleteDoc, 
  writeBatch, 
  increment, 
  serverTimestamp 
} from '../services/firebase';
import { 
  History, 
  ShoppingCart, 
  Wallet, 
  Package, 
  Gift, 
  Search, 
  Trash2, 
  Edit3, 
  Crown, 
  CheckCircle2, 
  Clock, 
  AlertTriangle,
  Receipt,
  Eye,
  Filter,
  DollarSign,
  TrendingDown,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  X
} from 'lucide-react';
import { HistorialComandasView } from './HistorialComandasView';

export const HistorialGlobalView = () => {
  const { 
    sede, 
    perfil, 
    setActiveTab,
    ventas, 
    movimientosCaja, 
    kardex, 
    canjesAuditados = [], 
    showToast 
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState('ventas'); // 'ventas', 'caja', 'kardex', 'canjes'
  const [filterSede, setFilterSede] = useState('TODAS');
  const [searchTerm, setSearchTerm] = useState('');
  const [kardexProdFilter, setKardexProdFilter] = useState('TODOS');
  const [kardexOperadorFilter, setKardexOperadorFilter] = useState('TODOS');

  const isDueno = Boolean(perfil?.isDueno);

  // Protección defensiva: Historial es exclusivo del Dueño
  useEffect(() => {
    if (!isDueno) {
      setActiveTab('ventas');
    }
  }, [isDueno, setActiveTab]);

  // Opciones dinámicas de filtros para Kardex (Producto y Empleado)
  const kardexProductosOptions = useMemo(() => {
    const names = new Set();
    (kardex || []).forEach((k) => {
      if (k?.productoNombre) names.add(String(k.productoNombre).trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
  }, [kardex]);

  const kardexOperadoresOptions = useMemo(() => {
    const ops = new Set();
    (kardex || []).forEach((k) => {
      const op = String(k?.operadorNombre || k?.responsable || '').trim();
      if (op) ops.add(op);
    });
    return Array.from(ops).sort((a, b) => a.localeCompare(b, 'es'));
  }, [kardex]);

  // 1. Filtrado de Movimientos de Caja
  const filteredCaja = useMemo(() => {
    return movimientosCaja.filter(m => {
      const matchSede = filterSede === 'TODAS' || m.sede === filterSede;
      const term = searchTerm.toLowerCase();
      const matchSearch = (m.motivo || '').toLowerCase().includes(term) ||
                          (m.detalle || '').toLowerCase().includes(term) ||
                          (m.responsable || '').toLowerCase().includes(term) ||
                          (m.tipo || '').toLowerCase().includes(term);
      return matchSede && matchSearch;
    });
  }, [movimientosCaja, filterSede, searchTerm]);

  // 2. Filtrado de Kardex (por Sede, Producto, Empleado y texto libre)
  const filteredKardex = useMemo(() => {
    return kardex.filter(k => {
      const matchSede = filterSede === 'TODAS' || k.sede === filterSede;
      const opName = String(k.operadorNombre || k.responsable || '').trim();
      const matchProd = kardexProdFilter === 'TODOS' || String(k.productoNombre || '').trim() === kardexProdFilter;
      const matchOp = kardexOperadorFilter === 'TODOS' || opName === kardexOperadorFilter;
      const term = searchTerm.toLowerCase();
      const matchSearch = !term ||
                          (k.productoNombre || '').toLowerCase().includes(term) ||
                          (k.motivo || '').toLowerCase().includes(term) ||
                          (k.justificacion || '').toLowerCase().includes(term) ||
                          opName.toLowerCase().includes(term) ||
                          (k.tipo || '').toLowerCase().includes(term);
      return matchSede && matchProd && matchOp && matchSearch;
    });
  }, [kardex, filterSede, kardexProdFilter, kardexOperadorFilter, searchTerm]);

  // 3. Filtrado de Canjes
  const filteredCanjes = useMemo(() => {
    return canjesAuditados.filter(c => {
      const matchSede = filterSede === 'TODAS' || c.sede === filterSede;
      const term = searchTerm.toLowerCase();
      const matchSearch = (c.nombreCliente || '').toLowerCase().includes(term) ||
                          (c.telefono || '').includes(term) ||
                          (c.premio || '').toLowerCase().includes(term) ||
                          (c.canjeadoPor || '').toLowerCase().includes(term);
      return matchSede && matchSearch;
    });
  }, [canjesAuditados, filterSede, searchTerm]);

  // REVERTIR CANJE DE FIDELIDAD (Dueño 👑)
  const handleRevertirCanje = async (canje) => {
    if (!isDueno) return;
    const sellosDevolver = Number(canje.sellosDescontados || canje.metaSellos || 6);
    const nivelMsg = canje.nivelAnterior
      ? `\n✓ El cliente regresará a nivel ${canje.nivelAnterior}.`
      : '';
    if (!window.confirm(`¿Revertir y anular el canje de "${canje.nombreCliente}"?\n\n✓ Se devolverán ${sellosDevolver} sellos al cliente.${nivelMsg}\n✓ Se eliminará este registro de auditoría.`)) {
      return;
    }
    try {
      const batch = writeBatch(db);
      const clientRef = doc(collections.clientesFidelidad, String(canje.clienteId || canje.telefono));
      const revertPayload = {
        sellos: increment(sellosDevolver),
        premiosCanjeados: increment(-1),
        updatedAt: serverTimestamp()
      };
      if (canje.nivelAnterior) {
        revertPayload.nivel = canje.nivelAnterior;
      }
      batch.update(clientRef, revertPayload);
      const canjeRef = doc(collections.canjesFidelidad, String(canje.id));
      batch.delete(canjeRef);
      await batch.commit();
      showToast(`Canje revertido y ${sellosDevolver} sellos devueltos al cliente`, 'success');
    } catch (err) {
      console.error('Error al revertir canje:', err);
      showToast('Error: ' + err.message, 'error');
    }
  };

  if (!isDueno) return null;

  return (
    <div className="pb-28 max-w-7xl mx-auto px-4 pt-4 space-y-6">
      {/* Header Superior con modo Dueño */}
      <div className="bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 rounded-3xl p-6 text-white shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-purple-300 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/20">
                Auditoría Global & Trazabilidad
              </span>
              {isDueno && (
                <span className="text-[10px] font-extrabold bg-gold-400 text-slate-950 px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                  <Crown className="w-3 h-3" />
                  <span>Modo Dueño Activo</span>
                </span>
              )}
            </div>
            <h2 className="text-2xl md:text-3xl font-serif font-bold text-white mt-1">
              Historial de Operaciones
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Control centralizado de comandas, flujo de caja, movimientos de kardex y canjes de premios.
            </p>
          </div>

          {/* Filtros rápidos: Selector de Sede */}
          <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md p-1.5 rounded-2xl border border-white/10 self-start md:self-auto">
            <span className="text-xs font-bold text-slate-300 pl-2">Sede:</span>
            <div className="flex bg-slate-950/60 rounded-xl p-1">
              {[
                { id: 'TODAS', label: 'Todas' },
                { id: 'BA', label: 'Buenos Aires' },
                { id: 'VE', label: 'Villa España' }
              ].map(s => (
                <button
                  key={s.id}
                  onClick={() => setFilterSede(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    filterSede === s.id
                      ? 'bg-gold-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Selector de Sub-Pestañas (Tabs Superiores) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: 'ventas', label: '🛒 Ventas & Comandas', count: ventas.length },
          { id: 'caja', label: '💵 Caja & Gastos', count: movimientosCaja.length },
          { id: 'kardex', label: '📦 Kardex / Stock', count: kardex.length },
          { id: 'canjes', label: '🎁 Canjes Fidelidad', count: canjesAuditados.length }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveSubTab(tab.id)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap transition-all flex items-center gap-2 shadow-sm ${
              activeSubTab === tab.id
                ? 'bg-brand-700 text-white shadow-brand-700/30 scale-102'
                : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <span>{tab.label}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
              activeSubTab === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
            }`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* CONTENIDO DE CADA SUB-PESTAÑA */}

      {/* 1. VENTAS & COMANDAS */}
      {activeSubTab === 'ventas' && (
        <div>
          <HistorialComandasView />
        </div>
      )}

      {/* 2. CAJA & GASTOS */}
      {activeSubTab === 'caja' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por motivo, detalle o responsable..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
              />
            </div>
            <span className="text-xs text-slate-500 font-medium self-end sm:self-auto">
              Mostrando {filteredCaja.length} movimientos
            </span>
          </div>

          <div className="bg-white rounded-3xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="divide-y divide-slate-100">
              {filteredCaja.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-xs">
                  No hay movimientos de caja registrados con estos filtros
                </div>
              ) : (
                filteredCaja.map(mov => {
                  const isGasto = mov.tipo === 'EGRESO_GASTO';
                  const isApertura = mov.tipo === 'APERTURA';
                  const isCierre = mov.tipo === 'CIERRE_ARQUEO';
                  const isVenta = mov.tipo === 'VENTA_EFECTIVO';

                  return (
                    <div key={mov.id} className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3">
                        <div className={`w-9 h-9 rounded-2xl flex items-center justify-center text-base flex-shrink-0 ${
                          isGasto ? 'bg-rose-100 text-rose-700' :
                          isApertura ? 'bg-emerald-100 text-emerald-800' :
                          isCierre ? 'bg-amber-100 text-amber-800' :
                          'bg-purple-100 text-purple-700'
                        }`}>
                          {isGasto ? '💸' : isApertura ? '🔓' : isCierre ? '🔒' : '💵'}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-sm">
                              {mov.motivo || mov.tipo}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {mov.sede === 'VE' ? 'Villa España' : 'Buenos Aires'}
                            </span>
                          </div>

                          {mov.descripcion && (
                            <p className="text-xs text-slate-600 mt-0.5">{mov.descripcion}</p>
                          )}
                          {!mov.descripcion && mov.detalle && (
                            <p className="text-xs text-slate-600 mt-0.5">{mov.detalle}</p>
                          )}

                          <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1 flex-wrap">
                            <span>👤 Por: {mov.operadorNombre || mov.responsable || 'Colaborador'}</span>
                            <span>•</span>
                            <span>📅 {mov.fecha ? new Date(mov.fecha).toLocaleString('es-PE') : 'Hoy'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 self-end sm:self-auto">
                        <div className="text-right">
                          <span className={`text-base font-extrabold font-mono ${
                            isGasto || mov.tipo === 'ANULACION_VENTA' ? 'text-rose-600' : 'text-emerald-700'
                          }`}>
                            {isGasto || mov.tipo === 'ANULACION_VENTA' ? '-' : '+'} S/ {Number(mov.monto || 0).toFixed(2)}
                          </span>
                        </div>

                        <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-500 border border-slate-200">
                          🔒 Inmutable
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. KARDEX & INVENTARIO (Bitácora inmutable de stock) */}
      {activeSubTab === 'kardex' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por producto, motivo o empleado..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
                />
              </div>

              <select
                value={kardexProdFilter}
                onChange={(e) => setKardexProdFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand-500"
              >
                <option value="TODOS">Todos los productos ({kardexProductosOptions.length})</option>
                {kardexProductosOptions.map((pName) => (
                  <option key={pName} value={pName}>{pName}</option>
                ))}
              </select>

              <select
                value={kardexOperadorFilter}
                onChange={(e) => setKardexOperadorFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand-500"
              >
                <option value="TODOS">Todos los empleados ({kardexOperadoresOptions.length})</option>
                {kardexOperadoresOptions.map((op) => (
                  <option key={op} value={op}>👤 {op}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Mostrando <strong>{filteredKardex.length}</strong> movimientos auditados de inventario</span>
              {(kardexProdFilter !== 'TODOS' || kardexOperadorFilter !== 'TODOS' || searchTerm) && (
                <button
                  type="button"
                  onClick={() => {
                    setKardexProdFilter('TODOS');
                    setKardexOperadorFilter('TODOS');
                    setSearchTerm('');
                  }}
                  className="text-brand-700 font-bold hover:underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="divide-y divide-slate-100">
              {filteredKardex.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-xs">
                  No hay movimientos de kardex registrados con los filtros seleccionados
                </div>
              ) : (
                filteredKardex.map(item => {
                  const rawDiff = item.diferencia !== undefined && item.diferencia !== null
                    ? Number(item.diferencia)
                    : Number(item.cantidad || 0);
                  const isPositive = rawDiff > 0 || item.tipo === 'INGRESO' || item.tipo === 'INGRESO_STOCK' || item.tipo === 'ANULACION';
                  const signedDiff = rawDiff > 0
                    ? `+${rawDiff}`
                    : rawDiff < 0
                    ? `${rawDiff}`
                    : isPositive
                    ? `+${Math.abs(Number(item.cantidad || 0))}`
                    : `-${Math.abs(Number(item.cantidad || 0))}`;
                  const operador = item.operadorNombre || item.responsable || 'Colaborador';
                  const sedeLabel = item.sede === 'VE' ? 'Villa España' : 'Buenos Aires';
                  const hasStockRange = item.stockAntes !== undefined && item.stockDespues !== undefined;
                  const accionVerbo =
                    item.tipo === 'VENTA'
                      ? 'descontó (venta)'
                      : item.tipo === 'ANULACION'
                      ? 'repuso (anulación)'
                      : isPositive
                      ? 'añadió'
                      : 'retiró';
                  const fechaFmt = item.fecha
                    ? new Date(item.fecha).toLocaleString('es-PE', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    : 'Hoy';

                  return (
                    <div key={item.id} className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3">
                        <div className={`w-9 h-9 rounded-2xl flex items-center justify-center text-base flex-shrink-0 ${
                          isPositive
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.tipo === 'VENTA'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}>
                          {item.tipo === 'VENTA' ? '🛒' : item.tipo === 'ANULACION' ? '↩️' : isPositive ? '📥' : '📤'}
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm text-slate-800 leading-snug">
                            <span className="font-extrabold text-slate-900">{operador}</span>{' '}
                            <span className="text-slate-600">{accionVerbo}</span>{' '}
                            <span className={`font-mono font-black px-1.5 py-0.5 rounded-md ${
                              isPositive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}>
                              {signedDiff}
                            </span>{' '}
                            <span className="text-slate-600">a</span>{' '}
                            <span className="font-extrabold text-slate-900">{item.productoNombre}</span>
                            {hasStockRange && (
                              <span className="ml-1.5 font-mono text-[11px] font-bold text-slate-500">
                                ({item.stockAntes} → {item.stockDespues})
                              </span>
                            )}
                          </p>

                          <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1 flex-wrap">
                            <span className="font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                              Sede: {sedeLabel}
                            </span>
                            {item.motivo && (
                              <span>• Motivo: <strong className="text-slate-700">{item.motivo}</strong></span>
                            )}
                            <span>• {fechaFmt}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 self-end sm:self-auto shrink-0">
                        <span className={`text-base font-extrabold font-mono ${
                          isPositive ? 'text-emerald-700' : 'text-rose-600'
                        }`}>
                          {signedDiff} un.
                        </span>

                        <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-500 border border-slate-200">
                          🔒 Inmutable
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. CANJES DE FIDELIDAD */}
      {activeSubTab === 'canjes' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por cliente, celular o premio..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
              />
            </div>
            <span className="text-xs text-slate-500 font-medium self-end sm:self-auto">
              Mostrando {filteredCanjes.length} canjes auditados
            </span>
          </div>

          <div className="bg-white rounded-3xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="divide-y divide-slate-100">
              {filteredCanjes.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-xs">
                  No hay canjes de fidelidad registrados
                </div>
              ) : (
                filteredCanjes.map(canje => (
                  <div key={canje.id} className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-2xl bg-gold-400/20 text-gold-700 flex items-center justify-center text-base flex-shrink-0">
                        🎁
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">
                            {canje.nombreCliente}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            ({canje.telefono})
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                            {canje.sedeNombre || canje.sede}
                          </span>
                        </div>

                        <p className="text-xs text-brand-700 font-semibold mt-0.5">
                          {canje.premio}
                        </p>

                        <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                          <span>👤 Entregado por: {canje.canjeadoPor || 'Colaborador'}</span>
                          <span>•</span>
                          <span>📅 {canje.fecha ? new Date(canje.fecha).toLocaleString('es-PE') : 'Hoy'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 self-end sm:self-auto">
                      <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                        Canje Validad
                      </span>

                      {/* REVERTIR CANJE (Solo Dueño 👑) */}
                      {isDueno && (
                        <button
                          onClick={() => handleRevertirCanje(canje)}
                          title={`Revertir canje y devolver ${canje.sellosDescontados || canje.metaSellos || 6} sellos (Solo Dueño)`}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] border border-rose-200 transition-all flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Revertir Canje</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
