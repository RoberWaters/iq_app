import { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useSimulatorStore from '../../store/useSimulatorStore';
import * as api from '../../api/client';
import MeasurementBench from '../canvas/MeasurementBench';
import PipetteBench from '../canvas/PipetteBench';
import BottleBench from '../canvas/BottleBench';
import useElementWidth from '../../hooks/useElementWidth';
import AnalyticalBalance from '../canvas/AnalyticalBalance';
import Button from '../common/Button';
import { INSTRUMENTS } from '../../data/catalog';
import { getFlaskCapacity } from '../../utils/flaskCapacity';
import '../../styles/stages.css';

// Sample labels for mass measurement (fat samples, solid reagents)
const SAMPLE_LABELS = {
  'GRASA-G1': 'Grasa G1',
  'GRASA-G2': 'Grasa G2',
  'GRASA-G3': 'Grasa G3',
  'MGCL2-6H2O': 'MgCl₂·6H₂O',
};

// Jar colors on the balance shelf (fats are cream; MgCl₂ is white crystalline)
const SAMPLE_COLORS = {
  'GRASA-G1': '#F5E6C8',
  'GRASA-G2': '#F5E6C8',
  'GRASA-G3': '#F5E6C8',
  'MGCL2-6H2O': '#F4F6F8',
};

export default function S3_Measurement() {
  const navigate = useNavigate();
  const {
    practiceConfig, practiceId, sessionId, selectedInstruments,
    setMeasurement, setSelectedSampleId, setCurrentStage,
  } = useSimulatorStore();
  const measurement = practiceConfig?.measurement;
  const isFixed = measurement?.fixedValue === true;
  const isMass = measurement?.type === 'mass';
  const isBottle = measurement?.source === 'bottle';

  // When the practice offers several volumetric pipettes (P3: 10/20/25 mL),
  // the volume delivered is the capacity of the pipette chosen in Stage 2.
  const chosenPipetteId = measurement?.pipetteOptions?.find(
    (id) => selectedInstruments.includes(id)
  ) || null;
  const fixedVolume = chosenPipetteId
    ? (INSTRUMENTS[chosenPipetteId]?.capacity || measurement?.defaultValue || 10)
    : (measurement?.defaultValue || 10);

  const [volume, setVolume] = useState(isFixed ? fixedVolume : 0);
  const [confirmed, setConfirmed] = useState(false);
  const [isFilling, setIsFilling] = useState(false);

  // Mass measurement state (P2) — pan starts empty; the student drags a fat
  // onto it from the "Muestras" shelf in the AnalyticalBalance canvas.
  const [selectedSample, setSelectedSample] = useState(null);
  const massMin = measurement?.range?.[0] || 0.850;
  const massMax = measurement?.range?.[1] || 1.150;
  const massDefault = measurement?.defaultValue || 1.000;

  // Each fat keeps its own weight — they are NOT unified. Map keyed by sampleId.
  const [masses, setMasses] = useState(() =>
    Object.fromEntries((measurement?.sampleOptions || []).map(id => [id, massDefault]))
  );
  const mass = selectedSample ? (masses[selectedSample] ?? massDefault) : massDefault;

  // TARE workflow: the student places the weighing paper on the pan, presses
  // TARE (display zeroes with the paper's mass), then adds the sample — the
  // display then reads the net sample mass. "Registrar pesada" only unlocks
  // when the balance was tared with the paper alone (net reading = sample mass).
  const VESSEL_MASS = 0.5231; // g — papel de pesada
  const [vesselOn, setVesselOn] = useState(false);
  const [tareOffset, setTareOffset] = useState(0);
  const [canvasRef, canvasWidth] = useElementWidth(460, 400);
  const grossMass = (vesselOn ? VESSEL_MASS : 0) + (selectedSample ? mass : 0);
  const displayedMass = grossMass - tareOffset;
  const isTared = tareOffset !== 0;
  const isProperlyTared = vesselOn && tareOffset === VESSEL_MASS;
  const taredOverVessel = isTared && tareOffset > VESSEL_MASS;
  const handleTare = () => {
    if (confirmed) return;
    setTareOffset(grossMass);
  };
  const setMassForSelected = (updater) => {
    if (!selectedSample) return;
    setMasses(prev => {
      const current = prev[selectedSample] ?? massDefault;
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [selectedSample]: next };
    });
  };

  const fillInterval = useRef(null);

  const minVal = measurement?.range?.[0] || 10;
  const maxVal = measurement?.range?.[1] || 250;

  // Hold-to-fill logic (only for interactive mode)
  const fillIncrement = maxVal <= 25 ? 0.5 : maxVal <= 100 ? 1 : 2;
  const startFilling = useCallback(() => {
    if (confirmed || fillInterval.current || isFixed) return;
    setIsFilling(true);
    fillInterval.current = setInterval(() => {
      setVolume(prev => {
        const next = prev + fillIncrement;
        return next > maxVal ? maxVal : Math.round(next * 10) / 10;
      });
    }, 100);
  }, [confirmed, maxVal, isFixed, fillIncrement]);

  const stopFilling = useCallback(() => {
    setIsFilling(false);
    if (fillInterval.current) {
      clearInterval(fillInterval.current);
      fillInterval.current = null;
    }
  }, []);

  // Safety net: always stop filling on any pointer/mouse release globally
  useEffect(() => {
    if (isFixed) return;
    const handleGlobalUp = () => stopFilling();
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('mouseup', handleGlobalUp);
    window.addEventListener('touchend', handleGlobalUp);
    return () => {
      stopFilling();
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('mouseup', handleGlobalUp);
      window.removeEventListener('touchend', handleGlobalUp);
    };
  }, [stopFilling, isFixed]);

  const adjustVolume = (delta) => {
    if (confirmed || isFixed) return;
    setVolume(prev => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(0, Math.min(maxVal, next));
    });
  };

  const handleReset = () => {
    if (confirmed || isFixed) return;
    setVolume(0);
  };

  // Called when PipetteBench drag-transfer completes (fixed mode)
  const handleTransferComplete = async () => {
    try {
      await api.updateMeasurement(sessionId, volume, measurement?.unit || 'mL');
      setMeasurement(volume, measurement?.unit || 'mL');
      setConfirmed(true);
    } catch (e) {
      console.error('Error updating measurement:', e);
    }
  };

  const handleConfirm = async () => {
    if (!isFixed && volume < minVal) return;
    try {
      await api.updateMeasurement(sessionId, volume, measurement?.unit || 'mL');
      setMeasurement(volume, measurement?.unit || 'mL');
      setConfirmed(true);
    } catch (e) {
      console.error('Error updating measurement:', e);
    }
  };

  const handleNext = () => {
    setCurrentStage(4);
    navigate(`/practice/${practiceId}/stage/4`);
  };

  const handleConfirmMass = async () => {
    if (!selectedSample || !isProperlyTared) return;
    try {
      await api.updateMeasurement(sessionId, mass, measurement?.unit || 'g', selectedSample);
      setMeasurement(mass, measurement?.unit || 'g');
      setSelectedSampleId(selectedSample);
      setConfirmed(true);
    } catch (e) {
      console.error('Error updating measurement:', e);
    }
  };

  if (!measurement) return <div className="stage-container"><p>Configuración no disponible</p></div>;

  // Mass measurement mode (P2 — analytical balance + fat sample selection)
  if (isMass) {
    return (
      <div className="stage-container">
        <div className="stage-header">
          <h2>Etapa 3: Pesada de la Muestra</h2>
          <p>{measurement.instruction || 'Selecciona la grasa y pesa aproximadamente 1 g en la balanza analítica.'}</p>
        </div>

        <div style={{ display: 'flex', gap: '24px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {/* Left: controls */}
          <div style={{ flex: '0 1 340px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Mass readout */}
            <div style={{
              padding: '24px',
              background: '#EEF2F7',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid #C3D1E0',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginBottom: '4px' }}>
                {selectedSample ? (isProperlyTared ? 'Masa neta de la muestra' : 'Lectura de la balanza') : 'Masa registrada'}
              </div>
              <div style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '2.4rem',
                fontWeight: 700,
                color: selectedSample ? 'var(--color-primary)' : '#8B96A1',
              }}>
                {selectedSample ? `${displayedMass.toFixed(4)} g` : '—.—— g'}
              </div>
            </div>

            {/* Guided TARE workflow hints */}
            {!confirmed && (() => {
              const hint = !vesselOn
                ? 'Coloca el papel de pesada en el plato. Toda pesada analítica se hace sobre papel o charola, nunca directamente sobre el plato.'
                : taredOverVessel
                ? `La balanza se taró con la muestra encima — la lectura no es la masa de la muestra. ${selectedSample ? 'Retira la muestra y presiona' : 'Presiona'} TARE de nuevo con solo el papel en el plato.`
                : !isTared && selectedSample
                ? 'La lectura incluye el papel de pesada (masa bruta). Retira la muestra, presiona TARE con solo el papel, y colócala de nuevo.'
                : !isTared
                ? 'Presiona TARE en la balanza para poner el display en cero con el papel de pesada.'
                : !selectedSample
                ? 'Balanza tarada. Arrastra una muestra desde la repisa «Muestras» al papel de pesada.'
                : null;
              return hint ? (
                <div style={{
                  padding: '10px 14px',
                  background: '#F6EFDF',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.85rem',
                  color: '#6E4A12',
                  border: '1px solid #E5D3A6',
                  textAlign: 'center',
                }}>
                  {hint}
                </div>
              ) : null;
            })()}

            {/* Slider */}
            {!confirmed && selectedSample && (
              <div>
                <input
                  type="range"
                  min={massMin}
                  max={massMax}
                  step={0.0001}
                  value={mass}
                  onChange={(e) => setMassForSelected(parseFloat(e.target.value))}
                  style={{ width: '100%' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                  <span>{massMin.toFixed(3)} g</span>
                  <span>{massMax.toFixed(3)} g</span>
                </div>
              </div>
            )}

            {/* Fine-tune buttons */}
            {!confirmed && selectedSample && (
              <div style={{ display: 'flex', gap: '6px' }}>
                {[-0.010, -0.001, +0.001, +0.010].map((d) => (
                  <Button
                    key={d}
                    onClick={() => setMassForSelected(m => Math.max(massMin, Math.min(massMax, Math.round((m + d) * 10000) / 10000)))}
                    variant="outline"
                    style={{ flex: 1, fontSize: '0.8rem' }}
                  >
                    {d > 0 ? '+' : ''}{d.toFixed(3)}
                  </Button>
                ))}
              </div>
            )}

            {/* Confirm / Continue */}
            {confirmed ? (
              <>
                <div style={{
                  padding: '10px 14px',
                  background: '#EEF5F0',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--color-success)',
                  fontWeight: 500,
                  fontSize: '0.9rem',
                  textAlign: 'center',
                }}>
                  Pesada registrada: {mass.toFixed(4)} g ({SAMPLE_LABELS[selectedSample] || selectedSample})
                </div>
                <Button onClick={handleNext} variant="success" style={{ width: '100%' }}>
                  Continuar al montaje
                </Button>
              </>
            ) : (
              <Button
                onClick={handleConfirmMass}
                disabled={!selectedSample || !isProperlyTared}
                style={{ width: '100%' }}
              >
                {selectedSample && !isProperlyTared ? 'Tara pendiente — sin lectura neta' : 'Registrar pesada'}
              </Button>
            )}
          </div>

          {/* Right: realistic analytical balance canvas (zoomed to the card) */}
          <div style={{ flex: '1 1 460px', minWidth: 0, display: 'flex', justifyContent: 'center' }} ref={canvasRef}>
            <AnalyticalBalance
              width={420}
              height={340}
              scale={Math.max(1, Math.min(1.7, canvasWidth / 420))}
              samples={(measurement.sampleOptions || []).map(sId => ({
                id: sId,
                label: SAMPLE_LABELS[sId] || sId,
                color: SAMPLE_COLORS[sId] || '#F5E6C8',
              }))}
              activeSampleId={selectedSample}
              vesselOnPan={vesselOn}
              displayMass={displayedMass}
              tareActive={isTared}
              confirmed={confirmed}
              onPlaceSample={(id) => setSelectedSample(id)}
              onRemoveSample={() => setSelectedSample(null)}
              onPlaceVessel={() => setVesselOn(true)}
              onRemoveVessel={() => { setVesselOn(false); setTareOffset(0); }}
              onTare={handleTare}
            />
          </div>
        </div>
      </div>
    );
  }

  // Fixed measurement mode — drag-based pipette canvas (no buttons)
  if (isFixed) {
    return (
      <div className="stage-container">
        <div className="stage-header">
          <h2>Etapa 3: Medición de Muestra</h2>
          <p>{measurement.instruction}</p>
        </div>

        <div style={{
          display: 'flex',
          gap: '24px',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
        }}>
          {/* Canvas: pipette + sample beaker + flask */}
          <div style={{ flex: '1 1 460px', minWidth: 0, display: 'flex', justifyContent: 'center' }} ref={canvasRef}>
            <PipetteBench
              width={420}
              height={400}
              scale={Math.max(1, Math.min(1.6, canvasWidth / 420))}
              onTransferComplete={handleTransferComplete}
              pipetteVolume={fixedVolume}
              flaskLabel={INSTRUMENTS[practiceConfig?.titration?.sampleContainer]?.name || "Matraz 50 mL"}
              flaskCapacity={getFlaskCapacity(practiceConfig, 50)}
              sampleColor={practiceConfig?.initialFlaskState?.containerColor || '#DCE8F5'}
              sourceTag={measurement?.sourceTag}
              sourceCaption={measurement?.sourceCaption}
            />
          </div>

          {/* Right panel: info */}
          <div style={{
            flex: '0 1 340px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            paddingTop: '8px',
          }}>
            {/* Volume badge */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '28px 20px',
              background: '#EEF2F7',
              borderRadius: 'var(--radius-lg, 12px)',
              border: '1px solid #C3D1E0',
              textAlign: 'center',
            }}>
              <div>
                <div style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '2.2rem',
                  fontWeight: 700,
                  color: 'var(--color-primary)',
                }}>
                  {fixedVolume} {measurement.unit}
                </div>
                <div style={{
                  fontSize: '0.85rem',
                  color: 'var(--color-text-secondary)',
                  marginTop: '4px',
                }}>
                  {measurement.label}
                </div>
              </div>
            </div>

            {/* Info box */}
            <div style={{
              padding: '12px 16px',
              background: '#EEF2F7',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              color: '#174A87',
              border: '1px solid #C3D1E0',
            }}>
              La pipeta volumétrica {chosenPipetteId ? `de ${fixedVolume} ${measurement.unit} ` : ''}entrega
              exactamente {fixedVolume} {measurement.unit} de muestra con precisión analítica.
            </div>

            {/* Continue (appears after drag-transfer completes) */}
            {confirmed ? (
              <>
                <div style={{
                  padding: '10px 14px',
                  background: '#EEF5F0',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--color-success)',
                  fontWeight: 500,
                  fontSize: '0.9rem',
                  textAlign: 'center',
                }}>
                  Medición registrada: {volume.toFixed(1)} {measurement.unit}
                </div>
                <Button onClick={handleNext} variant="success" style={{ width: '100%' }}>
                  Continuar al montaje
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // Bottle pour mode (P4 — saline from bottle into graduated cylinder)
  if (isBottle) {
    return (
      <div className="stage-container">
        <div className="stage-header">
          <h2>Etapa 3: Medición de Muestra</h2>
          <p>{measurement.instruction}</p>
        </div>

        <div className="measurement-interactive-layout">
          {/* Left: Canvas */}
          <div className="measurement-canvas-wrapper" ref={canvasRef}>
            <BottleBench
              width={canvasWidth}
              height={420}
              currentVolume={volume}
              maxVolume={maxVal}
              isFilling={isFilling}
              liquidColor={practiceConfig?.initialFlaskState?.containerColor || '#DCE8F5'}
            />
          </div>

          {/* Right: Controls */}
          <div className="measurement-controls-panel">
            {/* Volume readout */}
            <div style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '2.5rem',
              fontWeight: 700,
              color: 'var(--color-primary)',
              textAlign: 'center',
              marginBottom: '8px',
            }}>
              {volume.toFixed(1)} mL
            </div>

            {/* Hold-to-pour button */}
            <Button
              onPointerDown={startFilling}
              onPointerUp={stopFilling}
              onPointerLeave={stopFilling}
              onPointerCancel={stopFilling}
              disabled={confirmed}
              variant="primary"
              style={{ width: '100%', touchAction: 'none' }}
              className="fill-button"
            >
              Verter solución (mantener)
            </Button>

            {/* Fine-tune buttons */}
            <div style={{ display: 'flex', gap: '8px' }}>
              <Button onClick={() => adjustVolume(-1)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
                -1
              </Button>
              <Button onClick={() => adjustVolume(-0.5)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
                -0.5
              </Button>
              <Button onClick={() => adjustVolume(0.5)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
                +0.5
              </Button>
              <Button onClick={() => adjustVolume(1)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
                +1
              </Button>
            </div>

            {/* Range slider */}
            <div>
              <input
                type="range"
                min={0}
                max={maxVal}
                step={0.5}
                value={volume}
                onChange={(e) => !confirmed && setVolume(parseFloat(e.target.value))}
                disabled={confirmed}
                style={{ width: '100%' }}
              />
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.75rem',
                color: 'var(--color-text-secondary)',
              }}>
                <span>0 mL</span>
                <span>{maxVal} mL</span>
              </div>
            </div>

            {/* Reset */}
            <Button onClick={handleReset} variant="outline" disabled={confirmed} style={{ width: '100%' }}>
              Vaciar
            </Button>

            {/* Recommendation hint */}
            <div style={{
              padding: '10px 14px',
              background: '#EEF2F7',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              color: '#174A87',
              border: '1px solid #C3D1E0',
            }}>
              Se recomiendan {measurement.defaultValue || 10} mL
            </div>

            {/* Warning if outside recommended */}
            {volume > 0 && volume !== (measurement.defaultValue || 10) && !confirmed && (
              <div style={{
                padding: '8px 12px',
                background: '#F6EFDF',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.8rem',
                color: '#6E4A12',
                border: '1px solid #E5D3A6',
              }}>
                Valor no estándar — el resultado final cambiará
              </div>
            )}

            {/* Confirm / Continue */}
            {confirmed ? (
              <>
                <div style={{
                  padding: '10px 14px',
                  background: '#EEF5F0',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--color-success)',
                  fontWeight: 500,
                  fontSize: '0.9rem',
                  textAlign: 'center',
                }}>
                  Medición registrada: {volume.toFixed(1)} {measurement.unit}
                </div>
                <Button onClick={handleNext} variant="success" style={{ width: '100%' }}>
                  Continuar al montaje
                </Button>
              </>
            ) : (
              <Button
                onClick={handleConfirm}
                disabled={volume < minVal}
                style={{ width: '100%' }}
              >
                Confirmar medición
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Interactive measurement mode (P5 and similar)
  return (
    <div className="stage-container">
      <div className="stage-header">
        <h2>Etapa 3: Medición de Muestra</h2>
        <p>{measurement.instruction}</p>
      </div>

      <div className="measurement-interactive-layout">
        {/* Left: Canvas */}
        <div className="measurement-canvas-wrapper" ref={canvasRef}>
          <MeasurementBench
            width={canvasWidth}
            height={450}
            currentVolume={volume}
            maxVolume={maxVal}
            isFilling={isFilling}
          />
        </div>

        {/* Right: Controls */}
        <div className="measurement-controls-panel">
          {/* Volume readout */}
          <div style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '2.5rem',
            fontWeight: 700,
            color: 'var(--color-primary)',
            textAlign: 'center',
            marginBottom: '8px',
          }}>
            {volume.toFixed(1)} mL
          </div>

          {/* Hold-to-fill button */}
          <Button
            onPointerDown={startFilling}
            onPointerUp={stopFilling}
            onPointerLeave={stopFilling}
            onPointerCancel={stopFilling}
            disabled={confirmed}
            variant="primary"
            style={{ width: '100%', touchAction: 'none' }}
            className="fill-button"
          >
            Abrir llave (mantener)
          </Button>

          {/* Fine-tune buttons */}
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button onClick={() => adjustVolume(-5)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
              -5
            </Button>
            <Button onClick={() => adjustVolume(-1)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
              -1
            </Button>
            <Button onClick={() => adjustVolume(1)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
              +1
            </Button>
            <Button onClick={() => adjustVolume(5)} disabled={confirmed} variant="outline" style={{ flex: 1 }}>
              +5
            </Button>
          </div>

          {/* Reset */}
          <Button onClick={handleReset} variant="outline" disabled={confirmed} style={{ width: '100%' }}>
            Vaciar
          </Button>

          {/* Warning if outside recommended */}
          {volume > 0 && volume !== (measurement.defaultValue || 100) && !confirmed && (
            <div style={{
              padding: '8px 12px',
              background: '#F6EFDF',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.8rem',
              color: '#6E4A12',
              border: '1px solid #E5D3A6',
            }}>
              Valor no estándar — el volumen esperado de titulante cambiará proporcionalmente
            </div>
          )}

          {/* Confirm / Continue */}
          {confirmed ? (
            <>
              <div style={{
                padding: '10px 14px',
                background: '#EEF5F0',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-success)',
                fontWeight: 500,
                fontSize: '0.9rem',
                textAlign: 'center',
              }}>
                Medición registrada: {volume.toFixed(1)} {measurement.unit}
              </div>
              <Button onClick={handleNext} variant="success" style={{ width: '100%' }}>
                Continuar al montaje
              </Button>
            </>
          ) : (
            <Button
              onClick={handleConfirm}
              disabled={volume < minVal}
              style={{ width: '100%' }}
            >
              Confirmar medición
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
