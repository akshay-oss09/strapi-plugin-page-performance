/**
 * Search Console–style loader: a blue ring whose arc grows and shrinks while it turns.
 */
const CSS = `
@keyframes gsc-rotate { to { transform: rotate(360deg); } }
@keyframes gsc-arc {
  0% { stroke-dasharray: 1 125; stroke-dashoffset: 0; }
  50% { stroke-dasharray: 90 125; stroke-dashoffset: -28; }
  100% { stroke-dasharray: 90 125; stroke-dashoffset: -124; }
}`;

export const GscLoader = ({ size = 40, label = 'Loading' }: { size?: number; label?: string }) => (
  <span role="status" aria-label={label} style={{ display: 'inline-flex' }}>
    <style>{CSS}</style>
    <svg width={size} height={size} viewBox="0 0 44 44" style={{ animation: 'gsc-rotate 1.4s linear infinite' }}>
      <circle
        cx="22"
        cy="22"
        r="20"
        fill="none"
        stroke="#4285f4"
        strokeWidth="4"
        strokeLinecap="round"
        style={{ animation: 'gsc-arc 1.4s ease-in-out infinite' }}
      />
    </svg>
  </span>
);
