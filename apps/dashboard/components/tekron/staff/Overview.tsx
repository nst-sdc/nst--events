import React from 'react';
export function SignalArt() {
  return (
    <svg
      className="tk-art"
      viewBox="0 0 620 210"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <pattern id="tk-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" fill="none" stroke="#afffd4" strokeOpacity=".12" />
          <path d="M0 0h2v2h-2z" fill="#b3e4b0" opacity=".35" />
        </pattern>
        <linearGradient id="tk-wave">
          <stop stopColor="#12a279" stopOpacity="0" />
          <stop offset=".4" stopColor="#59dba5" />
          <stop offset=".79" stopColor="#d9ff76" />
          <stop offset="1" stopColor="#7adba0" />
        </linearGradient>
      </defs>
      <path fill="url(#tk-grid)" d="M0 0h620v210H0z" />
      {Array.from({ length: 38 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${113 + i * 3} C133 ${10 + i * 5} 181 ${249 - i * 5} 323 ${120 + i * 2.6} S477 ${-26 + i * 5} 660 ${116 - i * 3}`}
          stroke="url(#tk-wave)"
          strokeWidth={i % 8 === 0 ? 1.65 : 0.75}
          opacity={0.9 - i * 0.012}
          fill="none"
        />
      ))}
      {[
        [223, 117],
        [419, 51],
        [547, 132],
      ].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <circle r="11" fill="#d7fd92" opacity=".18" />
          <circle r="5" fill="#ddff99" stroke="#16392f" strokeWidth="2" />
          <path d="M0 -8v-30" stroke="#cefc8f" strokeDasharray="2 3" />
        </g>
      ))}
    </svg>
  );
}
export function StaffWelcome({ children }: { children: React.ReactNode }) {
  return (
    <main className="tk-welcome">
      <div className="tk-welcome-box">
        <div className="tk-banner">
          <SignalArt />
          <span>Tekron 3.0</span>
          <h1>Staff workspace</h1>
        </div>
        <div className="tk-welcome-copy">{children}</div>
      </div>
    </main>
  );
}
