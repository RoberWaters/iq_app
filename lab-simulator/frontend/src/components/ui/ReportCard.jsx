import ProgressBar from '../common/ProgressBar';

export default function ReportCard({ report }) {
  if (!report) return null;

  const { criteria, total_score, max_score, passed, overall_feedback } = report;

  const scoreColor = total_score >= 80 ? 'var(--color-success)' : total_score >= 60 ? 'var(--color-warning)' : 'var(--color-error)';

  return (
    <div style={{
      background: 'var(--color-surface)',
      borderRadius: 'var(--radius-lg)',
      padding: '24px',
      boxShadow: 'var(--shadow-md)',
      border: '1px solid var(--color-border)',
    }}>
      {/* Total score */}
      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
        <div style={{ fontSize: '3rem', fontWeight: 600, color: scoreColor, fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
          {total_score}
        </div>
        <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
          de {max_score} puntos
        </div>
        <div style={{ marginTop: '8px' }}>
          <ProgressBar value={total_score} max={max_score} color={scoreColor} height={6} />
        </div>
        <div style={{
          marginTop: '12px',
          padding: '4px 14px',
          display: 'inline-block',
          borderRadius: '3px',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          fontSize: '0.75rem',
          border: `1px solid ${passed ? '#C3DCCB' : '#E5C4C0'}`,
          fontWeight: 600,
          background: passed ? '#EEF5F0' : '#F8EEED',
          color: passed ? 'var(--color-success)' : 'var(--color-error)',
        }}>
          {passed ? 'Aprobado' : 'No aprobado'}
        </div>
      </div>

      {/* Criteria breakdown */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {criteria.map((c) => (
          <div key={c.criterion_id} style={{
            padding: '12px 14px',
            borderRadius: '4px',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderLeft: `3px solid ${c.score >= c.max_score ? 'var(--color-success)' : c.score > 0 ? 'var(--color-warning)' : 'var(--color-error)'}`,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontWeight: 500, fontSize: '0.9rem' }}>{c.criterion_label}</span>
              <span style={{
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                color: c.score >= c.max_score ? 'var(--color-success)' : c.score > 0 ? 'var(--color-warning)' : 'var(--color-error)',
              }}>
                {c.score}/{c.max_score}
              </span>
            </div>
            <ProgressBar value={c.score} max={c.max_score}
              color={c.score >= c.max_score ? 'var(--color-success)' : c.score > 0 ? 'var(--color-warning)' : 'var(--color-error)'}
            />
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
              {c.feedback}
            </div>
          </div>
        ))}
      </div>

      {/* Overall feedback */}
      <div style={{
        marginTop: '20px',
        padding: '14px',
        background: 'var(--color-primary-tint)',
        borderRadius: '4px',
        fontSize: '0.9rem',
        color: 'var(--color-text)',
        border: '1px solid #C3D1E0',
      }}>
        {overall_feedback}
      </div>
    </div>
  );
}
