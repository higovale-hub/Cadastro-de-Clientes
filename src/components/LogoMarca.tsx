import { useId } from 'react'

export interface LogoMarcaProps {
  /** Largura e altura do logo em pixels. Padrão: 32. */
  size?: number
  /** Rótulo acessível. Quando omitido, o logo é tratado como decorativo (aria-hidden). */
  label?: string
  /** Classe CSS adicional opcional. */
  className?: string
}

// Logo oficial do Controle de Clientes (silhueta de cliente fluindo em check
// dentro do squircle verde-floresta → esmeralda com borda chanfrada de vidro).
export function LogoMarca({ size = 32, label, className = '' }: LogoMarcaProps) {
  const uid = useId().replace(/:/g, '')
  const bgId = `logo-bg-${uid}`
  const bevelId = `logo-bevel-${uid}`
  const sheenId = `logo-sheen-${uid}`
  const clipId = `logo-clip-${uid}`
  const shadowId = `logo-shadow-${uid}`
  const decorativo = !label

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={`logo-marca ${className}`.trim()}
      aria-hidden={decorativo ? 'true' : undefined}
      role={decorativo ? undefined : 'img'}
      aria-label={label}
      focusable="false"
    >
      <defs>
        <linearGradient id={bgId} x1="12%" y1="92%" x2="90%" y2="8%">
          <stop offset="0%" stopColor="#04392b" />
          <stop offset="48%" stopColor="#047857" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
        <linearGradient id={bevelId} x1="15%" y1="5%" x2="85%" y2="95%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.46" />
          <stop offset="45%" stopColor="#a7f3d0" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id={sheenId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.03" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x="20" y="20" width="472" height="472" rx="108" />
        </clipPath>
        <filter id={shadowId} x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#022c22" floodOpacity="0.34" />
        </filter>
      </defs>

      <rect width="512" height="512" rx="124" fill={`url(#${bgId})`} />

      <g clipPath={`url(#${clipId})`}>
        <path d="M 0 0 H 512 V 235 Q 256 290 0 235 Z" fill={`url(#${sheenId})`} />
      </g>

      <rect
        x="20"
        y="20"
        width="472"
        height="472"
        rx="108"
        fill="none"
        stroke={`url(#${bevelId})`}
        strokeWidth="8"
      />
      <rect
        x="4"
        y="4"
        width="504"
        height="504"
        rx="120"
        fill="none"
        stroke="#022c22"
        strokeOpacity="0.22"
        strokeWidth="8"
      />

      <g filter={`url(#${shadowId})`}>
        <circle cx="204" cy="196" r="46" fill="#ffffff" />
        <path
          d="M 142 342 A 62 62 0 0 1 258 310 L 270 330 L 380 192"
          fill="none"
          stroke="#ffffff"
          strokeWidth="46"
          strokeLinecap="butt"
          strokeLinejoin="miter"
          strokeMiterlimit="10"
        />
      </g>
    </svg>
  )
}
