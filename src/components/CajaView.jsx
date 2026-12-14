import React, { useState, useMemo } from 'react';
import { useApp, SEDES } from '../context/AppContext';
import {
  db,
  collections,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp
} from '../services/firebase';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  Lock,
  Unlock,
  DollarSign,
  Smartphone,
  Clock,
  PlusCircle,
  Crown,
  History,
  ShieldCheck,
  Search,
  Calendar,
  Store
} from 'lucide-react';

const toLimaDate = (isoString) => {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(isoString));
  } catch {
    return '';
  }
};

const formatHoraPeru = (isoString) => {
  if (!isoString) return '--:--';
  try {
    return new Date(isoString).toLocaleTimeString('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '--:--';
  }
};

const formatFechaCortaPeru = (isoString) => {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch {
    return '';
  }
};

const MOVIMIENTO_META = {
  APERTURA: {
    label: 'Apertura de Caja',
    icon: '🔓',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    sign: '+',
    amountClass: 'text-emerald-700'
  },
  VENTA_EFECTIVO: {
    label: 'Venta Efectivo',
    icon: '💵',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    sign: '+',
    amountClass: 'text-emerald-700'
  },
  VENTA_DIGITAL: {
    label: 'Venta Digital',
    icon: '📱',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    sign: '+',
    amountClass: 'text-purple-700'
  },
  INGRESO_MANUAL: {
    label: 'Ingreso Manual',
    icon: '📥',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    sign: '+',
    amountClass: 'text-emerald-700'
  },
  EGRESO_GASTO: {
    label: 'Egreso / Gasto',
    icon: '💸',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    sign: '-',
    amountClass: 'text-rose-600'
  },
  ANULACION_VENTA: {
    label: 'Anulación Venta',
    icon: '↩️',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    sign: '-',
    amountClass: 'text-rose-600'
  },
  CIERRE_ARQUEO: {
    label: 'Cierre y Arqueo',
    icon: '🔒',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    sign: '',
    amountClass: 'text-slate-900'
  }
};

export const CajaView = () => {
  const {
    sede,
    perfil,
    sesionCaja,
    ventas,
    movimientosCaja,
    showToast
  } = useApp();

  // Sub-pestaña principal: Turno Actual vs Bitácora Inmutable de Caja
  const [activeCajaTab, setActiveCajaTab] = useState('turno'); // 'turno' | 'historial'

  // Modales de operaciones de turno
  const [showAperturaModal, setShowAperturaModal] = useState(false);
  const [montoApertura, setMontoApertura] = useState('');
  const [aperturaNota, setAperturaNota] = useState('');

  const [showIngresoModal, setShowIngresoModal] = useState(false);
  const [ingresoMonto, setIngresoMonto] = useState('');
  const [ingresoMotivo, setIngresoMotivo] = useState('Sencillo / Fondo');
  const [ingresoDetalle, setIngresoDetalle] = useState('');

  const [showGastoModal, setShowGastoModal] = useState(false);
  const [gastoMonto, setGastoMonto] = useState('');
  const [gastoMotivo, setGastoMotivo] = useState('Insumos');
  const [gastoDetalle, setGastoDetalle] = useState('');

  const [showArqueoModal, setShowArqueoModal] = useState(false);
  const [montoContado, setMontoContado] = useState('');
  const [arqueoNota, setArqueoNota] = useState('');
  const [arqueoResult, setArqueoResult] = useState(null);
  const [isSubmittingCaja, setIsSubmittingCaja] = useState(false);

  // Filtros de Bitácora / Historial de Movimientos
  const [auditSedeFilter, setAuditSedeFilter] = useState('TODAS'); // 'TODAS' | 'BA' | 'VE'
  const [auditFechaFilter, setAuditFechaFilter] = useState(''); // 'YYYY-MM-DD' o '' para todas
  const [auditTipoFilter, setAuditTipoFilter] = useState('TODOS'); // 'TODOS' | 'APERTURAS_CIERRES' | 'GASTOS_INGRESOS' | 'DESCUADRES' | 'VENTAS'
  const [auditSearch, setAuditSearch] = useState('');

  const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const isDueno = perfil?.isDueno ?? false;
  const operadorNombre = perfil?.nombre || 'Colaborador';
  const operadorRol = perfil?.rol || 'Colaborador';

  // Filtrar ventas del turno activo
  const ventasTurno = useMemo(() => {
    if (!sesionCaja) return [];
    const fechaInicio = new Date(sesionCaja.fechaApertura).getTime();
    return ventas.filter((v) => {
      const fechaVenta = new Date(v.fecha).getTime();
      return v.sede === sede && fechaVenta >= fechaInicio && v.estado !== 'ANULADA';
    });
  }, [ventas, sesionCaja, sede]);

  const ventasEfectivo = useMemo(() => {
    return round2(
      ventasTurno
        .filter((v) => v.metodoPago === 'EFECTIVO')
        .reduce((sum, v) => sum + (Number(v.total) || 0), 0)
    );
  }, [ventasTurno]);

  const ventasDigital = useMemo(() => {
    return round2(
      ventasTurno
        .filter((v) => v.metodoPago !== 'EFECTIVO')
        .reduce((sum, v) => sum + (Number(v.total) || 0), 0)
    );
  }, [ventasTurno]);

  // Movimientos del turno activo (ingresos manuales + egresos)
  const ingresosTurno = useMemo(() => {
    if (!sesionCaja) return [];
    return movimientosCaja.filter(
      (m) => (m.cajaSesionId === sesionCaja.id || m.sesionId === sesionCaja.id) && m.tipo === 'INGRESO_MANUAL'
    );
  }, [movimientosCaja, sesionCaja]);

  const egresosTurno = useMemo(() => {
    if (!sesionCaja) return [];
    return movimientosCaja.filter(
      (m) => (m.cajaSesionId === sesionCaja.id || m.sesionId === sesionCaja.id) && m.tipo === 'EGRESO_GASTO'
    );
  }, [movimientosCaja, sesionCaja]);

  const movimientosManualTurno = useMemo(() => {
    if (!sesionCaja) return [];
    return movimientosCaja.filter(
      (m) =>
        (m.cajaSesionId === sesionCaja.id || m.sesionId === sesionCaja.id) &&
        (m.tipo === 'INGRESO_MANUAL' || m.tipo === 'EGRESO_GASTO' || m.tipo === 'APERTURA')
    );
  }, [movimientosCaja, sesionCaja]);

  const totalIngresos = useMemo(() => {
    return round2(ingresosTurno.reduce((sum, m) => sum + (Number(m.monto) || 0), 0));
  }, [ingresosTurno]);

  const totalEgresos = useMemo(() => {
    return round2(egresosTurno.reduce((sum, m) => sum + (Number(m.monto) || 0), 0));
  }, [egresosTurno]);

  // Efectivo esperado en gaveta (Apertura + Ventas Efectivo + Ingresos Manuales - Egresos)
  const efectivoEsperado = useMemo(() => {
    if (!sesionCaja) return 0;
    const inicial = Number(sesionCaja.montoApertura) || 0;
    return round2(inicial + ventasEfectivo + totalIngresos - totalEgresos);
  }, [sesionCaja, ventasEfectivo, totalIngresos, totalEgresos]);

  // Filtrado de Bitácora / Historial Inmutable (empleados restringidos solo a su sede)
  const effectiveAuditSede = isDueno ? auditSedeFilter : sede;
  const filteredBitacora = useMemo(() => {
    const needle = auditSearch.trim().toLowerCase();
    return movimientosCaja.filter((mov) => {
      const matchSede = effectiveAuditSede === 'TODAS' || mov.sede === effectiveAuditSede;
      const matchFecha = !auditFechaFilter || toLimaDate(mov.fecha) === auditFechaFilter;

      let matchTipo = true;
      if (auditTipoFilter === 'APERTURAS_CIERRES') {
        matchTipo = mov.tipo === 'APERTURA' || mov.tipo === 'CIERRE_ARQUEO';
      } else if (auditTipoFilter === 'GASTOS_INGRESOS') {
        matchTipo = mov.tipo === 'EGRESO_GASTO' || mov.tipo === 'INGRESO_MANUAL';
      } else if (auditTipoFilter === 'DESCUADRES') {
        matchTipo =
          mov.tipo === 'CIERRE_ARQUEO' &&
          (Math.abs(Number(mov.diferencia || 0)) > 0.05 ||
            mov.estadoArqueo === 'SOBRANTE' ||
            mov.estadoArqueo === 'FALTANTE');
      } else if (auditTipoFilter === 'VENTAS') {
        matchTipo =
          mov.tipo === 'VENTA_EFECTIVO' ||
          mov.tipo === 'VENTA_DIGITAL' ||
          mov.tipo === 'ANULACION_VENTA';
      }

      const matchSearch =
        !needle ||
        String(mov.motivo || '').toLowerCase().includes(needle) ||
        String(mov.descripcion || mov.detalle || '').toLowerCase().includes(needle) ||
        String(mov.operadorNombre || mov.responsable || '').toLowerCase().includes(needle) ||
        String(mov.comprobanteCodigo || mov.ventaId || '').toLowerCase().includes(needle);

      return matchSede && matchFecha && matchTipo && matchSearch;
    });
  }, [movimientosCaja, effectiveAuditSede, auditFechaFilter, auditTipoFilter, auditSearch]);

  // 1. Abrir Turno de Caja (sesiones_caja + movimiento inmutable APERTURA)
  const handleApertura = async (e) => {
    e.preventDefault();
    if (isSubmittingCaja) return;
    if (sesionCaja) {
      showToast('Ya existe un turno abierto en esta sede.', 'warning');
      return;
    }
    const inicial = parseFloat(String(montoApertura).replace(',', '.'));
    if (isNaN(inicial) || inicial < 0) {
      showToast('Ingresa un monto de apertura válido', 'error');
      return;
    }

    setIsSubmittingCaja(true);
    try {
      const nowIso = new Date().toISOString();
      const sesionId = `SESION-${sede}-${Date.now()}`;
      const aperturaMovId = `APERTURA-${sede}-${Date.now()}`;
      const batch = writeBatch(db);

      const dataApertura = {
        id: sesionId,
        sede,
        sedeNombre: SEDES[sede].nombre,
        montoApertura: round2(inicial),
        notaApertura: aperturaNota.trim(),
        fechaApertura: nowIso,
        timestamp: serverTimestamp(),
        abiertoPor: operadorNombre,
        operadorRol,
        estado: 'ABIERTA'
      };
      batch.set(doc(collections.sesionesCaja, sesionId), dataApertura);

      batch.set(doc(collections.movimientosCaja, aperturaMovId), {
        id: aperturaMovId,
        cajaSesionId: sesionId,
        sesionId,
        sede,
        tipo: 'APERTURA',
        monto: round2(inicial),
        motivo: aperturaNota.trim() || 'Apertura de turno de caja',
        descripcion: aperturaNota.trim()
          ? `Nota de apertura: ${aperturaNota.trim()}`
          : `Fondo inicial en gaveta (${SEDES[sede].nombre})`,
        operadorNombre,
        operadorRol,
        responsable: operadorNombre,
        fecha: nowIso,
        timestamp: serverTimestamp()
      });

      await batch.commit();
      setShowAperturaModal(false);
      setMontoApertura('');
      setAperturaNota('');
      showToast(`¡Turno de caja abierto con S/ ${inicial.toFixed(2)}!`);
    } catch (err) {
      console.error('Error al abrir turno:', err);
      showToast('Error al abrir turno: ' + err.message, 'error');
    } finally {
      setIsSubmittingCaja(false);
    }
  };

  // 2. Registrar Ingreso Manual (INGRESO_MANUAL inmutable)
  const handleRegistrarIngreso = async (e) => {
    e.preventDefault();
    if (isSubmittingCaja || !sesionCaja) return;
    const monto = parseFloat(String(ingresoMonto).replace(',', '.'));
    if (isNaN(monto) || monto <= 0) {
      showToast('Ingresa un monto válido para el ingreso', 'error');
      return;
    }
    if (!ingresoDetalle.trim()) {
      showToast('Describe el motivo o concepto obligatorio del ingreso', 'error');
      return;
    }

    setIsSubmittingCaja(true);
    try {
      const nowIso = new Date().toISOString();
      const movId = `INGRESO-${sede}-${Date.now()}`;
      await setDoc(doc(collections.movimientosCaja, movId), {
        id: movId,
        cajaSesionId: sesionCaja.id,
        sesionId: sesionCaja.id,
        sede,
        tipo: 'INGRESO_MANUAL',
        monto: round2(monto),
        categoria: ingresoMotivo,
        motivo: `${ingresoMotivo}: ${ingresoDetalle.trim()}`,
        descripcion: ingresoDetalle.trim(),
        operadorNombre,
        operadorRol,
        responsable: operadorNombre,
        fecha: nowIso,
        timestamp: serverTimestamp()
      });

      setShowIngresoModal(false);
      setIngresoMonto('');
      setIngresoDetalle('');
      showToast(`Ingreso manual de S/ ${monto.toFixed(2)} registrado en bitácora`);
    } catch (err) {
      console.error('Error al registrar ingreso:', err);
      showToast('Error: ' + err.message, 'error');
    } finally {
      setIsSubmittingCaja(false);
    }
  };

  // 3. Registrar Gasto / Salida (EGRESO_GASTO inmutable)
  const handleRegistrarGasto = async (e) => {
    e.preventDefault();
    if (isSubmittingCaja || !sesionCaja) return;
    const monto = parseFloat(String(gastoMonto).replace(',', '.'));
    if (isNaN(monto) || monto <= 0) {
      showToast('Ingresa un monto válido para el egreso', 'error');
      return;
    }
    if (!gastoDetalle.trim()) {
      showToast('Describe el motivo o comprobante obligatorio del gasto', 'error');
      return;
    }

    setIsSubmittingCaja(true);
    try {
      const nowIso = new Date().toISOString();
      const movId = `EGRESO-${sede}-${Date.now()}`;
      await setDoc(doc(collections.movimientosCaja, movId), {
        id: movId,
        cajaSesionId: sesionCaja.id,
        sesionId: sesionCaja.id,
        sede,
        tipo: 'EGRESO_GASTO',
        monto: round2(monto),
        categoria: gastoMotivo,
        motivo: `${gastoMotivo}: ${gastoDetalle.trim()}`,
        descripcion: gastoDetalle.trim(),
        operadorNombre,
        operadorRol,
        responsable: operadorNombre,
        fecha: nowIso,
        timestamp: serverTimestamp()
      });

      setShowGastoModal(false);
      setGastoMonto('');
      setGastoDetalle('');
      showToast(`Gasto de S/ ${monto.toFixed(2)} registrado en caja`);
    } catch (err) {
      console.error('Error al registrar egreso:', err);
      showToast('Error: ' + err.message, 'error');
    } finally {
      setIsSubmittingCaja(false);
    }
  };

  // 4. Arqueo Ciego y Cierre de Turno (CIERRE_ARQUEO inmutable)
  const handleCerrarTurno = async (e) => {
    e.preventDefault();
    if (isSubmittingCaja || !sesionCaja) return;
    const contado = parseFloat(String(montoContado).replace(',', '.'));
    if (isNaN(contado) || contado < 0) {
      showToast('Ingresa el monto de efectivo que tienes en mano', 'error');
      return;
    }

    const diferencia = round2(contado - efectivoEsperado);
    let estadoArqueo = 'CUADRADO';
    if (diferencia > 0.05) estadoArqueo = 'SOBRANTE';
    else if (diferencia < -0.05) estadoArqueo = 'FALTANTE';

    setIsSubmittingCaja(true);
    try {
      const nowIso = new Date().toISOString();
      const sesionRef = doc(collections.sesionesCaja, sesionCaja.id);

      const cierreData = {
        estado: 'CERRADA',
        fechaCierre: nowIso,
        cerradoPor: operadorNombre,
        cerradoPorRol: operadorRol,
        montoContado: round2(contado),
        montoEsperado: efectivoEsperado,
        diferencia,
        estadoArqueo,
        notaCierre: arqueoNota.trim(),
        ventasEfectivo,
        ventasDigital,
        totalIngresos,
        totalEgresos,
        totalVendido: round2(ventasEfectivo + ventasDigital)
      };

      await updateDoc(sesionRef, cierreData);

      const cierreMovId = `CIERRE-${sede}-${Date.now()}`;
      await setDoc(doc(collections.movimientosCaja, cierreMovId), {
        id: cierreMovId,
        cajaSesionId: sesionCaja.id,
        sesionId: sesionCaja.id,
        sede,
        tipo: 'CIERRE_ARQUEO',
        monto: round2(contado),
        montoContado: round2(contado),
        montoEsperado: efectivoEsperado,
        diferencia,
        estadoArqueo,
        ventasEfectivo,
        ventasDigital,
        totalIngresos,
        totalEgresos,
        motivo: `Cierre y Arqueo (${estadoArqueo})`,
        descripcion: arqueoNota.trim()
          ? `Esperado S/ ${efectivoEsperado.toFixed(2)} • Contado S/ ${round2(contado).toFixed(2)} • Digital S/ ${ventasDigital.toFixed(2)} • Obs: ${arqueoNota.trim()}`
          : `Esperado S/ ${efectivoEsperado.toFixed(2)} • Contado S/ ${round2(contado).toFixed(2)} • Digital S/ ${ventasDigital.toFixed(2)}`,
        notaCierre: arqueoNota.trim(),
        operadorNombre,
        operadorRol,
        responsable: operadorNombre,
        fecha: nowIso,
        timestamp: serverTimestamp()
      });

      setArqueoResult({
        contado: round2(contado),
        esperado: efectivoEsperado,
        diferencia,
        estadoArqueo,
        responsable: operadorNombre
      });

      setShowArqueoModal(false);
      setMontoContado('');
      setArqueoNota('');
      showToast('Turno cerrado y arqueo registrado correctamente');
    } catch (err) {
      console.error('Error al cerrar turno:', err);
      showToast('Error al cerrar turno: ' + err.message, 'error');
    } finally {
      setIsSubmittingCaja(false);
    }
  };

  return (
    <div className="pb-28 max-w-7xl mx-auto px-4 pt-4">
      {/* Banner de Estado de Caja */}
      <div
        className={`rounded-3xl p-5 sm:p-6 text-white shadow-lg mb-5 ${
          sesionCaja
            ? 'bg-gradient-to-r from-brand-700 via-brand-600 to-pink-600 shadow-brand-700/20'
            : 'bg-gradient-to-r from-slate-700 to-slate-800 shadow-slate-800/20'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center text-2xl shadow-inner shrink-0">
              {sesionCaja ? '💵' : '🔒'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    sesionCaja ? 'bg-emerald-400 text-emerald-950 font-bold' : 'bg-slate-600 text-slate-200'
                  }`}
                >
                  {sesionCaja ? 'Turno Abierto' : 'Caja Cerrada'}
                </span>
                <span className="text-xs text-pink-100">Sede {SEDES[sede]?.nombre}</span>
                {isDueno && (
                  <span className="text-[10px] font-extrabold bg-gold-400 text-slate-950 px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                    <Crown className="w-3 h-3" />
                    <span>Modo Dueño</span>
                  </span>
                )}
              </div>
              <h2 className="text-xl md:text-2xl font-serif font-bold mt-1">
                Control de Caja Chica & Auditoría
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!sesionCaja ? (
              <button
                onClick={() => setShowAperturaModal(true)}
                className="px-4 py-2.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 font-extrabold text-xs shadow-md transition-all active:scale-95 flex items-center gap-2"
              >
                <Unlock className="w-4 h-4" />
                <span>Abrir Turno de Caja</span>
              </button>
            ) : (
              <>
                <button
                  onClick={() => setShowIngresoModal(true)}
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>+ Ingreso</span>
                </button>
                <button
                  onClick={() => setShowGastoModal(true)}
                  className="px-3.5 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-xs border border-white/25 transition-all flex items-center gap-1.5"
                >
                  <ArrowDownLeft className="w-4 h-4 text-rose-200" />
                  <span>- Gasto</span>
                </button>
                <button
                  onClick={() => setShowArqueoModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow-md transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <Lock className="w-4 h-4" />
                  <span>Cerrar Turno (Arqueo)</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Selector de Vistas de Caja */}
      <div className="flex items-center gap-2 mb-5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setActiveCajaTab('turno')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap transition-all flex items-center gap-2 ${
            activeCajaTab === 'turno'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>Turno Actual ({SEDES[sede]?.nombre})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveCajaTab('historial')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap transition-all flex items-center gap-2 ${
            activeCajaTab === 'historial'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Historial / Bitácora de Movimientos ({movimientosCaja.length})</span>
        </button>
      </div>

      {/* TAB 1: TURNO ACTUAL */}
      {activeCajaTab === 'turno' && (
        <>
          {!sesionCaja ? (
            <div className="bg-white rounded-3xl p-8 border border-pink-100 shadow-sm text-center max-w-lg mx-auto my-6">
              <div className="w-16 h-16 rounded-full bg-pink-50 text-brand-700 mx-auto flex items-center justify-center text-3xl mb-4">
                🔒
              </div>
              <h3 className="font-serif font-bold text-xl text-slate-800">
                No hay turno de caja abierto en {SEDES[sede]?.nombre}
              </h3>
              <p className="text-xs text-slate-500 mt-2 max-w-sm mx-auto">
                Para registrar ventas en efectivo y controlar ingresos/egresos del día, abre el turno con el monto inicial en gaveta. Puedes consultar la Bitácora en la pestaña superior en cualquier momento.
              </p>
              <button
                onClick={() => setShowAperturaModal(true)}
                className="mt-6 px-6 py-3 rounded-2xl bg-brand-700 hover:bg-brand-800 text-white font-extrabold text-xs shadow-lg shadow-brand-700/20 active:scale-95 transition-all"
              >
                Abrir Turno Ahora
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {isDueno ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-gradient-to-br from-emerald-500 to-teal-700 rounded-2xl p-4 text-white shadow-md">
                    <div className="flex items-center justify-between text-emerald-100 text-xs">
                      <span className="font-bold uppercase tracking-wider">Efectivo en Gaveta</span>
                      <Wallet className="w-4 h-4" />
                    </div>
                    <div className="text-2xl font-extrabold mt-2">
                      S/ {efectivoEsperado.toFixed(2)}
                    </div>
                    <div className="text-[11px] text-emerald-100/90 mt-1">
                      Apertura (S/{Number(sesionCaja.montoApertura).toFixed(2)}) + Ventas (S/{ventasEfectivo.toFixed(2)}) + Ingresos (S/{totalIngresos.toFixed(2)}) - Egresos (S/{totalEgresos.toFixed(2)})
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 text-xs">
                      <span className="font-bold uppercase tracking-wider">Ventas Efectivo</span>
                      <DollarSign className="w-4 h-4 text-brand-600" />
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 mt-2">
                      S/ {ventasEfectivo.toFixed(2)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Cobrado en caja física
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 text-xs">
                      <span className="font-bold uppercase tracking-wider">Digital (Yape/Plin/Tarjeta)</span>
                      <Smartphone className="w-4 h-4 text-purple-600" />
                    </div>
                    <div className="text-2xl font-extrabold text-purple-700 mt-2">
                      S/ {ventasDigital.toFixed(2)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      En cuentas bancarias / POS
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 text-xs">
                      <span className="font-bold uppercase tracking-wider">Ingresos / Egresos Manuales</span>
                      <ArrowDownLeft className="w-4 h-4 text-rose-500" />
                    </div>
                    <div className="flex items-baseline gap-2 mt-2">
                      <span className="text-lg font-extrabold text-emerald-700">+S/{totalIngresos.toFixed(2)}</span>
                      <span className="text-slate-300">/</span>
                      <span className="text-lg font-extrabold text-rose-600">-S/{totalEgresos.toFixed(2)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {ingresosTurno.length} ingresos • {egresosTurno.length} gastos
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-2xl p-5 border border-pink-100 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center text-xl">
                      🛡️
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">
                        Modo Colaborador Activo (Arqueo Ciego)
                      </h4>
                      <p className="text-xs text-slate-500">
                        Por política de seguridad interna, los saldos calculados están reservados para la verificación final. Al cerrar el turno ingresarás tu conteo físico.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-400 block">Abierto por:</span>
                      <span className="font-bold text-slate-700">{sesionCaja.abiertoPor}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Hora Apertura:</span>
                      <span className="font-bold text-slate-700">
                        {formatHoraPeru(sesionCaja.fechaApertura)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Comandas Registradas:</span>
                      <span className="font-bold text-slate-700">{ventasTurno.length} ventas</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Ingresos / Salidas:</span>
                      <span className="font-bold text-slate-700">
                        {ingresosTurno.length} ing. / {egresosTurno.length} eg.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Movimientos manuales e inmutables del Turno Activo */}
              <div className="bg-white rounded-2xl border border-pink-100 shadow-sm overflow-hidden">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-brand-700" />
                    <h3 className="font-bold text-slate-800 text-sm">
                      Movimientos de Caja Chica del Turno ({movimientosManualTurno.length})
                    </h3>
                    <span className="text-[10px] font-extrabold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-700" />
                      Auditado Inmutable
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setShowIngresoModal(true)}
                      className="text-xs font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Registrar Ingreso</span>
                    </button>
                    <button
                      onClick={() => setShowGastoModal(true)}
                      className="text-xs font-bold text-rose-700 hover:text-rose-900 flex items-center gap-1"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Registrar Salida</span>
                    </button>
                  </div>
                </div>

                <div className="p-4">
                  {movimientosManualTurno.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">
                      No se han registrado movimientos manuales en este turno
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {movimientosManualTurno.map((mov) => {
                        const meta = MOVIMIENTO_META[mov.tipo] || MOVIMIENTO_META.INGRESO_MANUAL;
                        const isNegative = mov.tipo === 'EGRESO_GASTO' || mov.tipo === 'ANULACION_VENTA';
                        return (
                          <div
                            key={mov.id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`font-bold px-2 py-0.5 rounded-full border text-[10px] ${meta.badgeClass}`}>
                                  {meta.icon} {meta.label}
                                </span>
                                <span className="font-bold text-slate-900">
                                  {mov.motivo || mov.descripcion}
                                </span>
                              </div>
                              <span className="text-[11px] text-slate-500 mt-1 block">
                                Por: <strong>{mov.operadorNombre || mov.responsable || 'Colaborador'}</strong> • {formatHoraPeru(mov.fecha)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2.5">
                              <span className={`font-extrabold text-sm font-mono ${isNegative ? 'text-rose-600' : 'text-emerald-700'}`}>
                                {isNegative ? '-' : '+'} S/ {Number(mov.monto || 0).toFixed(2)}
                              </span>
                              <span className="text-[10px] text-slate-400 font-semibold bg-slate-100 px-2 py-0.5 rounded-md">
                                🔒 Inmutable
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: HISTORIAL / BITÁCORA INMUTABLE DE MOVIMIENTOS */}
      {activeCajaTab === 'historial' && (
        <div className="space-y-4">
          {/* Barra de Filtros */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-pink-100 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  Bitácora de Auditoría Inmutable de Caja
                </h3>
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                Mostrando {filteredBitacora.length} registros (solo creación, sin edición/borrado)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Buscador por concepto o usuario */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Buscar por motivo, usuario o ticket..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:outline-none focus:border-brand-500"
                />
              </div>

              {/* Filtro por Sede (Solo Dueño) */}
              {isDueno ? (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <Store className="w-4 h-4 text-slate-400 shrink-0" />
                  {[
                    { id: 'TODAS', label: 'Todas' },
                    { id: 'BA', label: 'Buenos Aires' },
                    { id: 'VE', label: 'Villa España' }
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setAuditSedeFilter(s.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                        auditSedeFilter === s.id
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                  <Store className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                  <span>Sede: {sede === 'VE' ? 'Villa España' : 'Buenos Aires'}</span>
                </div>
              )}

              {/* Filtro por Fecha */}
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="date"
                  value={auditFechaFilter}
                  onChange={(e) => setAuditFechaFilter(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:outline-none focus:border-brand-500"
                />
                {auditFechaFilter ? (
                  <button
                    type="button"
                    onClick={() => setAuditFechaFilter('')}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold"
                  >
                    Todas
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuditFechaFilter(toLimaDate(new Date().toISOString()))}
                    className="px-2.5 py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 text-brand-700 text-[11px] font-bold"
                  >
                    Hoy
                  </button>
                )}
              </div>
            </div>

            {/* Filtro por Tipo */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
              {[
                { id: 'TODOS', label: 'Todos' },
                { id: 'APERTURAS_CIERRES', label: 'Aperturas/Cierres' },
                { id: 'GASTOS_INGRESOS', label: 'Gastos/Ingresos' },
                { id: 'DESCUADRES', label: 'Descuadres' },
                { id: 'VENTAS', label: 'Ventas' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAuditTipoFilter(t.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                    auditTipoFilter === t.id
                      ? t.id === 'DESCUADRES'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'bg-brand-700 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Lista / Tarjetas de Movimientos Auditados */}
          <div className="bg-white rounded-3xl border border-pink-100 shadow-sm overflow-hidden">
            {filteredBitacora.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs">
                <History className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                <p className="font-bold text-sm text-slate-500">Sin movimientos para los filtros seleccionados</p>
                <p className="mt-1">Prueba cambiando la sede, fecha o tipo de evento.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredBitacora.map((mov) => {
                  const meta = MOVIMIENTO_META[mov.tipo] || {
                    label: mov.tipo || 'Movimiento',
                    icon: '💵',
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                    sign: '+',
                    amountClass: 'text-slate-800'
                  };
                  const isNegative = mov.tipo === 'EGRESO_GASTO' || mov.tipo === 'ANULACION_VENTA';
                  const isCierre = mov.tipo === 'CIERRE_ARQUEO';
                  const diff = Number(mov.diferencia || 0);
                  const hasDescuadre = isCierre && Math.abs(diff) > 0.05;
                  const actor = mov.operadorNombre || mov.responsable || 'Colaborador';

                  return (
                    <div
                      key={mov.id}
                      className={`p-3.5 sm:p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                        hasDescuadre ? 'bg-amber-50/30' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center text-lg shrink-0 ${meta.badgeClass}`}>
                          {meta.icon}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border uppercase ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                              {mov.sede === 'VE' ? 'Villa España' : 'Buenos Aires'}
                            </span>
                            {isCierre && mov.estadoArqueo && (
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  mov.estadoArqueo === 'CUADRADO'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : mov.estadoArqueo === 'SOBRANTE'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {mov.estadoArqueo} ({diff > 0 ? '+' : ''}S/ {diff.toFixed(2)})
                              </span>
                            )}
                          </div>

                          <p className="font-bold text-slate-900 text-xs sm:text-sm mt-1 leading-snug">
                            {mov.motivo || mov.descripcion || meta.label}
                          </p>
                          {(mov.descripcion || mov.detalle) && mov.descripcion !== mov.motivo && (
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              {mov.descripcion || mov.detalle}
                            </p>
                          )}

                          <div className="flex items-center gap-2.5 text-[11px] text-slate-500 mt-1.5 flex-wrap">
                            <span className="font-bold text-slate-700">
                              👤 Por: {actor}
                            </span>
                            {mov.operadorRol && (
                              <span className="text-[10px] text-slate-400">({mov.operadorRol})</span>
                            )}
                            <span>•</span>
                            <span className="font-mono">
                              🕒 {formatFechaCortaPeru(mov.fecha)} {formatHoraPeru(mov.fecha)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1.5 shrink-0 pl-13 sm:pl-0">
                        <span
                          className={`text-base font-black font-mono ${
                            isNegative
                              ? 'text-rose-600'
                              : mov.tipo === 'VENTA_DIGITAL'
                              ? 'text-purple-700'
                              : isCierre
                              ? 'text-slate-900'
                              : 'text-emerald-700'
                          }`}
                        >
                          {isCierre ? '' : isNegative ? '- ' : '+ '}S/ {Number(mov.monto || 0).toFixed(2)}
                        </span>
                        <span className="text-[10px] text-slate-400 font-semibold bg-slate-100 px-2 py-0.5 rounded-md">
                          🔒 Inmutable
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Apertura de Caja (92dvh en móvil) */}
      {showAperturaModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-sm rounded-t-2xl sm:rounded-3xl p-5 shadow-2xl border border-pink-100 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-brand-100 text-brand-700 mx-auto flex items-center justify-center text-2xl mb-3">
                💵
              </div>
              <h3 className="font-serif font-bold text-lg text-slate-900 text-center">
                Apertura de Caja
              </h3>
              <p className="text-xs text-slate-500 text-center mt-1">
                Sede {SEDES[sede]?.nombre} • Responsable: {operadorNombre}
              </p>
            </div>

            <form onSubmit={handleApertura} className="mt-4 flex-1 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Monto Inicial en Gaveta (S/) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">S/</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="0"
                      value={montoApertura}
                      onChange={(e) => setMontoApertura(e.target.value)}
                      placeholder="Ej. 100.00"
                      required
                      autoFocus
                      className="w-full pl-9 pr-3 py-3 rounded-xl border border-pink-200 text-slate-900 font-black focus:outline-none focus:border-brand-500 text-base"
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    {[50, 100, 150].map((v) => (
                      <button
                        type="button"
                        key={v}
                        onClick={() => setMontoApertura(v.toString())}
                        className="px-3 py-1.5 rounded-lg bg-pink-50 hover:bg-pink-100 text-brand-700 text-xs font-bold"
                      >
                        S/{v}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nota de Apertura (Opcional)
                  </label>
                  <input
                    type="text"
                    value={aperturaNota}
                    onChange={(e) => setAperturaNota(e.target.value)}
                    placeholder="Ej. Sencillo en monedas de S/1 y S/5"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmittingCaja}
                  onClick={() => setShowAperturaModal(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCaja}
                  className="flex-1 py-3 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white font-extrabold text-xs shadow-md"
                >
                  {isSubmittingCaja ? 'Abriendo...' : 'Confirmar Apertura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar Ingreso Manual (92dvh en móvil) */}
      {showIngresoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl p-5 shadow-2xl border border-emerald-100 flex flex-col justify-between overflow-y-auto">
            <div>
              <h3 className="font-serif font-bold text-lg text-slate-900">
                + Registrar Ingreso Manual a Caja
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Registro inmutable en bitácora (reposición de sencillo, vuelto devuelto, fondo adicional).
              </p>
            </div>

            <form onSubmit={handleRegistrarIngreso} className="mt-4 flex-1 flex flex-col justify-between space-y-3.5">
              <div className="space-y-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Monto (S/) *</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">S/</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="0.5"
                      value={ingresoMonto}
                      onChange={(e) => setIngresoMonto(e.target.value)}
                      placeholder="0.00"
                      required
                      autoFocus
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-slate-900 font-black focus:outline-none focus:border-emerald-500 text-base"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Concepto *</label>
                  <select
                    value={ingresoMotivo}
                    onChange={(e) => setIngresoMotivo(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold bg-white"
                  >
                    <option value="Sencillo / Fondo">Ingreso de Sencillo / Fondo</option>
                    <option value="Vuelto Devuelto">Devolución de Vuelto de Compra</option>
                    <option value="Reposición">Reposición de Caja Chica</option>
                    <option value="Otro Ingreso">Otro Ingreso de Efectivo</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Motivo / Justificación *</label>
                  <textarea
                    value={ingresoDetalle}
                    onChange={(e) => setIngresoDetalle(e.target.value)}
                    placeholder="Ej. Dueño entrega sencillo en monedas para vuelto..."
                    rows={2}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmittingCaja}
                  onClick={() => setShowIngresoModal(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCaja}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs shadow-md"
                >
                  {isSubmittingCaja ? 'Guardando...' : 'Guardar Ingreso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar Gasto / Salida (92dvh en móvil) */}
      {showGastoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl p-5 shadow-2xl border border-pink-100 flex flex-col justify-between overflow-y-auto">
            <div>
              <h3 className="font-serif font-bold text-lg text-slate-900">
                - Registrar Gasto / Salida de Caja
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Quedará registrado de forma inmutable en la bitácora de auditoría.
              </p>
            </div>

            <form onSubmit={handleRegistrarGasto} className="mt-4 flex-1 flex flex-col justify-between space-y-3.5">
              <div className="space-y-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Monto (S/) *</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">S/</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="0.5"
                      value={gastoMonto}
                      onChange={(e) => setGastoMonto(e.target.value)}
                      placeholder="0.00"
                      required
                      autoFocus
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-slate-900 font-black focus:outline-none focus:border-brand-500 text-base"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Categoría / Motivo *</label>
                  <select
                    value={gastoMotivo}
                    onChange={(e) => setGastoMotivo(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs font-bold bg-white"
                  >
                    <option value="Insumos">Insumos de Pastelería / Cocina</option>
                    <option value="Movilidad">Movilidad / Pasajes / Delivery</option>
                    <option value="Vuelto">Vuelto / Cambio Externo</option>
                    <option value="Compras">Compras Urgentes / Supermercado</option>
                    <option value="Servicios">Servicios Básicos / Limpieza</option>
                    <option value="Personal">Adelanto Personal</option>
                    <option value="Otros">Otros Egresos</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Detalle / Justificación *</label>
                  <textarea
                    value={gastoDetalle}
                    onChange={(e) => setGastoDetalle(e.target.value)}
                    placeholder="Ej. Compra de 2kg de fresas para Cheesecake..."
                    rows={2}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmittingCaja}
                  onClick={() => setShowGastoModal(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCaja}
                  className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-extrabold text-xs shadow-md"
                >
                  {isSubmittingCaja ? 'Guardando...' : 'Guardar Egreso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Arqueo Ciego & Cierre de Turno (92dvh en móvil) */}
      {showArqueoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fadeIn">
          <div className="bg-white w-full h-[92dvh] sm:h-auto sm:max-w-md rounded-t-2xl sm:rounded-3xl p-5 shadow-2xl border border-pink-100 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 mx-auto flex items-center justify-center text-2xl mb-3">
                🛡️
              </div>
              <h3 className="font-serif font-bold text-lg text-slate-900 text-center">
                Cierre de Turno (Arqueo Ciego)
              </h3>
              <p className="text-xs text-slate-500 text-center mt-1">
                Cuenta todo el dinero en efectivo en gaveta e ingrésalo aquí.
              </p>
            </div>

            <form onSubmit={handleCerrarTurno} className="mt-4 flex-1 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Efectivo Contado en Gaveta (S/) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">S/</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      value={montoContado}
                      onChange={(e) => setMontoContado(e.target.value)}
                      placeholder="Total en monedas y billetes"
                      required
                      autoFocus
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border-2 border-brand-300 text-slate-900 font-black focus:outline-none focus:border-brand-600 text-base"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Observaciones de Cierre</label>
                  <input
                    type="text"
                    value={arqueoNota}
                    onChange={(e) => setArqueoNota(e.target.value)}
                    placeholder="Ej. Quedan monedas para cambio mañana"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-base sm:text-xs"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmittingCaja}
                  onClick={() => setShowArqueoModal(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCaja}
                  className="flex-1 py-3 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white font-extrabold text-xs shadow-md"
                >
                  {isSubmittingCaja ? 'Cerrando...' : 'Confirmar y Cerrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Resultado de Auditoría de Arqueo */}
      {arqueoResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-pink-100 w-full max-w-sm text-center">
            <div
              className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-3xl mb-3 shadow-inner ${
                arqueoResult.estadoArqueo === 'CUADRADO'
                  ? 'bg-emerald-100 text-emerald-700'
                  : arqueoResult.estadoArqueo === 'SOBRANTE'
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              {arqueoResult.estadoArqueo === 'CUADRADO' ? '✓' : arqueoResult.estadoArqueo === 'SOBRANTE' ? '▲' : '⚠'}
            </div>

            <h3 className="font-serif font-bold text-xl text-slate-900">
              Resultado de Arqueo: {arqueoResult.estadoArqueo}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Auditado por {arqueoResult.responsable}
            </p>

            <div className="bg-slate-50 rounded-2xl p-4 my-4 text-xs font-mono space-y-2 border border-slate-200 text-left">
              <div className="flex justify-between">
                <span>Efectivo Contado:</span>
                <span className="font-bold">S/ {arqueoResult.contado.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Efectivo Esperado:</span>
                <span className="font-bold">S/ {arqueoResult.esperado.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-300 font-bold text-sm">
                <span>Diferencia:</span>
                <span className={arqueoResult.diferencia >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                  {arqueoResult.diferencia > 0 ? '+' : ''}S/ {arqueoResult.diferencia.toFixed(2)}
                </span>
              </div>
            </div>

            <button
              onClick={() => setArqueoResult(null)}
              className="w-full py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs"
            >
              Aceptar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
