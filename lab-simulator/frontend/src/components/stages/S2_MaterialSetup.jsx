import { useState, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import useSimulatorStore from '../../store/useSimulatorStore';
import { INSTRUMENTS, REAGENTS, DISTRACTORS } from '../../data/catalog';
import ToolStand from '../ui/ToolStand';
import LabBench from '../ui/LabBench';
import Button from '../common/Button';
import * as api from '../../api/client';
import '../../styles/stages.css';

// Placement grid: items stand ON the table top (a trapezoid from 55 % to 92 % of
// the canvas height, see ui/LabBench) in a back row and a front row; overflow
// rows stack behind. Must match LabBench's ITEM_W / foot offset.
const ITEM_W = 120;
const ITEM_FOOT_Y = 114; // y of the ground shadow inside a bench item
function nextPosition(existingItems, { width, height }) {
  const padX = 8;
  const topY = height * 0.55;
  const botY = height * 0.92;
  const left = width * 0.12 + 10;
  const right = width * 0.88 - 10;
  const cols = Math.max(1, Math.floor((right - left + padX) / (ITEM_W + padX)));
  const n = existingItems.length;
  const col = n % cols;
  const row = Math.floor(n / cols);
  // Row 0 = back of the table, row 1 = front edge, then rows behind the table.
  const baseline = row === 0 ? topY + (botY - topY) * 0.32
    : row === 1 ? topY + (botY - topY) * 0.9
      : topY - 10 - (row - 2) * 120;
  // Center the grid on the table instead of hugging the left edge.
  const gridWidth = cols * ITEM_W + (cols - 1) * padX;
  const startX = left + Math.max(0, (right - left - gridWidth) / 2);
  return { x: startX + col * (ITEM_W + padX), y: baseline - ITEM_FOOT_Y };
}

// Backend validation messages carry catalog IDs ("Faltan reactivos: KSCN-008M");
// show the material names the student actually sees on the shelf instead.
const ALL_ITEMS = { ...INSTRUMENTS, ...DISTRACTORS, ...REAGENTS };
function prettifyIds(message) {
  return String(message).replace(/\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b/g, (id) => ALL_ITEMS[id]?.name || id);
}

export default function S2_MaterialSetup() {
  const navigate = useNavigate();
  const {
    practiceConfig, practiceId, sessionId,
    selectedInstruments, selectedReagents,
    toggleInstrument, toggleReagent,
    setMaterialsCorrect, setCurrentStage,
  } = useSimulatorStore();

  const [errors, setErrors] = useState([]);
  const [verified, setVerified] = useState(false);
  // Track items on the bench canvas: { id, name, kind, x, y }
  const [benchItems, setBenchItems] = useState([]);
  // Real canvas size, reported by LabBench's ResizeObserver (used to be a
  // constant 700 px, so the grid ignored the actual bench width).
  const benchSizeRef = useRef({ width: 700, height: 620 });
  const handleBenchResize = useCallback((size) => { benchSizeRef.current = size; }, []);

  // Alternative groups: the student picks exactly ONE option per group
  // (e.g. P3: one volumetric pipette of 10, 20 or 25 mL).
  const alternativeGroups = practiceConfig?.instrumentAlternatives || [];

  // Build available items (correct + alternatives + distractors, shuffled once)
  const allInstruments = useMemo(() => {
    if (!practiceConfig) return [];
    const all = { ...INSTRUMENTS, ...DISTRACTORS };
    const altIds = (practiceConfig.instrumentAlternatives || []).flatMap((g) => g.options || []);
    const ids = [
      ...(practiceConfig.requiredInstruments || []),
      ...altIds,
      ...(practiceConfig.distractorInstruments || []),
    ];
    return ids
      .map((id) => ({ id, ...all[id] }))
      .filter((i) => i.name)
      .sort(() => Math.random() - 0.5);
  }, [practiceConfig]);

  const allReagents = useMemo(() => {
    if (!practiceConfig) return [];
    const ids = [...(practiceConfig.requiredReagents || []), ...(practiceConfig.distractorReagents || [])];
    return ids
      .map((id) => ({ id, ...REAGENTS[id] }))
      .filter((r) => r.name)
      .sort(() => Math.random() - 0.5);
  }, [practiceConfig]);

  const totalRequired = (practiceConfig?.requiredInstruments?.length || 0)
    + alternativeGroups.length
    + (practiceConfig?.requiredReagents?.length || 0);
  const totalSelected = selectedInstruments.length + selectedReagents.length;

  // Resolve item info for the bench
  const getItemInfo = useCallback((id) => {
    const all = { ...INSTRUMENTS, ...DISTRACTORS, ...REAGENTS };
    const entry = all[id];
    return {
      name: entry?.name || id,
      iconKey: entry?.icon || entry?.category || null,
    };
  }, []);

  // Add item (from click or drop)
  const handleAdd = useCallback((id, kind, x, y) => {
    // Read the live store state (not the render closure): two quick clicks in a
    // row used to see stale selections and stack items on the same spot.
    const store = useSimulatorStore.getState();
    const alreadySelected = kind === 'instrument'
      ? store.selectedInstruments.includes(id)
      : store.selectedReagents.includes(id);
    if (alreadySelected) return;

    // Toggle in store
    if (kind === 'instrument') toggleInstrument(id);
    else toggleReagent(id);

    // Add to bench canvas — position computed from the latest item list
    const info = getItemInfo(id);
    setBenchItems((prev) => {
      if (prev.some((item) => item.id === id)) return prev;
      const pos = (x != null && y != null)
        ? { x, y }
        : nextPosition(prev, benchSizeRef.current);
      return [...prev, { id, name: info.name, kind, iconKey: info.iconKey, ...pos }];
    });
    setVerified(false);
    setErrors([]);
  }, [toggleInstrument, toggleReagent, getItemInfo]);

  // Add from sidebar click
  const handleAddFromStand = useCallback((id, kind) => {
    handleAdd(id, kind);
  }, [handleAdd]);

  // Add from HTML5 drop on canvas
  const handleAddFromDrop = useCallback((id, kind, x, y) => {
    handleAdd(id, kind, x, y);
  }, [handleAdd]);

  // Remove item (double-click on canvas)
  const handleRemove = useCallback((id, kind) => {
    if (kind === 'instrument') toggleInstrument(id);
    else toggleReagent(id);
    setBenchItems((prev) => prev.filter((item) => item.id !== id));
    setVerified(false);
    setErrors([]);
  }, [toggleInstrument, toggleReagent]);

  // Move item on canvas
  const handleMoveItem = useCallback((id, x, y) => {
    setBenchItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, x, y } : item))
    );
  }, []);

  const handleVerify = async () => {
    try {
      // Live store state, so a selection made just before clicking is included.
      const { selectedInstruments: inst, selectedReagents: reag } = useSimulatorStore.getState();
      const result = await api.updateMaterials(sessionId, inst, reag);
      if (result.materials_correct) {
        setMaterialsCorrect(true);
        setVerified(true);
        setErrors([]);
      } else {
        setMaterialsCorrect(false);
        setVerified(false);
        setErrors((result.errors || ['La selección de materiales no es correcta']).map(prettifyIds));
      }
    } catch (e) {
      setErrors([e.message]);
    }
  };

  const handleNext = () => {
    setCurrentStage(3);
    navigate(`/practice/${practiceId}/stage/3`);
  };

  if (!practiceConfig) return <div className="stage-container"><p>No hay práctica seleccionada</p></div>;

  return (
    <div className="stage-container">
      <div className="stage-header">
        <h2>Etapa 2: Preparación de Materiales</h2>
        <p>
          Arrastra los instrumentos y reactivos desde el estante hacia la mesa de trabajo.
          {' '}{totalSelected} de {totalRequired} materiales seleccionados.
        </p>
        {alternativeGroups.length > 0 && (
          <div style={{
            marginTop: '8px', padding: '8px 14px',
            background: '#EFF6FF', borderRadius: 'var(--radius-md)',
            border: '1px solid #BFDBFE', fontSize: '0.85rem', color: '#1D4ED8',
          }}>
            {alternativeGroups.map((g) => (
              <p key={g.id || g.label} style={{ margin: '2px 0' }}>{g.label}</p>
            ))}
          </div>
        )}
      </div>

      <div className="s2-lab-layout">
        <ToolStand
          instruments={allInstruments}
          reagents={allReagents}
          selectedInstruments={selectedInstruments}
          selectedReagents={selectedReagents}
          onAdd={handleAddFromStand}
        />

        <div className="s2-main-area">
          <LabBench
            benchItems={benchItems}
            onAddFromDrop={handleAddFromDrop}
            onRemove={handleRemove}
            onMoveItem={handleMoveItem}
            onResize={handleBenchResize}
          />

          {errors.length > 0 && (
            <div style={{
              padding: '12px', background: '#FEF2F2',
              borderRadius: 'var(--radius-md)', border: '1px solid #FECACA',
            }}>
              {errors.map((e, i) => (
                <p key={i} style={{ color: 'var(--color-error)', fontSize: '0.85rem', margin: '4px 0' }}>{e}</p>
              ))}
            </div>
          )}

          {verified && (
            <div style={{
              padding: '12px', background: '#F0FDF4',
              borderRadius: 'var(--radius-md)', border: '1px solid #BBF7D0',
              color: 'var(--color-success)', fontWeight: 500, fontSize: '0.9rem',
            }}>
              Selección correcta de materiales
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px' }}>
            <Button onClick={handleVerify} variant="outline" style={{ flex: 1 }}>
              Verificar selección
            </Button>
            <Button onClick={handleNext} disabled={!verified} style={{ flex: 1 }}>
              Continuar
            </Button>
          </div>
        </div>
      </div>

      <p style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '8px', textAlign: 'center' }}>
        Doble clic sobre un material en la mesa para retirarlo
      </p>
    </div>
  );
}
