import Button from '../common/Button';
import useTitration from '../../hooks/useTitration';
import useTitrationStore from '../../store/useTitrationStore';

export default function TitrationControls({ onRecord }) {
  const {
    volumeAdded, visibleColor, maxBuretteVolume,
    handleDrop, handleFine, startStream, stopStream,
    isDropping,
    fineVolume, dropVolume, streamVolume,
  } = useTitration();
  const isStirring = useTitrationStore((s) => s.stirrerOn && s.stirBarInFlask);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{
        background: 'var(--color-surface)',
        borderRadius: 'var(--radius-lg)',
        padding: '20px',
        boxShadow: 'var(--shadow-sm)',
        border: '1px solid var(--color-border)',
      }}>
        <h3 style={{ fontSize: '0.95rem', marginBottom: '14px' }}>Controles de Bureta</h3>

        <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
          <Button onClick={handleFine} variant="outline" style={{ flex: 1, padding: '9px 6px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
            Gota fina ({fineVolume.toFixed(2)} mL)
          </Button>
          <Button onClick={handleDrop} variant="outline" style={{ flex: 1, padding: '9px 6px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
            Gota ({dropVolume.toFixed(2)} mL)
          </Button>
        </div>
        <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
          {/* Native button + pointer events: works with mouse, touch and pen, and
              pointer capture guarantees the release is seen even if the finger
              slides off. (Not the shared motion Button: whileTap swallows mouseup.) */}
          <button
            type="button"
            className="stream-button"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              // Capture is best-effort: it must never prevent the stream from starting.
              try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
              startStream();
            }}
            onPointerUp={stopStream}
            onPointerCancel={stopStream}
            onLostPointerCapture={stopStream}
            onKeyDown={(e) => {
              if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                e.preventDefault();
                startStream();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') stopStream();
            }}
            onBlur={stopStream}
            onContextMenu={(e) => e.preventDefault()}
            aria-pressed={isDropping}
            title="Mantén presionado para dejar correr el titulante"
            style={{
              flex: 1,
              padding: '10px 20px',
              fontSize: '0.95rem',
              fontWeight: 500,
              border: '1px solid var(--color-primary-dark)',
              borderRadius: 'var(--radius-md)',
              background: isDropping
                ? 'linear-gradient(180deg, #174A87 0%, #1B5597 100%)'
                : 'linear-gradient(180deg, #2767B5 0%, var(--color-primary) 100%)',
              boxShadow: isDropping
                ? 'inset 0 2px 4px rgba(0,0,0,0.3)'
                : 'inset 0 1px 0 rgba(255,255,255,0.14), 0 1px 2px rgba(20,26,32,0.18)',
              color: '#fff',
              cursor: 'pointer',
              touchAction: 'none',
              userSelect: 'none',
              transform: isDropping ? 'scale(0.98)' : 'none',
              transition: 'background 0.15s, transform 0.1s',
            }}
          >
            {isDropping ? 'Agregando...' : `Chorro (${streamVolume.toFixed(2)} mL) — mantener`}
          </button>
        </div>

        <div style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '0.86rem',
          fontVariantNumeric: 'tabular-nums',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          padding: '10px 12px',
          background: 'var(--color-surface-2)',
          border: '1px solid var(--color-border-light)',
          borderRadius: '4px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-secondary)' }}>Volumen agregado:</span>
            <span style={{ fontWeight: 600 }}>{volumeAdded.toFixed(2)} mL</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-secondary)' }}>Nivel de bureta:</span>
            <span style={{ fontWeight: 600 }}>{volumeAdded.toFixed(2)} / {maxBuretteVolume} mL</span>
          </div>
        </div>
      </div>

      {/* Color indicator */}
      <div style={{
        background: 'var(--color-surface)',
        borderRadius: 'var(--radius-lg)',
        padding: '20px',
        boxShadow: 'var(--shadow-sm)',
        border: '1px solid var(--color-border)',
      }}>
        <h3 style={{ fontSize: '0.95rem', marginBottom: '12px' }}>Color observado</h3>
        <div style={{
          width: '100%', height: '50px',
          borderRadius: '4px',
          background: visibleColor,
          opacity: 0.85,
          border: '1px solid var(--color-border)',
          boxShadow: 'inset 0 2px 6px rgba(20,26,32,0.18), inset 0 -1px 0 rgba(255,255,255,0.5)',
          transition: 'background 0.4s ease',
        }} />
        {!isStirring && volumeAdded > 0 && (
          <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
            Sin agitar, el color no es homogéneo: enciende el agitador para ver el color real de la mezcla.
          </p>
        )}
      </div>

      {/* Record button */}
      <Button onClick={onRecord} variant="success" size="lg" style={{ width: '100%' }}>
        Registrar lectura
      </Button>
    </div>
  );
}
