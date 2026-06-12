import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useSimulatorStore from '../../store/useSimulatorStore';
import * as api from '../../api/client';
import ReportCard from '../ui/ReportCard';
import Button from '../common/Button';
import '../../styles/stages.css';

export default function S9_Evaluation() {
  const navigate = useNavigate();
  const {
    sessionId, report, setReport, reset,
    practiceId, practiceConfig, setPractice, setSessionId, setCurrentStage,
  } = useSimulatorStore();
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (sessionId && !report) {
      setLoading(true);
      api.getReport(sessionId)
        .then((data) => {
          setReport(data);
          setLoading(false);
        })
        .catch((e) => {
          console.error('Error generating report:', e);
          setLoading(false);
        });
    }
  }, [sessionId, report, setReport]);

  const handleRetry = async () => {
    // No practice loaded — fall back to the menu.
    if (!practiceId) {
      reset();
      navigate('/');
      return;
    }
    setRetrying(true);
    try {
      // Re-use the same student/section metadata so the new run still records a grade.
      let meta = {};
      if (sessionId) {
        try {
          const prev = await api.getSession(sessionId);
          meta = {
            student_name: prev.student_name || null,
            student_id: prev.student_id || null,
            student_code: prev.student_code != null ? String(prev.student_code) : null,
            section_id: prev.section_id || null,
            section_code: prev.section_code || null,
          };
        } catch { /* ignore — start a bare session */ }
      }

      const config = practiceConfig || await api.getPractice(practiceId);
      setPractice(practiceId, config); // resets run state (selections, scores, report); keeps the practice
      const session = await api.createSession({ practice_id: practiceId, ...meta });
      setSessionId(session.id);
      setCurrentStage(2);
      navigate(`/practice/${practiceId}/stage/2`);
    } catch (e) {
      console.error('Error al repetir la practica:', e);
      setRetrying(false);
    }
  };

  const handleHome = () => {
    reset();
    navigate('/');
  };

  return (
    <div className="stage-container">
      <div className="stage-header">
        <h2>Etapa 9: Evaluación</h2>
        <p>Reporte de desempeño en la práctica</p>
      </div>

      <div className="evaluation-layout">
        {loading && <p>Generando reporte de evaluación...</p>}

        {report && <ReportCard report={report} />}

        <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'center' }}>
          <Button onClick={handleRetry} variant="outline" disabled={retrying}>
            {retrying ? 'Reiniciando…' : 'Repetir práctica'}
          </Button>
          <Button onClick={handleHome} disabled={retrying}>
            Volver al menú
          </Button>
        </div>
      </div>
    </div>
  );
}
