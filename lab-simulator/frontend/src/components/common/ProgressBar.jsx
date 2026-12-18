export default function ProgressBar({ value, max = 100, color = 'var(--color-primary)', height = 8 }) {
  const pct = Math.min(100, (value / max) * 100);

  return (
    <div style={{
      height, background: 'var(--color-border-light)',
      borderRadius: 2, overflow: 'hidden',
      boxShadow: 'inset 0 1px 1px rgba(20,26,32,0.08)',
    }}>
      <div style={{
        height: '100%', width: `${pct}%`,
        background: color, borderRadius: 2,
        transition: 'width 0.5s ease',
      }} />
    </div>
  );
}
