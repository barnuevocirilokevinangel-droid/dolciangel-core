import React, { useState, useEffect, useMemo } from 'react';
import { useApp, SEDES } from '../context/AppContext';
import { 
  db, 
  collections, 
  doc, 
  updateDoc, 
  setDoc, 
  deleteDoc, 
  serverTimestamp, 
  increment, 
  onSnapshot, 
  query, 
  orderBy, 
  limit, 
  writeBatch,
  runTransaction
} from '../services/firebase';
import {
  LOYALTY_LEVEL_OPTIONS,
  getLoyaltyConfig,
  getClientStamps,
  computeRedemptionOutcome,
  normalizeLoyaltyLevel,
  findLoyaltyClientByPhone
} from '../services/loyaltyUtils';
import { 
  Gift, 
  Search, 
  Sparkles, 
  Award, 
  Clock, 
  Phone, 
  Plus, 
  Crown, 
  Trash2, 
  Edit3,
  Calendar,
  X,
  History,
  CheckCircle2,
  Cake
} from 'lucide-react';

export const FidelidadView = () => {
  const { sede, perfil, clientesFidelidad, showToast } = useApp();

  const [searchPhone, setSearchPhone] = useState('');
  const [selectedClient, setSelectedClient] = useState(null);
  const [canjesAuditados, setCanjesAuditados] = useState([]);
  
  // Modal: Nuevo Cliente
  const [showNewClientModal, setShowNewClientModal] = useState(false);
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newClientBirthday, setNewClientBirthday] = useState('');
  const [newClientLevel, setNewClientLevel] = useState('CLASICA');

  // Modal: Historial del Cliente
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Modal: Edición de Cliente (Exclusivo Dueño 👑)
  const [editingClient, setEditingClient] = useState(null);
  const [editClientName, setEditClientName] = useState('');
  const [editClientPhone, setEditClientPhone] = useState('');
  const [editClientSellos, setEditClientSellos] = useState(0);
  const [editClientBirthday, setEditClientBirthday] = useState('');
  const [editClientLevel, setEditClientLevel] = useState('CLASICA');
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  const isDueno = perfil?.isDueno ?? false;

  // Escuchar historial de canjes en tiempo real
  useEffect(() => {
    const qCanjes = query(collections.canjesFidelidad, orderBy('fecha', 'desc'), limit(50));
    const unsub = onSnapshot(qCanjes, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      setCanjesAuditados(docs);
    });
    return () => unsub();
  }, []);

  // Mantener actualizado el cliente seleccionado si cambia en Firestore
  useEffect(() => {
    setSelectedClient((prev) => {
      if (!prev) return prev;
      const updated = clientesFidelidad.find(c => c.id === prev.id);
      return updated || prev;
    });
  }, [clientesFidelidad]);

  // Filtrar clientes por búsqueda (teléfono o nombre)
  const filteredClients = useMemo(() => {
    const term = searchPhone.trim().toLowerCase();
    if (!term) return clientesFidelidad;
    return clientesFidelidad.filter((c) => {
      const phoneMatch = String(c.telefono || c.celular || c.id || '').toLowerCase().includes(term);
      const nameMatch = String(c.nombre || '').toLowerCase().includes(term);
      return phoneMatch || nameMatch;
    });
  }, [clientesFidelidad, searchPhone]);

  // Auto-seleccionar si el teléfono coincide exactamente
  useEffect(() => {
    const cleanDigits = searchPhone.replace(/\D/g, '');
    if (cleanDigits.length === 9) {
      const found = findLoyaltyClientByPhone(clientesFidelidad, cleanDigits);
      if (found) setSelectedClient(found);
    }
  }, [searchPhone, clientesFidelidad]);

  // Configuración dinámica del cliente seleccionado
  const selectedConfig = useMemo(() => getLoyaltyConfig(selectedClient), [selectedClient]);
  const selectedSellos = useMemo(() => getClientStamps(selectedClient), [selectedClient]);
  const selectedCanRedeem = selectedSellos >= selectedConfig.metaSellos;
  const selectedNextConfig = useMemo(
    () => getLoyaltyConfig(selectedConfig.siguienteNivel),
    [selectedConfig]
  );

  // Canjear Premio con reglas dinámicas por nivel (7 -> BLACK, 10 -> GOLD, 14 -> GOLD)
  const handleCanjearPremio = async () => {
    if (!selectedClient || isProcessingAction) return;
    const preOutcome = computeRedemptionOutcome(selectedClient);
    if (!preOutcome.canRedeem) {
      showToast(
        `El cliente tiene ${preOutcome.previousSellos} sellos en nivel ${preOutcome.previousLabel}. Necesita ${preOutcome.metaSellos} para canjear.`,
        'warning'
      );
      return;
    }

    setIsProcessingAction(true);
    try {
      const clientRef = doc(db, 'clientes_fidelidad', String(selectedClient.id));
      const canjeId = `CANJE-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const canjeRef = doc(db, 'canjes_fidelidad', canjeId);

      let finalOutcome = preOutcome;

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(clientRef);
        const freshData = snap.exists() ? { id: snap.id, ...snap.data() } : selectedClient;
        const outcome = computeRedemptionOutcome(freshData);
        if (!outcome.canRedeem) {
          throw new Error(`Sellos insuficientes (${outcome.previousSellos}/${outcome.metaSellos})`);
        }
        finalOutcome = outcome;

        const existingPremios = Array.isArray(freshData.premiosRecibidos)
          ? freshData.premiosRecibidos
          : [];
        const existingHistorial = Array.isArray(freshData.historial)
          ? freshData.historial
          : [];

        const ascMessage =
          outcome.nextNivel !== outcome.previousNivel
            ? `Ascenso ${outcome.previousLabel} → ${outcome.nextLabel}`
            : `Renovación ciclo ${outcome.nextLabel}`;

        const nuevoPremioEntry = {
          id: canjeId,
          premio: outcome.premioTexto,
          descripcion: `${outcome.premioTexto} (${ascMessage})`,
          nivelCanjeado: outcome.previousNivel,
          nivelNuevo: outcome.nextNivel,
          sellosUsados: outcome.metaSellos,
          empleado: perfil?.nombre || 'Colaborador',
          sede,
          fecha: nowIso.split('T')[0],
          fechaIso: nowIso
        };

        const nuevoHistorialEntry = {
          fecha: nowIso.split('T')[0],
          hora: new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
          descripcion: `🎁 Premio canjeado (${ascMessage})`,
          puntos: -outcome.metaSellos,
          empleado: perfil?.nombre || 'Colaborador',
          nivel: outcome.nextNivel,
          tipo: 'canje'
        };

        tx.update(clientRef, {
          sellos: outcome.remainingSellos,
          nivel: outcome.nextNivel,
          premiosCanjeados: Number(freshData.premiosCanjeados || 0) + 1,
          ultimoCanje: nowIso,
          premiosRecibidos: [...existingPremios, nuevoPremioEntry],
          historial: [...existingHistorial, nuevoHistorialEntry],
          updatedAt: serverTimestamp()
        });

        tx.set(canjeRef, {
          id: canjeId,
          clienteId: selectedClient.id,
          telefono: selectedClient.telefono || freshData.telefono || selectedClient.id,
          nombreCliente: selectedClient.nombre || freshData.nombre || 'Cliente Frecuente',
          premio: outcome.premioTexto,
          nivelAnterior: outcome.previousNivel,
          nivelNuevo: outcome.nextNivel,
          sellosDescontados: outcome.metaSellos,
          metaSellos: outcome.metaSellos,
          sellosRestantes: outcome.remainingSellos,
          sede,
          sedeNombre: SEDES[sede]?.nombre || 'Sede',
          canjeadoPor: perfil?.nombre || 'Colaborador',
          fecha: nowIso,
          timestamp: serverTimestamp()
        });
      });

      if (finalOutcome.nextNivel !== finalOutcome.previousNivel) {
        showToast(
          `🎉 ¡Premio canjeado! ${selectedClient.nombre || 'Cliente'} ascendió a nivel ${finalOutcome.nextLabel} (meta ${finalOutcome.nextMetaSellos} sellos).`,
          'success'
        );
      } else {
        showToast(
          `🎉 ¡Premio Gold canjeado para ${selectedClient.nombre || 'el cliente'}! Ciclo renovado (${finalOutcome.remainingSellos}/${finalOutcome.nextMetaSellos}).`,
          'success'
        );
      }
    } catch (err) {
      console.error('Error al canjear premio:', err);
      showToast('Error al canjear: ' + err.message, 'error');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Revertir Canje Erróneo (Exclusivo Dueño 👑)
  const handleRevertirCanje = async (canje) => {
    if (!isDueno) return;
    const sellosDevolver = Number(canje.sellosDescontados || canje.metaSellos || 6);
    const nivelMsg = canje.nivelAnterior
      ? `\n✓ El cliente regresará a nivel ${canje.nivelAnterior}.`
      : '';

    if (!window.confirm(`¿Revertir y anular el canje de premio de "${canje.nombreCliente}"?\n\n✓ Se devolverán ${sellosDevolver} sellos al cliente.${nivelMsg}\n✓ Se eliminará este registro de auditoría.`)) {
      return;
    }

    try {
      const batch = writeBatch(db);

      // 1. Devolver sellos y nivel previo al cliente
      const clientRef = doc(db, 'clientes_fidelidad', String(canje.clienteId || canje.telefono));
      const revertPayload = {
        sellos: increment(sellosDevolver),
        premiosCanjeados: increment(-1),
        updatedAt: serverTimestamp()
      };
      if (canje.nivelAnterior) {
        revertPayload.nivel = canje.nivelAnterior;
      }
      batch.update(clientRef, revertPayload);

      // 2. Eliminar el registro de canje
      const canjeRef = doc(db, 'canjes_fidelidad', String(canje.id));
      batch.delete(canjeRef);

      await batch.commit();
      showToast(`Canje revertido y ${sellosDevolver} sellos devueltos al cliente`, 'success');
    } catch (err) {
      console.error('Error al revertir canje:', err);
      showToast('Error al revertir: ' + err.message, 'error');
    }
  };

  // Agregar Sello Manual (+1 Visita) preservando stamps/sellos y evaluando meta del nivel
  const handleAgregarSelloManual = async (cliente) => {
    if (!cliente || isProcessingAction) return;
    setIsProcessingAction(true);
    try {
      const clientRef = doc(db, 'clientes_fidelidad', String(cliente.id));
      const nowIso = new Date().toISOString();
      let resultInfo = null;

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(clientRef);
        const freshData = snap.exists() ? { id: snap.id, ...snap.data() } : cliente;
        const config = getLoyaltyConfig(freshData);
        const currentSellos = getClientStamps(freshData);
        const nextSellos = currentSellos + 1;
        const existingHistorial = Array.isArray(freshData.historial) ? freshData.historial : [];

        const entry = {
          fecha: nowIso.split('T')[0],
          hora: new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
          descripcion: '+1 sello asignado manualmente',
          puntos: 1,
          empleado: perfil?.nombre || 'Colaborador',
          nivel: config.nivel,
          tipo: 'manual'
        };

        tx.update(clientRef, {
          sellos: nextSellos,
          nivel: config.nivel,
          totalVisitas: Number(freshData.totalVisitas || 0) + 1,
          ultimaVisita: nowIso,
          historial: [...existingHistorial, entry],
          updatedAt: serverTimestamp()
        });

        resultInfo = {
          nombre: freshData.nombre || cliente.nombre || cliente.telefono,
          nextSellos,
          metaSellos: config.metaSellos,
          label: config.label,
          unlocked: currentSellos < config.metaSellos && nextSellos >= config.metaSellos,
          ready: nextSellos >= config.metaSellos
        };
      });

      if (resultInfo?.unlocked) {
        showToast(
          `🎁 ¡${resultInfo.nombre} completó ${resultInfo.nextSellos}/${resultInfo.metaSellos} sellos (${resultInfo.label})! Ya puede canjear su premio.`,
          'success'
        );
      } else {
        showToast(
          `+1 Sello asignado a ${resultInfo?.nombre} (${resultInfo?.nextSellos}/${resultInfo?.metaSellos} • ${resultInfo?.label})`,
          'success'
        );
      }
    } catch (err) {
      console.error('Error al agregar sello:', err);
      showToast('Error: ' + err.message, 'error');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Eliminar Cliente (Exclusivo Dueño 👑)
  const handleDeleteClient = async (cliente) => {
    if (!isDueno) return;
    if (!window.confirm(`¿Estás seguro de eliminar permanentemente al cliente "${cliente.nombre}" (${cliente.telefono})?`)) {
      return;
    }

    try {
      await deleteDoc(doc(db, 'clientes_fidelidad', String(cliente.id)));
      if (selectedClient?.id === cliente.id) setSelectedClient(null);
      showToast('Cliente eliminado del programa de fidelidad', 'success');
    } catch (err) {
      console.error('Error al eliminar cliente:', err);
      showToast('Error: ' + err.message, 'error');
    }
  };

  // Abrir Modal de Edición de Cliente (Exclusivo Dueño 👑)
  const handleOpenEditClient = (cliente) => {
    setEditingClient(cliente);
    setEditClientName(cliente.nombre || '');
    setEditClientPhone(cliente.telefono || '');
    setEditClientSellos(getClientStamps(cliente));
    setEditClientBirthday(cliente.cumpleanos || '');
    setEditClientLevel(normalizeLoyaltyLevel(cliente));
  };

  // Guardar Cambios del Cliente
  const handleSaveEditClient = async (e) => {
    e.preventDefault();
    if (!editingClient || !isDueno) return;

    try {
      const cliRef = doc(db, 'clientes_fidelidad', String(editingClient.id));
      const normalizedNivel = normalizeLoyaltyLevel(editClientLevel);
      const parsedSellos = Math.max(0, parseInt(editClientSellos, 10) || 0);

      await updateDoc(cliRef, {
        nombre: editClientName.trim() || 'Cliente Frecuente',
        telefono: editClientPhone.trim(),
        sellos: parsedSellos,
        cumpleanos: editClientBirthday.trim(),
        nivel: normalizedNivel,
        editadoPor: perfil.nombre,
        updatedAt: serverTimestamp()
      });

      showToast('Datos y nivel del cliente actualizados', 'success');
      setEditingClient(null);
    } catch (err) {
      console.error('Error al editar cliente:', err);
      showToast('Error al editar: ' + err.message, 'error');
    }
  };

  // Crear cliente manualmente
  const handleCreateClient = async (e) => {
    e.preventDefault();
    const phone = newClientPhone.trim().replace(/\D/g, '');
    if (phone.length !== 9) {
      showToast('El teléfono debe tener 9 dígitos', 'error');
      return;
    }

    try {
      const cliRef = doc(db, 'clientes_fidelidad', phone);
      const normalizedNivel = normalizeLoyaltyLevel(newClientLevel);
      const newCli = {
        id: phone,
        telefono: phone,
        nombre: newClientName.trim() || 'Cliente Frecuente',
        cumpleanos: newClientBirthday.trim(),
        nivel: normalizedNivel,
        sellos: 1,
        totalVisitas: 1,
        premiosCanjeados: 0,
        totalGastado: 0,
        fechaRegistro: new Date().toISOString(),
        sedeRegistro: SEDES[sede]?.nombre || 'Sede',
        historial: [
          {
            fecha: new Date().toISOString().split('T')[0],
            hora: new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
            descripcion: 'Registro inicial (+1 sello de bienvenida)',
            puntos: 1,
            empleado: perfil?.nombre || 'Colaborador',
            nivel: normalizedNivel,
            tipo: 'registro'
          }
        ],
        premiosRecibidos: []
      };
      await setDoc(cliRef, newCli);
      setSelectedClient(newCli);
      setShowNewClientModal(false);
      setNewClientPhone('');
      setNewClientName('');
      setNewClientBirthday('');
      setNewClientLevel('CLASICA');
      showToast(`¡Cliente ${newCli.nombre} registrado con 1 sello de bienvenida!`, 'success');
    } catch (err) {
      console.error('Error al crear cliente:', err);
      showToast('Error: ' + err.message, 'error');
    }
  };

  return (
    <div className="pb-28 max-w-7xl mx-auto px-4 pt-4">
      {/* Banner Superior */}
      <div className="bg-gradient-to-r from-purple-700 via-brand-600 to-pink-600 rounded-3xl p-6 text-white shadow-lg shadow-purple-900/20 mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center text-2xl shadow-inner">
              🎁
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-pink-200 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/20">
                  Dolciangel Rewards
                </span>
                {isDueno && (
                  <span className="text-[10px] font-extrabold bg-gold-400 text-slate-950 px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                    <Crown className="w-3 h-3" />
                    <span>Modo Dueño</span>
                  </span>
                )}
              </div>
              <h2 className="text-xl md:text-2xl font-serif font-bold mt-1">
                Programa de Clientes & Fidelidad
              </h2>
              <p className="text-xs text-pink-100 mt-0.5 font-medium">
                Clásica: premio en la 7ma • Black: premio en la 10ma • Gold: premio en la 14va
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowNewClientModal(true)}
            className="px-4 py-2.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 font-extrabold text-xs shadow-md transition-all active:scale-95 flex items-center gap-1.5 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>+ Nuevo Cliente</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Columna Izquierda: Buscador y Lista de Clientes */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-pink-100 shadow-sm">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2">
              Buscar Cliente por Teléfono o Nombre
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchPhone}
                onChange={(e) => setSearchPhone(e.target.value)}
                placeholder="Ingresa 9 dígitos o nombre..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:border-brand-500 bg-slate-50"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="p-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 flex justify-between items-center">
              <span>Clientes ({filteredClients.length})</span>
              <span>Sellos</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {filteredClients.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No se encontraron clientes registrados
                </div>
              ) : (
                filteredClients.map((cli) => {
                  const isSelected = selectedClient?.id === cli.id;
                  const cliConfig = getLoyaltyConfig(cli);
                  const sellosCount = getClientStamps(cli);
                  const canRedeem = sellosCount >= cliConfig.metaSellos;

                  return (
                    <button
                      key={cli.id}
                      onClick={() => setSelectedClient(cli)}
                      className={`w-full p-3 text-left transition-colors flex items-center justify-between text-xs ${
                        isSelected ? 'bg-pink-50/80 font-bold border-l-4 border-brand-600' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                          cliConfig.nivel === 'GOLD'
                            ? 'bg-amber-200 text-amber-950'
                            : cliConfig.nivel === 'BLACK'
                            ? 'bg-slate-900 text-amber-300'
                            : 'bg-purple-100 text-purple-700'
                        }`}>
                          {cli.nombre ? cli.nombre.charAt(0).toUpperCase() : 'C'}
                        </div>
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 block truncate">
                            {cli.nombre || 'Cliente Frecuente'}
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span className="text-[11px] text-slate-500 font-mono">
                              {cli.telefono}
                            </span>
                            <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-md uppercase ${cliConfig.badgeStyle}`}>
                              {cliConfig.label}
                            </span>
                            {cli.cumpleanos && (
                              <span className="text-[10px] bg-pink-100 text-pink-700 font-bold px-1.5 py-0.2 rounded-md flex items-center gap-0.5">
                                🎂 {cli.cumpleanos}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                        {canRedeem && (
                          <span className="text-[10px] font-extrabold bg-gold-400/20 text-gold-700 border border-gold-400/40 px-1.5 py-0.5 rounded-full animate-pulse">
                            ¡Premio!
                          </span>
                        )}
                        <span className={`font-extrabold text-xs sm:text-sm px-2 py-0.5 rounded-lg whitespace-nowrap ${
                          canRedeem ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {sellosCount}/{cliConfig.metaSellos}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Columna Derecha / Central: Tarjeta Digital de Fidelidad & Canje */}
        <div className="lg:col-span-2 space-y-6">
          {selectedClient ? (
            <div className="bg-white rounded-3xl p-6 border border-pink-200 shadow-md relative overflow-hidden">
              <div className="absolute top-0 right-0 w-36 h-36 bg-gradient-to-bl from-pink-100 to-transparent rounded-full -mr-10 -mt-10 pointer-events-none" />

              {/* Encabezado del Cliente con Nombre Completo y Cumpleaños */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-100 px-3 py-0.5 rounded-full border border-purple-200">
                      Tarjeta de Fidelidad Activa
                    </span>
                    <span className={`text-xs font-extrabold uppercase px-3 py-0.5 rounded-full ${selectedConfig.headerBadgeStyle}`}>
                      Nivel {selectedConfig.label} • Meta {selectedConfig.metaSellos}
                    </span>
                  </div>

                  <h3 className="text-2xl font-serif font-bold text-slate-900 mt-1">
                    {selectedClient.nombre || 'Cliente Frecuente'}
                  </h3>

                  <div className="flex items-center gap-3 text-xs text-slate-500 mt-1 flex-wrap">
                    <span className="flex items-center gap-1 font-mono font-bold text-slate-700">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {selectedClient.telefono}
                    </span>
                    <span>•</span>
                    <span className="font-semibold text-brand-700 flex items-center gap-1">
                      🎂 Cumpleaños: {selectedClient.cumpleanos || 'No registrado'}
                    </span>
                    <span>•</span>
                    <span>Registrado en {selectedClient.sedeRegistro || 'Dolciangel'}</span>
                  </div>
                </div>

                {/* Acciones principales de la tarjeta */}
                <div className="flex items-center gap-2 flex-wrap">
                  {/* BOTÓN VER HISTORIAL */}
                  <button
                    onClick={() => setShowHistoryModal(true)}
                    className="px-3.5 py-2.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 font-extrabold text-xs border border-purple-200 transition-all flex items-center gap-1.5 shadow-sm active:scale-95 min-h-[42px]"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>📜 Ver Historial</span>
                  </button>

                  {/* +1 Sello */}
                  <button
                    onClick={() => handleAgregarSelloManual(selectedClient)}
                    disabled={isProcessingAction}
                    className="px-4 py-2.5 rounded-xl bg-pink-50 hover:bg-pink-100 disabled:opacity-50 text-brand-700 font-extrabold text-xs border border-pink-200 transition-all flex items-center gap-1.5 shadow-sm active:scale-95 min-h-[42px]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+1 Sello</span>
                  </button>

                  {/* ACCIONES EXCLUSIVAS DEL DUEÑO 👑 */}
                  {isDueno && (
                    <>
                      <button
                        onClick={() => handleOpenEditClient(selectedClient)}
                        title="Editar cliente (Solo Dueño)"
                        className="p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-all shadow-sm min-h-[42px] min-w-[42px] flex items-center justify-center"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteClient(selectedClient)}
                        title="Eliminar cliente (Solo Dueño)"
                        className="p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-all shadow-sm min-h-[42px] min-w-[42px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Sellos Visuales Dinámicos (7 Clásica / 10 Black / 14 Gold) */}
              <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200 mb-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3.5">
                  <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                    SELLOS ACUMULADOS: {selectedSellos} DE {selectedConfig.metaSellos}
                  </span>
                  <span className="text-xs font-extrabold text-brand-700">
                    {selectedCanRedeem
                      ? '¡Completado para canjear!'
                      : `Faltan ${selectedConfig.metaSellos - selectedSellos} sello(s) para premio`}
                  </span>
                </div>

                <div
                  className={`grid gap-2 sm:gap-3 ${
                    selectedConfig.metaSellos === 7
                      ? 'grid-cols-4 sm:grid-cols-7'
                      : 'grid-cols-4 sm:grid-cols-5 lg:grid-cols-7'
                  }`}
                >
                  {Array.from({ length: selectedConfig.metaSellos }, (_, idx) => idx + 1).map((num) => {
                    const isStamped = selectedSellos >= num;
                    const isPrizeSlot = num === selectedConfig.metaSellos;

                    return (
                      <div
                        key={num}
                        className={`aspect-square rounded-2xl flex flex-col items-center justify-center p-1.5 sm:p-2 text-center transition-all ${
                          isStamped
                            ? isPrizeSlot
                              ? 'bg-gradient-to-tr from-amber-500 via-yellow-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/30 scale-[1.03] ring-2 ring-amber-300'
                              : selectedConfig.nivel === 'BLACK'
                              ? 'bg-gradient-to-tr from-slate-900 to-slate-700 text-amber-300 shadow-md shadow-slate-900/25'
                              : selectedConfig.nivel === 'GOLD'
                              ? 'bg-gradient-to-tr from-amber-500 to-yellow-500 text-amber-950 shadow-md shadow-amber-500/25'
                              : 'bg-gradient-to-tr from-brand-700 to-pink-500 text-white shadow-md shadow-brand-500/25'
                            : isPrizeSlot
                            ? 'bg-amber-50 border-2 border-dashed border-amber-400 text-amber-700'
                            : 'bg-white border-2 border-dashed border-slate-200 text-slate-300'
                        }`}
                      >
                        <span className="text-lg sm:text-xl leading-none mb-1">
                          {isStamped ? (isPrizeSlot ? '🎁' : '🧁') : isPrizeSlot ? '🎁' : '⭕'}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold leading-tight ${
                            isStamped
                              ? selectedConfig.nivel === 'GOLD' || isPrizeSlot
                                ? 'text-slate-950'
                                : 'text-white'
                              : isPrizeSlot
                              ? 'text-amber-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {isPrizeSlot ? '¡Premio!' : `Sello ${num}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Botón de Canje de Premio */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-pink-50 border border-amber-200">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gold-500 text-slate-950 flex items-center justify-center text-xl shadow-sm shrink-0">
                    🎁
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">
                      Canje de Porción Gratis ({selectedConfig.label})
                    </h4>
                    <p className="text-xs text-slate-600">
                      {selectedConfig.siguienteNivel !== selectedConfig.nivel
                        ? `Al canjear obtienes 1 porción gratis y asciendes automáticamente a Nivel ${selectedNextConfig.label} (${selectedNextConfig.metaSellos} sellos).`
                        : 'Al canjear obtienes 1 porción gratis y continúas acumulando en Nivel Gold (ciclos de 14 sellos).'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleCanjearPremio}
                  disabled={!selectedCanRedeem || isProcessingAction}
                  className={`px-5 py-3.5 rounded-xl font-extrabold text-xs shadow-md transition-all flex items-center justify-center gap-2 whitespace-nowrap active:scale-95 min-h-[46px] ${
                    selectedCanRedeem && !isProcessingAction
                      ? 'bg-gradient-to-r from-gold-500 to-amber-600 text-slate-950 shadow-gold-500/30 cursor-pointer animate-pulse'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Award className="w-4 h-4" />
                  <span>🎁 Canjear Premio</span>
                </button>
              </div>

              {/* Estadísticas históricas del cliente */}
              <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 text-center text-xs">
                <div>
                  <span className="text-slate-400 block">Total Visitas:</span>
                  <span className="font-extrabold text-slate-800 text-sm">{selectedClient.totalVisitas || 0}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Premios Canjeados:</span>
                  <span className="font-extrabold text-purple-700 text-sm">{selectedClient.premiosCanjeados || 0}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Total Consumido:</span>
                  <span className="font-extrabold text-brand-700 text-sm">
                    S/ {(selectedClient.totalGastado || 0).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-10 border border-pink-100 shadow-sm text-center">
              <div className="w-16 h-16 rounded-full bg-pink-50 text-brand-700 mx-auto flex items-center justify-center text-3xl mb-3">
                🎁
              </div>
              <h3 className="font-serif font-bold text-lg text-slate-800">
                Selecciona un cliente de la lista o busca por número
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Ingresa el celular del cliente para ver sus sellos acumulados y autorizar canjes de premios.
              </p>
            </div>
          )}

          {/* Historial de Canjes Auditados */}
          <div className="bg-white rounded-2xl border border-pink-100 shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-purple-600" />
                <span>Auditoría de Canjes Realizados</span>
              </h4>
              <span className="text-xs text-slate-400">{canjesAuditados.length} canjes</span>
            </div>

            <div className="p-3 divide-y divide-slate-100 max-h-[240px] overflow-y-auto">
              {canjesAuditados.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-4">
                  No hay canjes registrados recientemente
                </p>
              ) : (
                canjesAuditados.map((canje) => (
                  <div key={canje.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-900 block">
                        {canje.nombreCliente} ({canje.telefono})
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {canje.premio} • Por {canje.canjeadoPor} en {canje.sedeNombre}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-400">
                        {canje.fecha ? new Date(canje.fecha).toLocaleDateString('es-PE') : ''}
                      </span>

                      {/* Botón Revertir (Solo Dueño 👑) */}
                      {isDueno && (
                        <button
                          onClick={() => handleRevertirCanje(canje)}
                          title="Revertir canje y devolver sellos (Solo Dueño)"
                          className="p-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: VER HISTORIAL DE CONSUMO Y PREMIOS DEL CLIENTE */}
      {showHistoryModal && selectedClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-pink-100 w-full max-w-xl max-h-[90vh] flex flex-col">
            {/* Encabezado del Modal */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-100 px-2.5 py-0.5 rounded-full">
                    Historial del Cliente
                  </span>
                  <span className={`text-xs font-extrabold uppercase px-2.5 py-0.5 rounded-full ${selectedConfig.badgeStyle}`}>
                    {selectedConfig.label}
                  </span>
                </div>
                <h3 className="font-serif font-bold text-xl text-slate-900 mt-1">
                  {selectedClient.nombre || 'Cliente Frecuente'}
                </h3>
                <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                  <span className="font-mono font-bold text-slate-700">📱 {selectedClient.telefono}</span>
                  <span>•</span>
                  <span className="text-pink-600 font-bold">🎂 Cumpleaños: {selectedClient.cumpleanos || 'No registrado'}</span>
                </div>
              </div>

              <button
                onClick={() => setShowHistoryModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumen rápido de métricas del cliente */}
            <div className="grid grid-cols-3 gap-2 py-3 border-b border-slate-100 text-center text-xs">
              <div className="bg-purple-50/60 p-2 rounded-xl">
                <span className="text-slate-500 text-[10px] block">Sellos Actuales</span>
                <span className="text-base font-extrabold text-purple-700">
                  {selectedSellos} / {selectedConfig.metaSellos}
                </span>
              </div>
              <div className="bg-brand-50/60 p-2 rounded-xl">
                <span className="text-slate-500 text-[10px] block">Visitas Registradas</span>
                <span className="text-base font-extrabold text-brand-700">{selectedClient.totalVisitas || 0}</span>
              </div>
              <div className="bg-amber-50/60 p-2 rounded-xl">
                <span className="text-slate-500 text-[10px] block">Premios Canjeados</span>
                <span className="text-base font-extrabold text-amber-800">{selectedClient.premiosCanjeados || 0}</span>
              </div>
            </div>

            {/* Contenido con Scroll: Historial de Visitas y Premios */}
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {/* Sección 1: Visitas / Puntos */}
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand-600" />
                  <span>Historial de Visitas & Puntos ({Array.isArray(selectedClient.historial) ? selectedClient.historial.length : 0})</span>
                </h4>

                {Array.isArray(selectedClient.historial) && selectedClient.historial.length > 0 ? (
                  <div className="space-y-2">
                    {selectedClient.historial.map((item, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-slate-900 block">
                            {item.descripcion || '+1 punto por postre'}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Atendido por: {item.empleado || 'Colaborador'} {item.nivel ? `• Nivel ${item.nivel}` : ''}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="font-extrabold text-emerald-700 block">
                            +{item.puntos || 1} pt.
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {item.fecha} {item.hora ? `• ${item.hora}` : ''}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50 rounded-xl text-center text-xs text-slate-400">
                    No hay visitas detalladas en el historial previo de este cliente
                  </div>
                )}
              </div>

              {/* Sección 2: Premios Recibidos */}
              {Array.isArray(selectedClient.premiosRecibidos) && selectedClient.premiosRecibidos.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-gold-500" />
                    <span>Premios Reclamados ({selectedClient.premiosRecibidos.length})</span>
                  </h4>
                  <div className="space-y-2">
                    {selectedClient.premiosRecibidos.map((pr, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-amber-50/60 border border-amber-100 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-amber-950 block">
                            {pr.premio || pr.descripcion || '1 Porción de Torta Gratis'}
                          </span>
                          <span className="text-[11px] text-amber-800">
                            Entregado por: {pr.empleado || 'Dolciangel'}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {pr.fecha}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
              >
                Cerrar Historial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar Cliente (Solo Dueño 👑) */}
      {editingClient && isDueno && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-pink-100 w-full max-w-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif font-bold text-lg text-slate-900 flex items-center gap-2">
                <Crown className="w-4 h-4 text-gold-500" />
                <span>Editar Cliente</span>
              </h3>
              <button onClick={() => setEditingClient(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditClient} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nombre Completo</label>
                <input
                  type="text"
                  value={editClientName}
                  onChange={(e) => setEditClientName(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Teléfono (9 dígitos)</label>
                <input
                  type="tel"
                  maxLength={9}
                  value={editClientPhone}
                  onChange={(e) => setEditClientPhone(e.target.value.replace(/\D/g, ''))}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Cumpleaños (ej. 04-01 o 15/05)</label>
                <input
                  type="text"
                  value={editClientBirthday}
                  onChange={(e) => setEditClientBirthday(e.target.value)}
                  placeholder="DD-MM"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nivel del Cliente</label>
                <select
                  value={editClientLevel}
                  onChange={(e) => setEditClientLevel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:border-brand-500"
                >
                  {LOYALTY_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Sellos Acumulados (Meta del nivel: {getLoyaltyConfig(editClientLevel).metaSellos} sellos)
                </label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={editClientSellos}
                  onChange={(e) => setEditClientSellos(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-purple-700 focus:outline-none focus:border-brand-500"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Ajuste manual de sellos acumulados (sin límite fijo de 6)
                </span>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingClient(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold shadow-md shadow-brand-700/20"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Crear Nuevo Cliente */}
      {showNewClientModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-pink-100 w-full max-w-sm">
            <h3 className="font-serif font-bold text-lg text-slate-900">
              Nuevo Cliente de Fidelidad
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Registra al cliente para empezar a acumular sellos de porciones gratis.
            </p>

            <form onSubmit={handleCreateClient} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Número de Celular (9 dígitos) *
                </label>
                <input
                  type="tel"
                  maxLength={9}
                  value={newClientPhone}
                  onChange={(e) => setNewClientPhone(e.target.value.replace(/\D/g, ''))}
                  placeholder="9XXXXXXXX"
                  required
                  autoFocus
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Nombre Completo del Cliente
                </label>
                <input
                  type="text"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Ej. Valeria Mendoza"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Cumpleaños (Opcional, ej. 04-01)
                </label>
                <input
                  type="text"
                  value={newClientBirthday}
                  onChange={(e) => setNewClientBirthday(e.target.value)}
                  placeholder="DD-MM"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewClientModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-md shadow-brand-700/20"
                >
                  Registrar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
