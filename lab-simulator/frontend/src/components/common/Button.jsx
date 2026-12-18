import { motion } from 'framer-motion';

const BEVEL = 'inset 0 1px 0 rgba(255,255,255,0.14), 0 1px 2px rgba(20,26,32,0.18)';

const variants = {
  primary: {
    background: 'linear-gradient(180deg, #2767B5 0%, var(--color-primary) 100%)',
    color: '#fff',
    border: '1px solid var(--color-primary-dark)',
    boxShadow: BEVEL,
  },
  success: {
    background: 'linear-gradient(180deg, #34875A 0%, var(--color-success) 100%)',
    color: '#fff',
    border: '1px solid #22573A',
    boxShadow: BEVEL,
  },
  danger: {
    background: 'linear-gradient(180deg, #BE3229 0%, var(--color-error) 100%)',
    color: '#fff',
    border: '1px solid #84231C',
    boxShadow: BEVEL,
  },
  outline: {
    background: 'var(--color-surface)',
    color: 'var(--color-primary)',
    border: '1px solid var(--color-primary-light)',
    boxShadow: '0 1px 1px rgba(20,26,32,0.05)',
  },
  ghost: {
    background: 'transparent',
    color: 'var(--color-text-secondary)',
    border: '1px solid transparent',
  },
};

export default function Button({
  children, onClick, variant = 'primary', disabled = false, size = 'md', style = {}, ...props
}) {
  const baseStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    fontWeight: 500,
    letterSpacing: '0.01em',
    borderRadius: 'var(--radius-md)',
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    transition: 'all 0.2s',
    padding: size === 'sm' ? '6px 12px' : size === 'lg' ? '14px 28px' : '10px 20px',
    fontSize: size === 'sm' ? '0.85rem' : size === 'lg' ? '1.05rem' : '0.95rem',
    ...variants[variant],
    ...style,
  };

  return (
    <motion.button
      whileHover={disabled ? {} : { filter: 'brightness(1.06)' }}
      whileTap={disabled ? {} : { scale: 0.99 }}
      onClick={disabled ? undefined : onClick}
      style={baseStyle}
      disabled={disabled}
      {...props}
    >
      {children}
    </motion.button>
  );
}
