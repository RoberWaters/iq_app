import { STAGES } from '../../utils/constants';
import useSimulatorStore from '../../store/useSimulatorStore';

// Thin, technical stage track: numbered segments joined by a hairline,
// active stage labelled, completed stages ticked.
export default function StepIndicator() {
  const { currentStage } = useSimulatorStore();

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0',
      padding: '8px 24px',
      background: 'var(--color-surface)',
      borderBottom: '1px solid var(--color-border)',
      boxShadow: '0 1px 0 rgba(20,26,32,0.02)',
    }}>
      {STAGES.map((stage) => {
        const isActive = stage.number === currentStage;
        const isCompleted = stage.number < currentStage;

        return (
          <div key={stage.number} style={{ display: 'flex', alignItems: 'center' }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: isActive ? '3px 10px 3px 3px' : '3px',
              borderRadius: '4px',
              background: isActive ? 'var(--color-primary-tint)' : 'transparent',
              border: isActive ? '1px solid var(--color-primary-light)' : '1px solid transparent',
              transition: 'all 0.25s',
            }}>
              <div style={{
                width: '22px', height: '22px',
                borderRadius: '3px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem', fontWeight: 600,
                background: isActive
                  ? 'var(--color-primary)'
                  : isCompleted ? 'var(--color-surface-2)' : 'var(--color-surface)',
                border: isActive
                  ? '1px solid var(--color-primary-dark)'
                  : isCompleted ? '1px solid var(--color-success)' : '1px solid var(--color-border)',
                color: isActive ? '#fff' : isCompleted ? 'var(--color-success)' : 'var(--color-text-muted)',
                transition: 'all 0.25s',
              }}>
                {isCompleted ? '✓' : stage.number}
              </div>
              <span style={{
                fontSize: '0.74rem',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: 'var(--color-primary-dark)',
                fontWeight: 600,
                display: isActive ? 'inline' : 'none',
              }}>
                {stage.name}
              </span>
            </div>
            {stage.number < 9 && (
              <div style={{
                width: '22px', height: '1px',
                margin: '0 2px',
                background: isCompleted ? 'var(--color-success)' : 'var(--color-border)',
              }} />
            )}
          </div>
        );
      })}
    </div>
  );
}
