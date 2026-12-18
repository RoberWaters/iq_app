import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import useSimulatorStore from '../../store/useSimulatorStore';
import useTitrationStore from '../../store/useTitrationStore';
import * as api from '../../api/client';
import { calculateExpectedVolume } from '../../utils/chemistryCalculations';
import LabBench from '../canvas/LabBench';
import useElementWidth from '../../hooks/useElementWidth';
import TitrationControls from '../ui/TitrationControls';
import BuretteReadout from '../ui/BuretteReadout';
import Button from '../common/Button';
import Modal from '../common/Modal';
import '../../styles/stages.css';

export default function S5_Execution() {
  const navigate = useNavigate();
  const {
    practiceConfig, practiceId, sessionId,
    setRecordedVolume, setCurrentStage, measuredValue,
    bufferVolume, indicatorDrops, selectedSampleId,
  } = useSimulatorStore();
  const { initTitration, volumeAdded } = useTitrationStore();
  const [showConfirm, setShowConfirm] = useState(false);
  const [canvasRef, canvasWidth] = useElementWidth(500, 420);

  const startTitration = useCallback(() => {
    if (!practiceConfig?.titration) return;
    const titration = practiceConfig.titration;
    const assemblyConfig = practiceConfig.assemblyConfig;

    // Single source of truth for the expected volume (fixed / direct / inverse /
    // back_titration) — S6 and the backend use the same model.
    const expectedVol = calculateExpectedVolume(
      titration,
      measuredValue || titration.referenceValue || 100,
      selectedSampleId,
    );

    const modifiers = {};
    if (assemblyConfig?.buffer?.qualityThresholds && bufferVolume != null) {
      const thresholds = assemblyConfig.buffer.qualityThresholds;
      if (bufferVolume < thresholds.poor) modifiers.bufferQuality = 'poor';
      else if (bufferVolume > thresholds.excess) modifiers.bufferQuality = 'excess';
      else modifiers.bufferQuality = 'good';
    }
    if (indicatorDrops != null) {
      modifiers.indicatorDrops = indicatorDrops;
    }

    initTitration(titration, expectedVol, modifiers);
  }, [practiceConfig, measuredValue, selectedSampleId, bufferVolume, indicatorDrops, initTitration]);

  useEffect(() => {
    startTitration();
  }, [startTitration]);

  const handleRecord = () => {
    setShowConfirm(true);
  };

  const handleConfirmRecord = async () => {
    setRecordedVolume(volumeAdded);
    try {
      await api.updateTitration(sessionId, volumeAdded);
    } catch (e) {
      console.error('Error recording titration:', e);
    }
    setShowConfirm(false);
    setCurrentStage(6);
    navigate(`/practice/${practiceId}/stage/6`);
  };

  if (!practiceConfig?.titration) {
    return <div className="stage-container"><p>Configuración de titulación no disponible</p></div>;
  }

  return (
    <div className="stage-container">
      <div className="stage-header">
        <h2>Etapa 5: Titulación</h2>
        <p>{practiceConfig.titration.endpointDescription}</p>
      </div>

      <div className="titration-layout">
        <div className="titration-canvas-wrapper" ref={canvasRef}>
          <LabBench width={canvasWidth} height={650} />
        </div>

        <div className="titration-controls-panel">
          <BuretteReadout />
          <TitrationControls onRecord={handleRecord} />
          <div style={{ marginTop: '16px', textAlign: 'right' }}>
            <button
              onClick={startTitration}
              style={{
                background: 'none',
                border: '1px solid #BCC5CE',
                borderRadius: 'var(--radius-md)',
                padding: '4px 12px',
                fontSize: '0.8rem',
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
            >
              Reiniciar titulación
            </button>
          </div>
        </div>
      </div>

      <Modal isOpen={showConfirm} onClose={() => setShowConfirm(false)} title="Confirmar lectura">
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <p style={{ marginBottom: '8px', color: 'var(--color-text-secondary)' }}>
            Vas a registrar la siguiente lectura de bureta:
          </p>
          <div style={{
            fontFamily: 'var(--font-mono)', fontSize: '2rem',
            fontWeight: 700, color: 'var(--color-primary)',
          }}>
            {volumeAdded.toFixed(2)} mL
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <Button onClick={() => setShowConfirm(false)} variant="outline" style={{ flex: 1 }}>
            Cancelar
          </Button>
          <Button onClick={handleConfirmRecord} style={{ flex: 1 }}>
            Confirmar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
