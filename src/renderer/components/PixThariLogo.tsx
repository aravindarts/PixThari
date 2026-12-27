export function PixThariLogo({ size = 26 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      aria-label="PixThari"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="ptLogoAmber" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
        <linearGradient id="ptLogoIvory" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="100%" stopColor="#E5E0D5" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="108" fill="#14171D" stroke="#2F3542" strokeWidth="14" />
      <rect x="92" y="128" width="328" height="256" rx="28" fill="none" stroke="rgba(245,158,11,0.32)" strokeWidth="10" />
      <rect x="120" y="156" width="112" height="200" rx="18" fill="url(#ptLogoAmber)" />
      <rect x="256" y="156" width="136" height="88" rx="18" fill="url(#ptLogoIvory)" />
      <rect x="280" y="268" width="112" height="88" rx="18" fill="url(#ptLogoAmber)" />
      <rect x="180" y="236" width="152" height="26" rx="13" fill="#14171D" />
      <rect x="186" y="241" width="140" height="16" rx="8" fill="url(#ptLogoAmber)" />
    </svg>
  );
}
