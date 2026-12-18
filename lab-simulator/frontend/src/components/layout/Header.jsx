import { useNavigate } from 'react-router-dom';
import useSimulatorStore from '../../store/useSimulatorStore';
import { useAuthStore } from '../../store/useAuthStore';

// Graphite instrument-software title bar.
export default function Header() {
  const navigate = useNavigate();
  const { practiceConfig, reset } = useSimulatorStore();
  const { isAuthenticated, logout } = useAuthStore();

  return (
    <header style={{
      background: 'linear-gradient(180deg, #262C32 0%, #1E2328 100%)',
      borderBottom: '1px solid #111518',
      boxShadow: '0 1px 0 rgba(255,255,255,0.04) inset, 0 1px 3px rgba(0,0,0,0.18)',
      padding: '0 24px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: '52px',
      color: '#E6EBF0',
    }}>
      <div
        style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}
        onClick={() => { reset(); navigate('/'); }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <linearGradient id="hdrGlass" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#9FB3C4" />
              <stop offset="0.35" stopColor="#E9F0F5" />
              <stop offset="1" stopColor="#7E93A5" />
            </linearGradient>
          </defs>
          <path d="M9.5 3h5M10.2 3v6.2L5 18.4c-.7 1.3.2 2.6 1.6 2.6h10.8c1.4 0 2.3-1.3 1.6-2.6L13.8 9.2V3"
            fill="none" stroke="url(#hdrGlass)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M7.2 15h9.6l1.3 2.6c.4.8-.1 1.6-1 1.6H6.9c-.9 0-1.4-.8-1-1.6z" fill="#5E8FC9" opacity="0.85" />
        </svg>
        <span style={{ fontWeight: 600, fontSize: '0.98rem', color: '#F2F5F8', letterSpacing: '0.01em' }}>
          Laboratorio Virtual
        </span>
        <span style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.14)', margin: '0 4px' }} />
        <span style={{ fontSize: '0.72rem', color: '#9AA6B2', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Química Analítica
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        {practiceConfig && (
          <div style={{
            fontSize: '0.84rem',
            color: '#C9D2DB',
            padding: '3px 10px',
            border: '1px solid rgba(255,255,255,0.10)',
            borderRadius: '4px',
            background: 'rgba(255,255,255,0.04)',
          }}>
            Práctica {practiceConfig.number}: {practiceConfig.name}
          </div>
        )}
        {isAuthenticated && (
          <button
            onClick={() => { logout(); reset(); navigate('/login'); }}
            style={{
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.16)',
              borderRadius: '4px',
              padding: '4px 12px',
              fontSize: '0.82rem',
              color: '#D5DCE3',
              cursor: 'pointer',
            }}
          >
            Cerrar Sesión
          </button>
        )}
      </div>
    </header>
  );
}
