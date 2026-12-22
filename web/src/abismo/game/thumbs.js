// The pictures of the game's made-up videos, 320 by 180, drawn like the thumbnails of any video. All in the same calm
// blues, bait and honest alike: on this page yellow is bait and coral is the trap, so a picture with either would tell the
// answer. The names are the cards' `pic`. The classes are the drawings' own (art/art.css, .art.thumb).
const cloud = (x, y, s = 1) => `<path class="k4" d="M${x} ${y}h${70 * s}a${14 * s} ${14 * s} 0 0 0 -${6 * s} -${26 * s}a${20 * s} ${20 * s} 0 0 0 -${36 * s} -${8 * s}a${15 * s} ${15 * s} 0 0 0 -${26 * s} ${12 * s}a${11 * s} ${11 * s} 0 0 0 -${2 * s} ${22 * s}Z"/>`;
const word = (x, y, size, text, cls = 'white') => `<text class="${cls} t-word" x="${x}" y="${y}" font-size="${size}">${text}</text>`;
const rects = (cls, list, rx = 0) => list.map(([x, y, w, h]) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''}/>`).join('');
/** A cube seen from a corner: its top, its left and its right side. */
const cube = (x, y, s, [top, left, right]) => `<path class="${top}" d="M${x} ${y}l${s} ${-s / 2}l${s} ${s / 2}l${-s} ${s / 2}Z"/><path class="${left}" d="M${x} ${y}l${s} ${s / 2}v${s * 1.1}l${-s} ${-s / 2}Z"/><path class="${right}" d="M${x + s} ${y + s / 2}l${s} ${-s / 2}v${s * 1.1}l${-s} ${s / 2}Z"/>`;
const frond = (a) => `<path class="k1" transform="translate(58 74) rotate(${a})" d="M0 0C14 -18 34 -20 52 -8C36 -8 18 -4 4 8Z"/>`;

export const THUMBS = {
  city: `<rect class="k3" width="320" height="180"/><circle class="k5" cx="196" cy="104" r="56"/>
<path class="k2" d="M100 180V112h26V84h30v28h12V62h34v44h14V78h30v34h18V94h28v86Z"/>
${rects('k5', [[176, 74, 8, 8], [190, 74, 8, 8], [176, 90, 8, 8], [226, 90, 7, 7], [238, 90, 7, 7], [135, 96, 7, 7]])}
<path class="k1" d="M0 180V156C70 146 190 150 320 160V180ZM52 156C58 126 58 100 54 76L64 74C68 102 68 130 64 156Z"/>${[-70, -28, 14, 168, 208, 250].map(frond).join('')}
${word(226, 46, 46, 'PC')}`,

  edit: `<rect class="k2" width="320" height="180"/><rect class="k1" x="18" y="16" width="170" height="92" rx="10"/><path class="k5" d="M88 42L88 82L124 62Z"/>
<rect class="k6" x="210" y="16" width="92" height="92" rx="12"/><path class="k4" d="M222 16h68a12 12 0 0 1 12 12v12h-92V28a12 12 0 0 1 12 -12Z"/>${word(224, 90, 46, '30', 'k1')}
${rects('k4', [[18, 122, 92, 18], [150, 122, 60, 18]], 5)}${rects('k5', [[114, 122, 32, 18], [214, 122, 88, 18]], 5)}${rects('k3', [[18, 146, 140, 18], [204, 146, 98, 18]], 5)}
<path class="white" d="M130 112h20v8l-7 7v45h-6v-45l-7 -7Z"/>`,

  coins: `<rect class="k3" width="320" height="180"/><path class="k2" d="M0 180L120 0H190L70 180Z"/>
${[[70, 104, 50], [128, 66, 38], [140, 132, 30]].map(([x, y, r]) => `<circle class="k4" cx="${x + 5}" cy="${y + 5}" r="${r}"/><circle class="k5" cx="${x}" cy="${y}" r="${r}"/><circle class="k6" cx="${x}" cy="${y}" r="${r * 0.74}"/><path class="k4" fill-rule="evenodd" d="M${x} ${y - r * 0.44}L${x + r * 0.4} ${y - r * 0.2}V${y + r * 0.22}L${x} ${y + r * 0.46}L${x - r * 0.4} ${y + r * 0.22}V${y - r * 0.2}ZM${x - r * 0.13} ${y - r * 0.12}h${r * 0.26}v${r * 0.26}h${-r * 0.26}Z"/>`).join('')}
<rect class="white" x="196" y="38" width="104" height="104" rx="12"/>
<path class="black" fill-rule="evenodd" d="M208 50h32v32h-32ZM215 57h18v18h-18ZM256 50h32v32h-32ZM263 57h18v18h-18ZM208 98h32v32h-32ZM215 105h18v18h-18ZM250 92h12v12h-12ZM268 92h20v10h-20ZM250 112h10v18h-10ZM268 110h10v10h-10ZM278 120h10v10h-10ZM246 58h5v24h-5Z"/>`,

  brush: `<rect class="k4" width="320" height="180"/><path class="k5" d="M0 132C60 96 90 168 150 130C206 94 236 150 320 96V180H0Z"/><path class="k3" d="M0 160C70 130 120 178 190 150C240 130 280 160 320 138V180H0Z"/>
<rect class="k1" x="28" y="28" width="104" height="104" rx="24"/>${word(41, 99, 54, 'Ps')}
<g transform="rotate(38 226 84)"><rect class="k1" x="214" y="-14" width="24" height="84" rx="10"/><rect class="shade" x="210" y="62" width="32" height="22" rx="4"/><path class="white" d="M210 84h32c4 22 -4 38 -16 56c-12 -18 -20 -34 -16 -56Z"/></g>`,

  platform: `<rect class="k3" width="320" height="180"/>${cloud(34, 58, 0.9)}${cloud(214, 46, 1.1)}
${rects('k2', [[0, 142, 128, 38], [178, 142, 142, 38], [104, 92, 74, 18]])}${rects('k5', [[0, 142, 128, 10], [178, 142, 142, 10], [104, 92, 74, 8]])}
<rect class="k6" x="120" y="36" width="42" height="42" rx="8" transform="rotate(-9 141 57)"/><g transform="rotate(-9 141 57)"><rect class="k1" x="133" y="50" width="6" height="12" rx="3"/><rect class="k1" x="148" y="50" width="6" height="12" rx="3"/></g>
<path class="k6" d="M264 142V74h6v68Z"/><path class="white" d="M270 76L306 90L270 104Z"/>${rects('k4', [[206, 118, 24, 24], [230, 118, 24, 24], [218, 94, 24, 24]], 4)}`,

  menu: `<rect class="k3" width="320" height="180"/><path class="k2" d="M0 138H320V180H0Z"/>
<rect class="k5" x="224" y="58" width="44" height="40" rx="8"/><rect class="k4" x="212" y="98" width="68" height="46" rx="6"/><path class="k4" d="M216 144h26v36h-26ZM250 144h26v36h-26Z"/><rect class="k1" x="234" y="72" width="6" height="10" rx="3"/><rect class="k1" x="252" y="72" width="6" height="10" rx="3"/>
<rect class="k1" x="18" y="20" width="166" height="132" rx="14"/><path class="k4" d="M32 20h138a14 14 0 0 1 14 14v10H18V34a14 14 0 0 1 14 -14Z"/>
${[62, 88, 114].map((y, i) => `<rect class="k5" x="32" y="${y}" width="${[72, 54, 64][i]}" height="10" rx="5"/><rect class="${i === 2 ? 'k3' : 'k6'}" x="138" y="${y - 4}" width="32" height="18" rx="9"/><circle class="${i === 2 ? 'k5' : 'k2'}" cx="${i === 2 ? 147 : 161}" cy="${y + 5}" r="6"/>`).join('')}`,

  tools: `<rect class="k4" width="320" height="180"/><path class="k3" d="M0 118H320V180H0Z"/>${word(18, 150, 116, '5')}
${[[128, 60], [204, 60], [280, 60], [166, 122], [242, 122]].map(([x, y]) => `<circle class="k1" cx="${x}" cy="${y}" r="29"/>`).join('')}
<path class="k6" d="M118 72L136 44L144 50L126 78L115 80Z"/><path class="k6" d="M198 46L220 40V70A8 7 0 1 1 214 64V50L204 53V74A8 7 0 1 1 198 68Z"/><path class="k6" d="M280 42L297 51V70L280 79L263 70V51Z"/><path class="k5" d="M280 60L297 51V70L280 79Z"/>
<path class="k6" d="M149 108H183V136H149Z"/><path class="k1" d="M160 114L174 122L160 130Z"/><path class="k6" d="M225 108H259V136H225ZM232 115H252V123H232ZM232 127H246V130H232Z" fill-rule="evenodd"/>`,

  note: `<rect class="k2" width="320" height="180"/><circle class="k4" cx="112" cy="92" r="70"/><circle class="k5" cx="112" cy="92" r="54"/><path class="k1" d="M100 56L142 46V104A17 14 0 1 1 130 91V68L112 72V113A17 14 0 1 1 100 100Z"/>
${[34, 62, 46, 78, 52, 30].map((h, i) => `<rect class="${i % 2 ? 'k6' : 'k4'}" x="${204 + i * 17}" y="${150 - h}" width="11" height="${h}" rx="5"/>`).join('')}${word(202, 62, 46, '0:10')}`,

  build: `<rect class="k4" width="320" height="180"/>${cloud(20, 44, 1)}<path class="k3" d="M0 150H320V180H0Z"/>
<path class="k6" d="M62 150V84H122V150ZM182 150V44H246V150Z"/><path class="k5" d="M122 150L182 90V150ZM122 84H182V97L122 157Z"/><path class="k2" d="M62 114H122V120H62ZM89 84H95V150H89ZM182 92H246V98H182ZM211 44H217V150H211ZM122 150L182 90V99L131 150Z"/>
<circle class="k1" cx="92" cy="38" r="13"/><path class="k1" d="M78 55H106L112 84H72Z"/>`,

  photo: `<rect class="k3" width="320" height="180"/>
<g transform="rotate(-5 86 92)"><rect class="white" x="20" y="34" width="128" height="112" rx="8"/><rect class="k5" x="30" y="44" width="108" height="78"/><circle class="k6" cx="110" cy="64" r="11"/><path class="k2" d="M30 122L66 76L90 104L104 90L138 122Z"/></g>
<path class="k6" d="M156 84H176V72L200 91L176 110V98H156Z"/>
<rect class="k1" x="208" y="38" width="98" height="104" rx="10"/><path class="k5" d="M240 70V112L276 91Z"/>${[48, 66, 84, 102, 120].map((y) => `<rect class="k4" x="213" y="${y}" width="8" height="9" rx="2"/><rect class="k4" x="293" y="${y}" width="8" height="9" rx="2"/>`).join('')}
<path class="white" d="M250 8C253 22 258 27 272 30C258 33 253 38 250 52C247 38 242 33 228 30C242 27 247 22 250 8Z"/>`,

  console: `<rect class="k2" width="320" height="180"/><rect class="k1" x="66" y="14" width="188" height="110" rx="10"/><rect class="k4" x="76" y="24" width="168" height="90"/><circle class="k5" cx="190" cy="66" r="24"/><path class="k3" d="M76 114V84h22V66h24v26h14V74h26v20h20V82h26v18h16v14Z"/><path class="k1" d="M140 124h40l8 12h-56Z"/>
<path class="k6" d="M112 134C122 126 140 130 160 130S198 126 208 134C222 146 230 166 226 180H200C196 170 188 164 178 164H142C132 164 124 170 120 180H94C90 166 98 146 112 134Z"/><circle class="k3" cx="196" cy="150" r="6"/><circle class="k3" cx="184" cy="142" r="4"/><path class="k3" d="M122 142h6v5h5v6h-5v5h-6v-5h-5v-6h5Z"/>`,

  phone: `<rect class="k4" width="320" height="180"/><path class="k5" d="M196 0H320V180H140Z"/>
<rect class="k1" x="38" y="14" width="86" height="152" rx="16"/><rect class="k3" x="46" y="26" width="70" height="128" rx="6"/><path class="k6" d="M70 58V94L100 76Z"/>${rects('k5', [[52, 116, 30, 10], [86, 116, 24, 10]], 3)}${rects('k4', [[52, 132, 44, 10], [100, 132, 10, 10]], 3)}
<g transform="translate(222 92) rotate(18)"><circle class="k1" cx="-24" cy="44" r="19"/><circle class="k5" cx="-24" cy="44" r="9"/><circle class="k1" cx="24" cy="44" r="19"/><circle class="k5" cx="24" cy="44" r="9"/><path class="white" d="M-14 28L26 -62C34 -58 36 -48 32 -38L4 26Z"/><path class="shade" d="M14 28L-26 -62C-34 -58 -36 -48 -32 -38L-4 26Z"/><circle class="k1" cx="0" cy="6" r="5"/></g>`,

  shield: `<rect class="k3" width="320" height="180"/><circle class="k4" cx="98" cy="90" r="82"/><path class="k6" d="M98 24L150 42V88C150 124 128 148 98 160C68 148 46 124 46 88V42Z"/><path class="k5" d="M98 24L150 42V88C150 124 128 148 98 160Z"/><path class="k1" d="M70 90L80 80L93 93L118 66L128 76L93 113Z"/>
${[0, 1, 2, 3].map((i) => `<rect class="k1" x="${182 + i * 32}" y="66" width="27" height="42" rx="7"/><circle class="k6" cx="${195.5 + i * 32}" cy="87" r="5"/>`).join('')}<rect class="k5" x="182" y="122" width="84" height="10" rx="5"/>`,

  blocks: `<rect class="k4" width="320" height="180"/><rect class="k1" x="22" y="22" width="220" height="136" rx="12"/><path class="k5" d="M34 22H230a12 12 0 0 1 12 12V48H22V34a12 12 0 0 1 12 -12Z"/>${[36, 50, 64].map((x) => `<circle class="k3" cx="${x}" cy="35" r="5"/>`).join('')}
${[[44, 92], [104, 92], [164, 92]].map(([x, y], i) => `<path class="${['k5', 'k6', 'k4'][i]}" d="M${x + 12} ${y - 24}H${x + 38}L${x + 52} ${y - 8}L${x + 25} ${y + 28}L${x - 2} ${y - 8}Z"/><path class="k3" d="M${x - 2} ${y - 8}H${x + 52}L${x + 25} ${y + 28}Z" opacity="0.45"/>`).join('')}${rects('k3', [[48, 134, 44, 8], [108, 134, 44, 8], [168, 134, 44, 8]], 4)}
<path class="white" d="M218 96H242C236 78 270 78 264 96H292V122C310 116 310 150 292 144V170H266C272 152 238 152 244 170H218Z"/>`,

  cubes: `<rect class="k4" width="320" height="180"/>${cloud(28, 48, 0.9)}${cloud(236, 40, 0.8)}
${cube(40, 128, 44, ['k6', 'k3', 'k2'])}${cube(128, 128, 44, ['k6', 'k3', 'k2'])}${cube(216, 128, 44, ['k6', 'k3', 'k2'])}${cube(84, 88, 44, ['k5', 'k2', 'k1'])}${cube(172, 88, 44, ['k5', 'k2', 'k1'])}${cube(128, 44, 44, ['white', 'k5', 'k3'])}`,
};
