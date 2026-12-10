const snowflakes = [
  [75, 305, .8], [185, 420, .55], [95, 590, 1], [205, 735, .6], [45, 850, .55],
  [1495, 285, .7], [1400, 395, .55], [1540, 535, 1], [1435, 680, .65], [1530, 825, .6],
  [330, 125, .45], [1190, 110, .5], [535, 940, .45], [1070, 920, .55],
];

export default function DefaultThemeBackground() {
  return (
    <div className="local-default-backdrop" aria-hidden="true">
      <svg className="local-christmas-defs" width="0" height="0" focusable="false">
        <defs>
          <radialGradient id="local-xmas-red" cx=".32" cy=".25" r=".8">
            <stop stopColor="#dd9584" /><stop offset=".45" stopColor="#b64b45" /><stop offset="1" stopColor="#813a38" />
          </radialGradient>
          <radialGradient id="local-xmas-gold" cx=".3" cy=".2" r=".85">
            <stop stopColor="#fff2cf" /><stop offset=".5" stopColor="#d6b46c" /><stop offset="1" stopColor="#a88b50" />
          </radialGradient>
          <linearGradient id="local-xmas-tree-fill" x1="0" y1="0" x2="1" y2=".4">
            <stop stopColor="#829b7f" /><stop offset="1" stopColor="#345c48" />
          </linearGradient>
          <g id="local-xmas-pine" fill="none" strokeLinecap="round">
            <path d="M0 0 Q86-13 178-3" stroke="#9e8c62" strokeWidth="2" />
            <path d="M18-2 0-28 M18-2 5 22 M34-5 15-39 M34-5 22 29 M50-7 29-44 M50-7 37 32 M66-8 44-46 M66-8 54 32 M82-9 61-44 M82-9 71 29 M98-9 78-42 M98-9 89 27 M114-8 98-38 M114-8 108 25 M130-7 116-32 M130-7 126 21 M146-5 135-25 M146-5 144 16 M160-4 153-17 M160-4 162 10" stroke="#436850" strokeWidth="2.6" />
            <path d="M26-4 10-25 M26-4 14 18 M43-6 24-34 M43-6 31 23 M60-8 39-38 M60-8 49 25 M77-9 55-39 M77-9 66 23 M94-9 73-36 M94-9 85 21 M111-8 93-32 M111-8 104 20 M128-7 114-27 M128-7 123 17 M145-5 135-21 M145-5 144 13" stroke="#8da17b" strokeWidth="1.3" />
          </g>
          <g id="local-xmas-holly">
            <path d="M0 0 Q-17-2-26-13 L-21-20-34-26-28-34-40-45 Q-17-46-12-31 L-4-35-5-22 3-23 Q-3-10 0 0Z" fill="#658367" />
            <path d="M0 0 Q15-7 25-4 L27-13 39-11 40-21 55-22 Q45-39 31-30 L27-37 20-26 12-31 Q13-13 0 0Z" fill="#8ba080" />
            <path d="M0 0-31-36 M0 0 43-25" fill="none" stroke="#e0e4c7" strokeWidth=".8" />
            <g fill="#ae4a43"><circle cx="-2" cy="0" r="5" /><circle cx="8" cy="-4" r="5" /><circle cx="6" cy="7" r="5" /></g>
            <g fill="#f2c3a0" opacity=".7"><circle cx="-4" cy="-2" r="1.3" /><circle cx="6" cy="-6" r="1.3" /><circle cx="4" cy="5" r="1.3" /></g>
          </g>
          <g id="local-xmas-star" fill="#c6a25d">
            <path d="m0-15 4.4 10.2L15-4.6 6.8 2.7 9.3 14 0 8.2-9.3 14-6.8 2.7-15-4.6-4.4-4.8Z" />
            <path d="M0-12V8L-8 12 0 1 12-4 3-4Z" fill="#f2dba4" />
          </g>
          <g id="local-xmas-snow" fill="none" stroke="#9bab9b" strokeWidth="1.3" strokeLinecap="round">
            <path d="M0-14v28 M-12-7 12 7 M-12 7 12-7 M-4-10 0-6 4-10 M-4 10 0 6 4 10 M-11-2-6-3-7-8 M11 2 6 3 7 8 M-11 2-6 3-7 8 M11-2 6-3 7-8" />
          </g>
          <g id="local-xmas-red-ball">
            <path d="M-4-29h8v8h-8Z" fill="#b99a5f" /><path d="M-3-30q3-8 6 0" fill="none" stroke="#b99a5f" />
            <circle r="25" fill="url(#local-xmas-red)" />
            <path d="M-23-7q23 12 46 0 M-23 7q23 12 46 0" fill="none" stroke="#ead7a5" strokeWidth="1.2" opacity=".8" />
            <path d="M-15-15q-7 5-7 15" fill="none" stroke="#fff4de" strokeWidth="2" opacity=".5" />
            <g fill="#ead7a5"><circle cx="-11" cy="2" r="1.2" /><circle cx="0" cy="4" r="1.2" /><circle cx="11" cy="2" r="1.2" /></g>
          </g>
          <g id="local-xmas-gold-ball">
            <path d="M-4-28h8v8h-8Z" fill="#ad8d50" /><path d="M-3-29q3-8 6 0" fill="none" stroke="#ad8d50" />
            <circle r="24" fill="url(#local-xmas-gold)" />
            <path d="M0-24q-15 24 0 48 M0-24q15 24 0 48 M-13-20q-14 20 0 40 M13-20q14 20 0 40" fill="none" stroke="#f9ebc7" opacity=".65" />
          </g>
          <g id="local-xmas-bow" fill="#a84e46" stroke="#d7b389" strokeWidth=".8">
            <path d="M0 0Q-51-39-52-8T0 0 M0 0Q48-39 50-7T0 0 M-7 3-26 58-9 50 1 60 5 8 M8 3 34 50 16 46 10 59-4 7" />
            <path d="M-7-7q7-6 14 0v14q-7 5-14 0Z" fill="#b96858" />
            <path d="M-43-12q13-8 36 10 M43-12Q27-18 8-2" fill="none" opacity=".7" />
          </g>
          <g id="local-xmas-corner">
            <g opacity=".88">
              <use href="#local-xmas-pine" transform="translate(0 48) rotate(4) scale(1.8)" />
              <use href="#local-xmas-pine" transform="translate(5 55) rotate(36) scale(1.5)" />
              <use href="#local-xmas-pine" transform="translate(12 60) rotate(70) scale(1.35)" />
              <use href="#local-xmas-pine" transform="translate(110 28) rotate(22) scale(1.2)" />
              <use href="#local-xmas-pine" transform="translate(14 135) rotate(58) scale(.95)" />
            </g>
            <g fill="none" stroke="#c2a364" strokeWidth="1.1">
              <path d="M122 67v104 M237 58v54 M63 151v93 M288 80v111" />
            </g>
            <use href="#local-xmas-red-ball" transform="translate(122 201) scale(1.15)" />
            <use href="#local-xmas-gold-ball" transform="translate(237 139) scale(.9)" />
            <use href="#local-xmas-gold-ball" transform="translate(63 269) scale(.75)" />
            <use href="#local-xmas-star" transform="translate(288 207) scale(.85)" />
            <use href="#local-xmas-holly" transform="translate(82 69) rotate(-18) scale(1.1)" />
            <use href="#local-xmas-holly" transform="translate(205 47) rotate(20) scale(.7)" />
            <use href="#local-xmas-bow" transform="translate(60 73) rotate(-15) scale(.8)" />
          </g>
          <g id="local-xmas-tree">
            <path d="M-7-4H7v25H-7Z" fill="#aa8c65" />
            <path d="M0-175-35-119-21-123-54-71-34-77-76-11Q0 11 76-11L34-77 54-71 21-123 35-119Z" fill="url(#local-xmas-tree-fill)" />
            <path d="M-29-116q29 13 58 0 M-46-70q46 17 92 0 M-65-16q65 19 130 0" fill="none" stroke="#c6d0ac" strokeWidth="2" opacity=".5" />
            <path d="M-20-132Q19-111 31-91T-45-45Q-4-32 47-24" fill="none" stroke="#d8bf80" strokeWidth="1.8" />
            <g fill="#be6856"><circle cx="-12" cy="-116" r="4" /><circle cx="24" cy="-68" r="4.5" /><circle cx="-29" cy="-33" r="4.5" /></g>
            <g fill="#f2dfaa"><circle cx="14" cy="-136" r="3" /><circle cx="-29" cy="-80" r="3" /><circle cx="9" cy="-38" r="3.5" /><circle cx="45" cy="-19" r="3" /></g>
            <use href="#local-xmas-star" transform="translate(0 -181) scale(.8)" />
          </g>
        </defs>
      </svg>

      <svg className="local-christmas-snowfield" viewBox="0 0 1600 1000" preserveAspectRatio="none" focusable="false">
        <path d="M0 920Q175 865 350 938T780 959T1200 932T1600 916V1000H0Z" fill="#e8eee5" opacity=".6" />
        {snowflakes.map(([x, y, scale], index) => <use key={index} href="#local-xmas-snow" transform={`translate(${x} ${y}) scale(${scale})`} />)}
        <g fill="#c6a25d" opacity=".6">
          <circle cx="135" cy="360" r="2" /><circle cx="56" cy="690" r="2.5" /><circle cx="231" cy="590" r="1.5" />
          <circle cx="1455" cy="480" r="2.5" /><circle cx="1520" cy="740" r="2" /><circle cx="1365" cy="850" r="1.5" />
        </g>
      </svg>
      <svg className="local-christmas-lights" viewBox="0 0 1600 95" preserveAspectRatio="xMidYMin slice" focusable="false">
        <path d="M-20 2Q190 78 400 12Q600 78 800 12Q1000 78 1200 12Q1410 78 1620 2" fill="none" stroke="#a6ab8b" strokeWidth="1.2" />
        {[110, 200, 290, 490, 580, 690, 880, 980, 1090, 1290, 1390, 1490].map((x, index) => (
          <g key={x} transform={`translate(${x} ${index % 3 === 1 ? 45 : 30})`}>
            <path d="M0-8v8" stroke="#999c78" /><ellipse cy="4" rx="3.4" ry="5" fill={index % 3 === 0 ? '#bd6e5b' : '#d5b36d'} />
          </g>
        ))}
      </svg>
      <svg className="local-christmas-corner local-christmas-corner-left" viewBox="0 0 370 330" focusable="false"><use href="#local-xmas-corner" /></svg>
      <svg className="local-christmas-corner local-christmas-corner-right" viewBox="0 0 370 330" focusable="false"><use href="#local-xmas-corner" /></svg>
      <svg className="local-christmas-bottom local-christmas-village" viewBox="0 0 360 280" focusable="false">
        <use href="#local-xmas-tree" transform="translate(63 248) scale(.68)" opacity=".55" />
        <use href="#local-xmas-tree" transform="translate(139 240) scale(1.08)" opacity=".85" />
        <use href="#local-xmas-tree" transform="translate(221 250) scale(.62)" opacity=".65" />
        <g transform="translate(157 225)">
          <rect width="49" height="36" rx="2" fill="#b9695b" /><path d="M24 0v36 M0 9h49" stroke="#edd7aa" strokeWidth="5" />
          <use href="#local-xmas-bow" transform="translate(24 1) scale(.25)" />
          <rect x="53" y="13" width="36" height="25" rx="2" fill="#dfceaa" /><path d="M71 13v25 M53 20h36" stroke="#759078" strokeWidth="4" />
          <use href="#local-xmas-bow" transform="translate(71 13) scale(.18)" />
        </g>
        <path d="M8 269q143-18 281 0" fill="none" stroke="#d1dccd" strokeWidth="2" />
        <use href="#local-xmas-star" transform="translate(275 176) scale(.5)" opacity=".7" />
      </svg>
      <svg className="local-christmas-bottom local-christmas-bough" viewBox="0 0 360 280" focusable="false">
        <use href="#local-xmas-pine" transform="translate(355 275) rotate(-157) scale(1.6)" />
        <use href="#local-xmas-pine" transform="translate(344 268) rotate(-111) scale(1.4)" />
        <use href="#local-xmas-pine" transform="translate(296 265) rotate(-167) scale(1.1)" />
        <use href="#local-xmas-holly" transform="translate(236 224) rotate(-28) scale(1.1)" />
        <use href="#local-xmas-red-ball" transform="translate(279 208) rotate(-26) scale(1.2)" />
        <use href="#local-xmas-gold-ball" transform="translate(225 251) rotate(-65) scale(.85)" />
        <use href="#local-xmas-bow" transform="translate(307 242) rotate(-35) scale(.65)" />
        <use href="#local-xmas-star" transform="translate(180 195) rotate(12) scale(.65)" />
      </svg>
    </div>
  );
}
