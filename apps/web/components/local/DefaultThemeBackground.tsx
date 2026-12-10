export default function DefaultThemeBackground() {
  return (
    <div className="local-default-backdrop" aria-hidden="true">
      <svg className="local-garden-waves" viewBox="0 0 1600 1000" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id="local-garden-upper" x1="0" y1="150" x2="0" y2="530" gradientUnits="userSpaceOnUse">
            <stop stopColor="#b5cfc0" stopOpacity=".27" />
            <stop offset="1" stopColor="#f8faf8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="local-garden-lower" x1="0" y1="700" x2="0" y2="1050" gradientUnits="userSpaceOnUse">
            <stop stopColor="#c4d9cb" stopOpacity=".12" />
            <stop offset="1" stopColor="#adcbb8" stopOpacity=".32" />
          </linearGradient>
        </defs>
        <path d="M-40 190 C150 130 220 230 350 275 S620 285 810 360 S1110 220 1300 240 S1460 310 1640 230 V1000 H-40Z" fill="url(#local-garden-upper)" />
        <path d="M-40 260 C130 210 180 360 350 340 S560 300 750 395 S1090 330 1270 305 S1490 245 1640 320 V1000 H-40Z" fill="url(#local-garden-upper)" opacity=".7" />
        <path d="M-40 780 C160 710 210 825 380 825 S620 990 850 925 S1150 720 1330 715 S1510 730 1640 785 V1040 H-40Z" fill="url(#local-garden-lower)" />
        <path d="M-40 940 C180 820 290 820 460 890 S740 1030 980 960 S1340 735 1640 845 V1040 H-40Z" fill="url(#local-garden-lower)" opacity=".8" />
      </svg>
      <svg className="local-garden-sprig local-garden-sprig-top" viewBox="0 0 240 260" focusable="false">
        <defs>
          <linearGradient id="local-garden-leaf-fill" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#9cbd8d" stopOpacity=".62" />
            <stop offset="1" stopColor="#d9e7d3" stopOpacity=".2" />
          </linearGradient>
          <g id="local-garden-leaf">
            <path d="M0 0 C-25-1-43-19-40-42 C-16-38-3-22 0 0Z" fill="url(#local-garden-leaf-fill)" />
            <path d="M0 0 Q-18-20-40-42" fill="none" stroke="#8ba980" strokeWidth=".7" opacity=".35" />
          </g>
          <g id="local-garden-sprig">
            <path d="M217-20 C217 68 171 142 35 232" fill="none" stroke="#8fae87" strokeWidth="1.15" opacity=".48" />
            <use href="#local-garden-leaf" transform="translate(211 22) rotate(-8)" />
            <use href="#local-garden-leaf" transform="translate(205 49) rotate(112)" />
            <use href="#local-garden-leaf" transform="translate(192 78) rotate(-16)" />
            <use href="#local-garden-leaf" transform="translate(173 108) rotate(98)" />
            <use href="#local-garden-leaf" transform="translate(149 136) rotate(-25)" />
            <use href="#local-garden-leaf" transform="translate(122 163) rotate(85)" />
            <use href="#local-garden-leaf" transform="translate(91 188) rotate(-33)" />
            <use href="#local-garden-leaf" transform="translate(58 215) rotate(75)" />
          </g>
        </defs>
        <use href="#local-garden-sprig" />
      </svg>
      <svg className="local-garden-sprig local-garden-sprig-bottom" viewBox="0 0 240 260" focusable="false">
        <use href="#local-garden-sprig" />
      </svg>
    </div>
  );
}
