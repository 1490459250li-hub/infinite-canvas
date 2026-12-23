/**
 * tarot-22-deck-data.js
 * 3D 玄穹占卜 · 马赛大阿卡纳完整扩展数据包（纯净离线零依赖 ES5/ES6）
 * 挂载全局变量: window.SNC_TAROT_22_DATA
 */
(function (root) {
  "use strict";

  var NEW_ARCANA_SPECS = [
    {
      id: "0",
      name: "愚者 · 天王",
      fr: "LE MAT",
      latin: "Uranus · Initium",
      esotericIcon: "sign-aquarius"
    },
    {
      id: "IV",
      name: "皇帝 · 白羊",
      fr: "L'EMPEREUR",
      latin: "Aries · Imperium",
      esotericIcon: "sign-aries"
    },
    {
      id: "V",
      name: "教皇 · 金牛",
      fr: "LE PAPE",
      latin: "Taurus · Clavis",
      esotericIcon: "sign-taurus"
    },
    {
      id: "VIII",
      name: "正义 · 天秤",
      fr: "LA JUSTICE",
      latin: "Libra · Aequilibrium",
      esotericIcon: "sign-libra"
    },
    {
      id: "XII",
      name: "倒吊人 · 海王",
      fr: "LE PENDU",
      latin: "Neptunus · Suspensio",
      esotericIcon: "sign-pisces"
    },
    {
      id: "XIII",
      name: "死神 · 天蝎",
      fr: "L'ARCANE SANS NOM",
      latin: "Scorpio · Transmutatio",
      esotericIcon: "sign-scorpio"
    },
    {
      id: "XV",
      name: "恶魔 · 摩羯",
      fr: "LE DIABLE",
      latin: "Capricornus · Vinculum",
      esotericIcon: "sign-capricorn"
    },
    {
      id: "XVI",
      name: "高塔 · 火星",
      fr: "LA MAISON DIEU",
      latin: "Mars · Fulmen",
      esotericIcon: "planet-mars"
    },
    {
      id: "XIX",
      name: "太阳 · 太阳",
      fr: "LE SOLEIL",
      latin: "Sol · Claritas",
      esotericIcon: "planet-sun"
    },
    {
      id: "XX",
      name: "审判 · 冥王",
      fr: "LE JUGEMENT",
      latin: "Pluto · Renovatio",
      esotericIcon: "sign-scorpio"
    }
  ];

  var NEW_ARCANA_SVGS = {
    "0":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M84 96 A72 72 0 0 0 84 220 M156 96 A72 72 0 0 1 156 220" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<circle cx="120" cy="158" r="56" stroke-width="0.9" stroke-opacity="0.55"/>' +
        '<ellipse cx="120" cy="108" rx="46" ry="14" transform="rotate(-18 120 108)" stroke-width="1.5"/>' +
        '<ellipse cx="120" cy="108" rx="34" ry="9" transform="rotate(18 120 108)" stroke-width="1.0" stroke-dasharray="3 4"/>' +
        '<circle cx="120" cy="108" r="14" stroke-width="2.0"/>' +
        '<circle cx="120" cy="108" r="7" fill="#ffffff" fill-opacity="0.28" stroke-width="1.4"/>' +
        '<path d="M120 84 L120 74 M120 142 L120 132 M96 108 L86 108 M154 108 L144 108 M103 91 L97 85 M137 91 L143 85 M103 125 L97 131 M137 125 L143 131" stroke-width="1.2"/>' +
        '<path d="M62 214 L174 134" stroke-width="2.2"/>' +
        '<path d="M66 218 L178 138" stroke-width="0.9" stroke-opacity="0.65"/>' +
        '<path d="M150 151 C156 164 168 172 158 184 C148 194 134 184 136 172 C137 164 144 157 150 151 Z" fill="#ffffff" fill-opacity="0.18" stroke-width="1.7"/>' +
        '<path d="M142 157 L154 169" stroke-width="1.2"/>' +
        '<path d="M84 166 C84 156 96 154 98 164 C106 162 108 174 98 176 C100 185 88 187 86 177 C77 178 75 167 84 166 Z" fill="#ffffff" fill-opacity="0.22" stroke-width="1.4"/>' +
        '<path d="M52 252 L88 228 L112 238 L128 224 L152 248 L188 258" stroke-width="1.9"/>' +
        '<path d="M56 262 L88 239 L114 249 L132 235 L154 256 L184 266" stroke-width="1.1" stroke-opacity="0.7"/>' +
        '<path d="M68 271 Q94 261 120 271 Q146 280 174 269" stroke-width="1.3" stroke-dasharray="4 4"/>' +
        '<path d="M58 50 L60 55 L65 57 L60 59 L58 64 L56 59 L51 57 L56 55 Z M182 50 L184 55 L189 57 L184 59 L182 64 L180 59 L175 57 L180 55 Z" stroke-width="1.1"/>' +
        '<path d="M58 232 L59.5 236 L63.5 237.5 L59.5 239 L58 243 L56.5 239 L52.5 237.5 L56.5 236 Z M182 232 L183.5 236 L187.5 237.5 L183.5 239 L182 243 L180.5 239 L176.5 237.5 L180.5 236 Z" stroke-width="1.0"/>' +
        '<circle cx="120" cy="54" r="1.6" fill="#ffffff"/><circle cx="76" cy="76" r="1.2" fill="#ffffff"/><circle cx="164" cy="76" r="1.2" fill="#ffffff"/><circle cx="120" cy="204" r="1.4" fill="#ffffff"/>' +
      '</svg>',

    "IV":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M78 96 A74 74 0 0 0 78 220 M162 96 A74 74 0 0 1 162 220" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<path d="M68 122 L68 256 L172 256 L172 122" stroke-width="2.1"/>' +
        '<path d="M76 126 L76 248 L164 248 L164 126" stroke-width="1.1"/>' +
        '<path d="M60 256 L180 256 L176 266 L64 266 Z" stroke-width="1.8"/>' +
        '<path d="M64 122 L176 122 M72 114 L168 114" stroke-width="1.5"/>' +
        '<path d="M120 112 C110 86 84 74 68 88 C56 99 64 118 79 114 C89 111 91 99 83 96" stroke-width="2.2"/>' +
        '<path d="M120 112 C130 86 156 74 172 88 C184 99 176 118 161 114 C151 111 149 99 157 96" stroke-width="2.2"/>' +
        '<path d="M120 118 C111 96 90 84 76 94 M120 118 C129 96 150 84 164 94" stroke-width="1.0" stroke-opacity="0.7"/>' +
        '<polygon points="94,108 100,82 111,96 120,76 129,96 140,82 146,108" fill="#ffffff" fill-opacity="0.18" stroke-width="1.8"/>' +
        '<circle cx="120" cy="61" r="8" stroke-width="1.8"/>' +
        '<path d="M120 45 L120 53 M114 49 L126 49 M120 69 L120 242" stroke-width="1.7"/>' +
        '<polygon points="120,140 152,158 152,202 120,226 88,202 88,158" stroke-width="2.0"/>' +
        '<polygon points="120,149 144,163 144,197 120,216 96,197 96,163" stroke-width="1.1"/>' +
        '<polygon points="120,162 135,180 120,198 105,180" fill="#ffffff" fill-opacity="0.28" stroke-width="1.5"/>' +
        '<path d="M88 180 L152 180" stroke-width="1.2" stroke-dasharray="3 3"/>' +
        '<path d="M58 50 L60 55 L65 57 L60 59 L58 64 L56 59 L51 57 L56 55 Z M182 50 L184 55 L189 57 L184 59 L182 64 L180 59 L175 57 L180 55 Z" stroke-width="1.1"/>' +
        '<path d="M58 228 L59.5 232 L63.5 233.5 L59.5 235 L58 239 L56.5 235 L52.5 233.5 L56.5 232 Z M182 228 L183.5 232 L187.5 233.5 L183.5 235 L182 239 L180.5 235 L176.5 233.5 L180.5 232 Z" stroke-width="1.0"/>' +
        '<circle cx="98" cy="64" r="1.4" fill="#ffffff"/><circle cx="142" cy="64" r="1.4" fill="#ffffff"/><circle cx="82" cy="238" r="1.2" fill="#ffffff"/><circle cx="158" cy="238" r="1.2" fill="#ffffff"/>' +
      '</svg>',

    "V":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M80 94 A72 72 0 0 0 80 222 M160 94 A72 72 0 0 1 160 222" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<rect x="60" y="92" width="16" height="162" stroke-width="1.8"/>' +
        '<rect x="164" y="92" width="16" height="162" stroke-width="1.8"/>' +
        '<path d="M68 96 L68 250 M172 96 L172 250 M56 92 L80 92 M160 92 L184 92 M56 254 L80 254 M160 254 L184 254" stroke-width="1.1"/>' +
        '<path d="M98 92 C98 68 108 54 120 48 C132 54 142 68 142 92 Z" fill="#ffffff" fill-opacity="0.16" stroke-width="1.9"/>' +
        '<path d="M96 92 Q120 84 144 92 M100 80 Q120 73 140 80 M106 68 Q120 63 134 68" stroke-width="1.4"/>' +
        '<path d="M120 48 L120 264" stroke-width="2.1"/>' +
        '<path d="M108 108 L132 108 M102 122 L138 122 M96 136 L144 136" stroke-width="1.9"/>' +
        '<circle cx="120" cy="166" r="13" fill="#ffffff" fill-opacity="0.24" stroke-width="1.7"/>' +
        '<path d="M104 144 A17 17 0 0 0 136 144" stroke-width="1.8"/>' +
        '<path d="M88 232 L148 186" stroke-width="2.2"/>' +
        '<path d="M152 232 L92 186" stroke-width="2.2"/>' +
        '<circle cx="84" cy="236" r="9" stroke-width="1.8"/>' +
        '<circle cx="156" cy="236" r="9" stroke-width="1.8"/>' +
        '<path d="M144 189 L152 195 M138 194 L145 200 M96 189 L88 195 M102 194 L95 200" stroke-width="1.7"/>' +
        '<path d="M102 248 Q120 236 138 248 M92 262 L148 262" stroke-width="1.2" stroke-dasharray="3 3"/>' +
        '<path d="M58 48 L60 53 L65 55 L60 57 L58 62 L56 57 L51 55 L56 53 Z M182 48 L184 53 L189 55 L184 57 L182 62 L180 57 L175 55 L180 53 Z" stroke-width="1.1"/>' +
        '<path d="M88 64 L89.5 68 L93.5 69.5 L89.5 71 L88 75 L86.5 71 L82.5 69.5 L86.5 68 Z M152 64 L153.5 68 L157.5 69.5 L153.5 71 L152 75 L150.5 71 L146.5 69.5 L150.5 68 Z" stroke-width="1.0"/>' +
        '<circle cx="120" cy="43" r="1.7" fill="#ffffff"/><circle cx="102" cy="166" r="1.2" fill="#ffffff"/><circle cx="138" cy="166" r="1.2" fill="#ffffff"/><circle cx="120" cy="270" r="1.4" fill="#ffffff"/>' +
      '</svg>',

    "VIII":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M80 96 A74 74 0 0 0 80 220 M160 96 A74 74 0 0 1 160 220" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<path d="M72 248 L72 110 A48 48 0 0 1 168 110 L168 248" stroke-width="1.0" stroke-opacity="0.5"/>' +
        '<polygon points="120,46 126,64 126,226 114,226 114,64" fill="#ffffff" fill-opacity="0.16" stroke-width="1.9"/>' +
        '<path d="M120 52 L120 264" stroke-width="1.4"/>' +
        '<path d="M96 226 Q120 236 144 226 M102 222 L138 222" stroke-width="2.1"/>' +
        '<circle cx="120" cy="264" r="6" fill="#ffffff" fill-opacity="0.3" stroke-width="1.8"/>' +
        '<path d="M62 118 L178 118" stroke-width="2.2"/>' +
        '<path d="M68 113 Q120 105 172 113" stroke-width="1.1"/>' +
        '<polygon points="120,104 134,118 120,132 106,118" fill="#ffffff" fill-opacity="0.28" stroke-width="1.8"/>' +
        '<path d="M76 118 L58 178 M76 118 L94 178 M76 118 L76 178" stroke-width="1.2"/>' +
        '<path d="M164 118 L146 178 M164 118 L182 178 M164 118 L164 178" stroke-width="1.2"/>' +
        '<path d="M54 178 A22 18 0 0 0 98 178 Z" fill="#ffffff" fill-opacity="0.2" stroke-width="1.9"/>' +
        '<path d="M142 178 A22 18 0 0 0 186 178 Z" fill="#ffffff" fill-opacity="0.2" stroke-width="1.9"/>' +
        '<path d="M60 184 Q76 196 92 184 M148 184 Q164 196 180 184" stroke-width="1.1"/>' +
        '<path d="M88 210 Q120 198 152 210 M82 246 L158 246" stroke-width="1.1" stroke-dasharray="4 4"/>' +
        '<path d="M58 50 L60 55 L65 57 L60 59 L58 64 L56 59 L51 57 L56 55 Z M182 50 L184 55 L189 57 L184 59 L182 64 L180 59 L175 57 L180 55 Z" stroke-width="1.1"/>' +
        '<path d="M58 240 L59.5 244 L63.5 245.5 L59.5 247 L58 251 L56.5 247 L52.5 245.5 L56.5 244 Z M182 240 L183.5 244 L187.5 245.5 L183.5 247 L182 251 L180.5 247 L176.5 245.5 L180.5 244 Z" stroke-width="1.0"/>' +
        '<circle cx="76" cy="111" r="2" fill="#ffffff"/><circle cx="164" cy="111" r="2" fill="#ffffff"/><circle cx="102" cy="86" r="1.3" fill="#ffffff"/><circle cx="138" cy="86" r="1.3" fill="#ffffff"/>' +
      '</svg>',

    "XII":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M82 96 A72 72 0 0 0 82 222 M158 96 A72 72 0 0 1 158 222" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<rect x="60" y="58" width="120" height="10" stroke-width="2.0"/>' +
        '<path d="M74 68 L74 244 M82 68 L82 244 M158 68 L158 244 M166 68 L166 244" stroke-width="1.5"/>' +
        '<path d="M74 114 C64 106 62 96 70 92 C74 96 74 106 74 114 M166 114 C176 106 178 96 170 92 C166 96 166 106 166 114" stroke-width="1.4"/>' +
        '<path d="M120 68 L120 132" stroke-width="2.2"/>' +
        '<path d="M114 78 L126 78 M114 86 L126 86 M114 94 L126 94" stroke-width="1.3"/>' +
        '<path d="M120 124 L94 146 L146 146 L120 184" stroke-width="2.1"/>' +
        '<polygon points="94,146 146,146 120,192" fill="#ffffff" fill-opacity="0.16" stroke-width="1.6"/>' +
        '<polygon points="104,152 136,152 120,180" stroke-width="1.1"/>' +
        '<circle cx="120" cy="222" r="22" stroke-width="1.8"/>' +
        '<circle cx="120" cy="222" r="11" fill="#ffffff" fill-opacity="0.28" stroke-width="1.5"/>' +
        '<path d="M120 192 L120 200 M120 244 L120 254 M90 222 L98 222 M142 222 L150 222 M99 201 L105 207 M141 201 L135 207 M99 243 L105 237 M141 243 L135 237" stroke-width="1.3"/>' +
        '<path d="M120 200 L120 242 M108 212 C108 224 132 224 132 212" stroke-width="1.4"/>' +
        '<path d="M72 260 Q96 250 120 260 Q144 270 168 260" stroke-width="1.4"/>' +
        '<path d="M84 268 Q102 260 120 268 Q138 275 156 268" stroke-width="1.0" stroke-dasharray="3 3"/>' +
        '<path d="M58 44 L60 49 L65 51 L60 53 L58 58 L56 53 L51 51 L56 49 Z M182 44 L184 49 L189 51 L184 53 L182 58 L180 53 L175 51 L180 49 Z" stroke-width="1.1"/>' +
        '<path d="M58 242 L59.5 246 L63.5 247.5 L59.5 249 L58 253 L56.5 249 L52.5 247.5 L56.5 246 Z M182 242 L183.5 246 L187.5 247.5 L183.5 249 L182 253 L180.5 249 L176.5 247.5 L180.5 246 Z" stroke-width="1.0"/>' +
        '<circle cx="102" cy="108" r="1.4" fill="#ffffff"/><circle cx="138" cy="108" r="1.4" fill="#ffffff"/><circle cx="96" cy="186" r="1.2" fill="#ffffff"/><circle cx="144" cy="186" r="1.2" fill="#ffffff"/>' +
      '</svg>',

    "XIII":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M80 96 A74 74 0 0 0 80 220 M160 96 A74 74 0 0 1 160 220" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<path d="M74 260 L152 68" stroke-width="2.3"/>' +
        '<path d="M79 262 L156 72" stroke-width="1.0" stroke-opacity="0.65"/>' +
        '<path d="M152 68 C118 54 74 68 58 106 C86 86 122 86 146 102 Z" fill="#ffffff" fill-opacity="0.22" stroke-width="2.0"/>' +
        '<path d="M148 74 C118 64 84 74 68 98" stroke-width="1.1"/>' +
        '<path d="M90 194 A34 34 0 1 0 150 194 A26 26 0 1 1 90 194 Z" fill="#ffffff" fill-opacity="0.2" stroke-width="1.8"/>' +
        '<circle cx="120" cy="176" r="18" stroke-width="1.7"/>' +
        '<path d="M120 158 C128 164 134 172 128 182 C122 190 112 188 110 178 C108 170 116 164 122 168 C126 172 122 179 118 177" stroke-width="1.5"/>' +
        '<path d="M120 158 C108 156 98 164 102 176 M120 158 C132 156 142 164 138 176 M102 176 C100 188 110 196 120 194 M138 176 C140 188 130 196 120 194" stroke-width="1.3"/>' +
        '<path d="M120 144 C104 128 84 128 80 142 C84 152 104 152 120 144 M120 144 C136 128 156 128 160 142 C156 152 136 152 120 144" stroke-width="1.4"/>' +
        '<path d="M64 252 L176 252" stroke-width="1.8"/>' +
        '<path d="M92 252 A28 28 0 0 1 148 252" fill="#ffffff" fill-opacity="0.16" stroke-width="1.6"/>' +
        '<path d="M120 214 L120 222 M96 226 L102 232 M144 226 L138 232 M82 242 L90 245 M158 242 L150 245" stroke-width="1.2"/>' +
        '<path d="M76 264 L164 264" stroke-width="1.0" stroke-dasharray="4 4"/>' +
        '<path d="M58 50 L60 55 L65 57 L60 59 L58 64 L56 59 L51 57 L56 55 Z M182 50 L184 55 L189 57 L184 59 L182 64 L180 59 L175 57 L180 55 Z" stroke-width="1.1"/>' +
        '<path d="M58 232 L59.5 236 L63.5 237.5 L59.5 239 L58 243 L56.5 239 L52.5 237.5 L56.5 236 Z M182 232 L183.5 236 L187.5 237.5 L183.5 239 L182 243 L180.5 239 L176.5 237.5 L180.5 236 Z" stroke-width="1.0"/>' +
        '<circle cx="164" cy="96" r="1.6" fill="#ffffff"/><circle cx="88" cy="116" r="1.2" fill="#ffffff"/><circle cx="156" cy="176" r="1.2" fill="#ffffff"/><circle cx="120" cy="126" r="1.5" fill="#ffffff"/>' +
      '</svg>',

    "XV":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M80 96 A74 74 0 0 0 80 220 M160 96 A74 74 0 0 1 160 220" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<circle cx="120" cy="148" r="54" stroke-width="1.8"/>' +
        '<circle cx="120" cy="148" r="48" stroke-width="0.9" stroke-opacity="0.6"/>' +
        '<path d="M104 100 C92 78 72 64 56 54 C64 74 74 92 92 104" stroke-width="2.1"/>' +
        '<path d="M136 100 C148 78 168 64 184 54 C176 74 166 92 148 104" stroke-width="2.1"/>' +
        '<path d="M72 72 L82 68 M78 82 L88 78 M168 72 L158 68 M162 82 L152 78" stroke-width="1.1"/>' +
        '<polygon points="120,196 150,108 75,162 165,162 90,108" stroke-width="1.9"/>' +
        '<polygon points="120,186 144,116 84,158 156,158 96,116" stroke-width="0.9" stroke-opacity="0.65"/>' +
        '<polygon points="120,130 132,148 120,166 108,148" fill="#ffffff" fill-opacity="0.28" stroke-width="1.6"/>' +
        '<path d="M120 74 C128 84 128 96 120 104 C112 96 112 84 120 74 Z" fill="#ffffff" fill-opacity="0.22" stroke-width="1.5"/>' +
        '<path d="M120 196 L120 244" stroke-width="1.9"/>' +
        '<rect x="82" y="244" width="76" height="16" stroke-width="2.0"/>' +
        '<path d="M74 260 L166 260 L162 268 L78 268 Z" stroke-width="1.4"/>' +
        '<path d="M114 218 C100 218 90 226 80 232 M126 218 C140 218 150 226 160 232" stroke-width="1.6" stroke-dasharray="6 3"/>' +
        '<circle cx="70" cy="236" r="10" stroke-width="1.8"/>' +
        '<circle cx="170" cy="236" r="10" stroke-width="1.8"/>' +
        '<path d="M58 112 L60 117 L65 119 L60 121 L58 126 L56 121 L51 119 L56 117 Z M182 112 L184 117 L189 119 L184 121 L182 126 L180 121 L175 119 L180 117 Z" stroke-width="1.1"/>' +
        '<path d="M98 54 L99.5 58 L103.5 59.5 L99.5 61 L98 65 L96.5 61 L92.5 59.5 L96.5 58 Z M142 54 L143.5 58 L147.5 59.5 L143.5 61 L142 65 L140.5 61 L136.5 59.5 L140.5 58 Z" stroke-width="1.0"/>' +
        '<circle cx="120" cy="54" r="1.6" fill="#ffffff"/><circle cx="70" cy="236" r="2.2" fill="#ffffff"/><circle cx="170" cy="236" r="2.2" fill="#ffffff"/><circle cx="120" cy="224" r="1.4" fill="#ffffff"/>' +
      '</svg>',

    "XVI":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M78 98 A74 74 0 0 0 78 222 M162 98 A74 74 0 0 1 162 222" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<polygon points="94,116 146,116 154,256 86,256" stroke-width="2.1"/>' +
        '<polygon points="100,122 140,122 147,250 93,250" stroke-width="1.0" stroke-opacity="0.65"/>' +
        '<path d="M90 116 L90 104 L104 104 L104 112 L114 112 L114 104 L126 104 L126 112 L136 112 L136 104 L150 104 L150 116" stroke-width="1.8"/>' +
        '<path d="M98 154 L142 154 M96 188 L144 188 M92 222 L148 222" stroke-width="1.0" stroke-opacity="0.55"/>' +
        '<path d="M112 152 L112 136 A8 8 0 0 1 128 136 L128 152 Z" fill="#ffffff" fill-opacity="0.24" stroke-width="1.5"/>' +
        '<path d="M113 186 L113 172 A7 7 0 0 1 127 172 L127 186 Z" stroke-width="1.4"/>' +
        '<path d="M110 256 L110 232 A10 10 0 0 1 130 232 L130 256" stroke-width="1.6"/>' +
        '<polygon points="90,88 98,64 112,78 122,58 132,76 146,66 148,90" transform="rotate(-14 118 76)" fill="#ffffff" fill-opacity="0.18" stroke-width="1.8"/>' +
        '<path d="M180 48 L142 86 L158 92 L124 126" stroke-width="2.4"/>' +
        '<path d="M174 48 L138 84" stroke-width="1.0" stroke-opacity="0.7"/>' +
        '<path d="M116 96 L104 88 M136 102 L154 98 M102 110 L84 102 M146 116 L166 114" stroke-width="1.3"/>' +
        '<path d="M74 148 C78 154 78 160 74 164 C70 160 70 154 74 148 Z M168 156 C172 162 172 168 168 172 C164 168 164 162 168 156 Z" fill="#ffffff" fill-opacity="0.26" stroke-width="1.3"/>' +
        '<path d="M66 190 C70 196 70 202 66 206 C62 202 62 196 66 190 Z M174 196 C178 202 178 208 174 212 C170 208 170 202 174 196 Z" stroke-width="1.3"/>' +
        '<path d="M62 266 L86 256 L154 256 L178 266 L166 272 L74 272 Z" stroke-width="1.8"/>' +
        '<path d="M58 50 L60 55 L65 57 L60 59 L58 64 L56 59 L51 57 L56 55 Z M182 232 L183.5 236 L187.5 237.5 L183.5 239 L182 243 L180.5 239 L176.5 237.5 L180.5 236 Z" stroke-width="1.1"/>' +
        '<path d="M58 232 L59.5 236 L63.5 237.5 L59.5 239 L58 243 L56.5 239 L52.5 237.5 L56.5 236 Z M84 56 L85.5 60 L89.5 61.5 L85.5 63 L84 67 L82.5 63 L78.5 61.5 L82.5 60 Z" stroke-width="1.0"/>' +
        '<circle cx="154" cy="54" r="1.5" fill="#ffffff"/><circle cx="78" cy="124" r="1.3" fill="#ffffff"/><circle cx="164" cy="134" r="1.3" fill="#ffffff"/><circle cx="120" cy="208" r="1.4" fill="#ffffff"/>' +
      '</svg>',

    "XIX":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M74 102 A76 76 0 0 0 74 210 M166 102 A76 76 0 0 1 166 210" stroke-width="1.2" stroke-dasharray="5 5"/>' +
        '<circle cx="120" cy="126" r="32" stroke-width="2.1"/>' +
        '<circle cx="120" cy="126" r="24" stroke-width="1.1"/>' +
        '<circle cx="120" cy="126" r="13" fill="#ffffff" fill-opacity="0.3" stroke-width="1.6"/>' +
        '<circle cx="120" cy="126" r="3" fill="#ffffff"/>' +
        '<path d="M120 50 L120 88 M120 164 L120 200 M48 126 L82 126 M158 126 L192 126" stroke-width="1.9"/>' +
        '<path d="M68 74 L94 100 M172 74 L146 100 M68 178 L94 152 M172 178 L146 152" stroke-width="1.8"/>' +
        '<path d="M135 92 Q142 74 150 62 M105 92 Q98 74 90 62 M154 111 Q172 104 184 96 M86 111 Q68 104 56 96" stroke-width="1.3"/>' +
        '<path d="M135 160 Q142 178 150 190 M105 160 Q98 178 90 190 M154 141 Q172 148 184 156 M86 141 Q68 148 56 156" stroke-width="1.3"/>' +
        '<path d="M58 222 L182 222 L182 260 L58 260 Z" stroke-width="1.9"/>' +
        '<path d="M58 222 L58 214 L74 214 L74 222 M92 222 L92 214 L108 214 L108 222 M132 222 L132 214 L148 214 L148 222 M166 222 L166 214 L182 214 L182 222" stroke-width="1.5"/>' +
        '<path d="M58 241 L182 241 M90 222 L90 241 M150 222 L150 241 M120 241 L120 260" stroke-width="1.0" stroke-opacity="0.6"/>' +
        '<circle cx="84" cy="204" r="9" fill="#ffffff" fill-opacity="0.2" stroke-width="1.5"/>' +
        '<circle cx="156" cy="204" r="9" fill="#ffffff" fill-opacity="0.2" stroke-width="1.5"/>' +
        '<path d="M84 213 L84 256 M156 213 L156 256 M76 238 Q84 230 92 238 M148 238 Q156 230 164 238" stroke-width="1.4"/>' +
        '<path d="M68 268 L172 268" stroke-width="1.1" stroke-dasharray="4 4"/>' +
        '<path d="M58 48 L60 53 L65 55 L60 57 L58 62 L56 57 L51 55 L56 53 Z M182 48 L184 53 L189 55 L184 57 L182 62 L180 57 L175 55 L180 53 Z" stroke-width="1.1"/>' +
        '<path d="M120 226 L122 231 L127 233 L122 235 L120 240 L118 235 L113 233 L118 231 Z" stroke-width="1.1"/>' +
        '<circle cx="120" cy="44" r="1.6" fill="#ffffff"/><circle cx="72" cy="126" r="1.2" fill="#ffffff"/><circle cx="168" cy="126" r="1.2" fill="#ffffff"/><circle cx="120" cy="208" r="1.4" fill="#ffffff"/>' +
      '</svg>',

    "XX":
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 340" fill="none" stroke="#ffffff" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M78 96 A74 74 0 0 0 78 220 M162 96 A74 74 0 0 1 162 220" stroke-width="1.3" stroke-dasharray="5 5"/>' +
        '<path d="M74 72 C82 54 102 52 110 62 C116 48 134 48 138 62 C148 54 164 58 166 74" stroke-width="1.7"/>' +
        '<path d="M116 64 L116 118 L102 142 L138 142 L124 118 L124 64 Z" fill="#ffffff" fill-opacity="0.2" stroke-width="1.9"/>' +
        '<path d="M120 56 L120 142 M100 142 Q120 150 140 142" stroke-width="1.3"/>' +
        '<rect x="124" y="88" width="28" height="28" stroke-width="1.6"/>' +
        '<path d="M138 92 L138 112 M128 102 L148 102" stroke-width="1.5"/>' +
        '<path d="M104 152 Q120 162 136 152 M92 164 Q120 178 148 164 M80 176 Q120 194 160 176" stroke-width="1.3" stroke-dasharray="4 3"/>' +
        '<path d="M120 202 C104 188 76 176 58 188 C68 202 88 210 112 214" fill="#ffffff" fill-opacity="0.16" stroke-width="1.8"/>' +
        '<path d="M120 202 C136 188 164 176 182 188 C172 202 152 210 128 214" fill="#ffffff" fill-opacity="0.16" stroke-width="1.8"/>' +
        '<path d="M68 192 C82 196 98 202 110 208 M172 192 C158 196 142 202 130 208" stroke-width="1.1"/>' +
        '<polygon points="120,188 125,200 137,205 125,210 120,222 115,210 103,205 115,200" fill="#ffffff" fill-opacity="0.3" stroke-width="1.5"/>' +
        '<polygon points="78,236 162,236 154,264 86,264" stroke-width="2.0"/>' +
        '<polygon points="86,242 154,242 148,258 92,258" stroke-width="1.0" stroke-opacity="0.65"/>' +
        '<path d="M68 236 L172 236 M94 270 L146 270" stroke-width="1.3"/>' +
        '<path d="M58 50 L60 55 L65 57 L60 59 L58 64 L56 59 L51 57 L56 55 Z M182 50 L184 55 L189 57 L184 59 L182 64 L180 59 L175 57 L180 55 Z" stroke-width="1.1"/>' +
        '<path d="M58 240 L59.5 244 L63.5 245.5 L59.5 247 L58 251 L56.5 247 L52.5 245.5 L56.5 244 Z M182 240 L183.5 244 L187.5 245.5 L183.5 247 L182 251 L180.5 247 L176.5 245.5 L180.5 244 Z" stroke-width="1.0"/>' +
        '<circle cx="94" cy="94" r="1.4" fill="#ffffff"/><circle cx="164" cy="112" r="1.3" fill="#ffffff"/><circle cx="120" cy="176" r="1.4" fill="#ffffff"/><circle cx="120" cy="250" r="1.5" fill="#ffffff"/>' +
      '</svg>'
  };

  var NEW_ARCANA_WEST_STARS = {
    "0": {
      lines: [
        [[-0.74, -0.32], [-0.36, -0.46], [-0.04, -0.26], [0.22, -0.38], [0.56, -0.22]],
        [[-0.04, -0.26], [-0.14, 0.04], [0.16, 0.14], [0.38, 0.44], [0.68, 0.62]],
        [[-0.14, 0.04], [-0.46, 0.34], [-0.24, 0.66]]
      ],
      stars: [
        [-0.74, -0.32, 2],
        [-0.36, -0.46, 1],
        [-0.04, -0.26, 2],
        [0.22, -0.38, 3],
        [0.56, -0.22, 2],
        [-0.14, 0.04, 3],
        [0.16, 0.14, 2],
        [0.38, 0.44, 1],
        [0.68, 0.62, 3],
        [-0.46, 0.34, 4],
        [-0.24, 0.66, 3]
      ]
    },
    "IV": {
      lines: [
        [[-0.68, -0.36], [-0.14, -0.22], [0.34, 0.02], [0.62, 0.28], [0.46, 0.44]],
        [[-0.14, -0.22], [-0.42, 0.18], [-0.08, 0.48]]
      ],
      stars: [
        [-0.68, -0.36, 1],
        [-0.14, -0.22, 1],
        [0.34, 0.02, 2],
        [0.62, 0.28, 3],
        [0.46, 0.44, 4],
        [-0.42, 0.18, 3],
        [-0.08, 0.48, 4]
      ]
    },
    "V": {
      lines: [
        [[-0.78, -0.58], [-0.26, -0.16], [0.06, 0.06], [0.44, 0.34], [0.76, 0.48]],
        [[-0.66, -0.22], [-0.22, 0.08], [0.06, 0.06]],
        [[0.06, 0.06], [-0.12, 0.46], [-0.48, 0.62]],
        [[-0.58, 0.28], [-0.48, 0.18], [-0.38, 0.26]]
      ],
      stars: [
        [-0.78, -0.58, 1],
        [-0.26, -0.16, 2],
        [0.06, 0.06, 1],
        [0.44, 0.34, 3],
        [0.76, 0.48, 2],
        [-0.66, -0.22, 2],
        [-0.22, 0.08, 3],
        [-0.12, 0.46, 3],
        [-0.48, 0.62, 4],
        [-0.58, 0.28, 3],
        [-0.48, 0.18, 2],
        [-0.38, 0.26, 4]
      ]
    },
    "VIII": {
      lines: [
        [[0.02, -0.64], [-0.56, -0.08], [0.0, 0.24], [0.58, -0.06], [0.02, -0.64]],
        [[-0.56, -0.08], [-0.42, 0.56]],
        [[0.58, -0.06], [0.46, 0.58]],
        [[-0.56, -0.08], [0.58, -0.06]]
      ],
      stars: [
        [0.02, -0.64, 1],
        [-0.56, -0.08, 1],
        [0.58, -0.06, 2],
        [0.0, 0.24, 3],
        [-0.42, 0.56, 2],
        [0.46, 0.58, 3],
        [0.0, -0.08, 4]
      ]
    },
    "XII": {
      lines: [
        [[-0.72, -0.44], [-0.54, -0.62], [-0.34, -0.46], [-0.48, -0.24], [-0.72, -0.44]],
        [[-0.48, -0.24], [-0.18, 0.12], [0.14, 0.54], [0.36, 0.16], [0.56, -0.26]],
        [[0.56, -0.26], [0.74, -0.46], [0.62, -0.64], [0.42, -0.46], [0.56, -0.26]]
      ],
      stars: [
        [-0.72, -0.44, 3],
        [-0.54, -0.62, 2],
        [-0.34, -0.46, 3],
        [-0.48, -0.24, 2],
        [-0.18, 0.12, 3],
        [0.14, 0.54, 1],
        [0.36, 0.16, 3],
        [0.56, -0.26, 2],
        [0.74, -0.46, 3],
        [0.62, -0.64, 4],
        [0.42, -0.46, 3]
      ]
    },
    "XIII": {
      lines: [
        [[-0.72, -0.58], [-0.48, -0.34], [-0.16, -0.18], [0.12, 0.04], [0.24, 0.36], [0.48, 0.56], [0.72, 0.42], [0.64, 0.22]],
        [[-0.48, -0.34], [-0.76, -0.26]],
        [[-0.48, -0.34], [-0.56, -0.02]]
      ],
      stars: [
        [-0.72, -0.58, 2],
        [-0.76, -0.26, 2],
        [-0.56, -0.02, 3],
        [-0.48, -0.34, 2],
        [-0.16, -0.18, 1],
        [0.12, 0.04, 2],
        [0.24, 0.36, 3],
        [0.48, 0.56, 2],
        [0.72, 0.42, 1],
        [0.64, 0.22, 2]
      ]
    },
    "XV": {
      lines: [
        [[-0.74, -0.46], [-0.28, -0.16], [0.24, -0.14], [0.72, -0.42]],
        [[-0.74, -0.46], [-0.36, 0.28], [0.06, 0.58], [0.44, 0.22], [0.72, -0.42]],
        [[-0.28, -0.16], [0.06, 0.58]]
      ],
      stars: [
        [-0.74, -0.46, 2],
        [-0.28, -0.16, 3],
        [0.24, -0.14, 3],
        [0.72, -0.42, 1],
        [-0.36, 0.28, 2],
        [0.06, 0.58, 2],
        [0.44, 0.22, 3],
        [-0.58, -0.56, 4]
      ]
    },
    "XVI": {
      lines: [
        [[-0.62, 0.58], [-0.24, 0.22], [0.14, -0.12], [0.58, -0.56]],
        [[0.26, -0.56], [0.58, -0.56], [0.58, -0.24]],
        [[-0.44, -0.12], [-0.08, -0.34], [0.28, -0.02], [-0.04, 0.36], [-0.44, -0.12]]
      ],
      stars: [
        [-0.62, 0.58, 2],
        [-0.24, 0.22, 1],
        [0.14, -0.12, 1],
        [0.58, -0.56, 1],
        [0.26, -0.56, 3],
        [0.58, -0.24, 3],
        [-0.44, -0.12, 3],
        [-0.08, -0.34, 2],
        [0.28, -0.02, 4],
        [-0.04, 0.36, 3]
      ]
    },
    "XIX": {
      lines: [
        [[0.0, -0.66], [0.46, -0.46], [0.66, 0.0], [0.46, 0.46], [0.0, 0.66], [-0.46, 0.46], [-0.66, 0.0], [-0.46, -0.46], [0.0, -0.66]],
        [[0.0, -0.66], [0.0, 0.66]],
        [[-0.66, 0.0], [0.66, 0.0]],
        [[-0.46, -0.46], [0.46, 0.46]]
      ],
      stars: [
        [0.0, 0.0, 1],
        [0.0, -0.66, 1],
        [0.46, -0.46, 2],
        [0.66, 0.0, 2],
        [0.46, 0.46, 2],
        [0.0, 0.66, 1],
        [-0.46, 0.46, 2],
        [-0.66, 0.0, 2],
        [-0.46, -0.46, 2]
      ]
    },
    "XX": {
      lines: [
        [[-0.76, -0.24], [-0.36, -0.04], [0.0, 0.14], [0.36, -0.04], [0.76, -0.24]],
        [[0.0, -0.66], [0.0, 0.14], [0.0, 0.64]],
        [[-0.36, -0.04], [-0.48, 0.34], [0.0, 0.64], [0.48, 0.34], [0.36, -0.04]]
      ],
      stars: [
        [0.0, -0.66, 1],
        [-0.76, -0.24, 2],
        [-0.36, -0.04, 2],
        [0.0, 0.14, 1],
        [0.36, -0.04, 2],
        [0.76, -0.24, 2],
        [-0.48, 0.34, 3],
        [0.48, 0.34, 3],
        [0.0, 0.64, 1]
      ]
    }
  };

  var ARCANA_22_ORACLES = {
    "0": {
      id: "0",
      uprightKeywords: "初念 · 启程",
      uprightVerse: "天王星风掠过崖畔，行者负囊轻踏虚空，于无名星轨之外开启新章。",
      uprightOracle: "放下旧有成见与多余包袱，以澄明好奇心迈出第一步，旷野自有回响。",
      reversedKeywords: "躁进 · 失察",
      reversedVerse: "星云未散便纵身而跃，步履轻浮于悬崖边缘，未能看清脚下暗流走向。",
      reversedOracle: "放缓匆忙起念的脚步，先核验眼前根基与细节，待视野清明再启行囊。"
    },
    "I": {
      id: "I",
      uprightKeywords: "聚灵 · 显化",
      uprightVerse: "水星流光凝于案前，魔术师指天画地，令四元素在静默意志中归位成形。",
      uprightOracle: "此刻所缺并非外援，而是专注落实；调动手边已有资源，将构想化为现实。",
      reversedKeywords: "散念 · 虚巧",
      reversedVerse: "银汞四散难成器皿，案上法器虽齐却各自为政，徒留繁复构想而未动寸土。",
      reversedOracle: "收敛分散的精力与过度修饰，回归最核心的一件事，以诚意取代机巧。"
    },
    "II": {
      id: "II",
      uprightKeywords: "静水 · 幽觉",
      uprightVerse: "新月垂照黑白双柱，女祭司怀抱密卷端坐帷前，于无声深海中映见实相。",
      uprightOracle: "答案尚在潜意识深处孕育，不必急于追问表象，静候直觉与梦境悄然浮现。",
      reversedKeywords: "蔽心 · 迟疑",
      reversedVerse: "薄雾遮断月面清辉，心湖被杂音惊起微澜，明知内在低语却仍向外求索。",
      reversedOracle: "暂离喧扰讯息与他人口舌，诚实面对被搁置的感受，勿让犹豫掩盖本心。"
    },
    "III": {
      id: "III",
      uprightKeywords: "丰饶 · 滋长",
      uprightVerse: "金星晨露润泽麦穗，皇后倚坐星冠花园，万物在温和节律里自然舒展繁盛。",
      uprightOracle: "以耐心与美感悉心浇灌所爱之事，滋养自身亦善待他人，丰收将水到渠成。",
      reversedKeywords: "倦怠 · 滞育",
      reversedVerse: "枝叶过密反遮晴光，沃土因过度付出而渐显疲惫，花期在焦灼等待中稍迟。",
      reversedOracle: "先将关怀收归己身，理清界限并留出休养空间，唯有心田松润方能再生新芽。"
    },
    "IV": {
      id: "IV",
      uprightKeywords: "立序 · 稳固",
      uprightVerse: "白羊烈阳铸就石座，皇帝执权杖以定疆界，于纷繁星象间建立清晰法度。",
      uprightOracle: "以理性框架统筹全局，明确权责与长远规划，坚定执行即可构筑可靠根基。",
      reversedKeywords: "僵执 · 失衡",
      reversedVerse: "铁律过紧反缚生机，石阶森严却少了回旋余地，掌控之念渐生无形倦压。",
      reversedOracle: "审视规则是否已成束缚，在原则之外保留弹性与倾听，刚柔并济方能久安。"
    },
    "V": {
      id: "V",
      uprightKeywords: "传灯 · 契约",
      uprightVerse: "金牛古殿钟声清越，教皇交错圣钥启迪后学，令历代智慧在礼序中薪火相承。",
      uprightOracle: "尊重专业积累与诚信约定，虚心向良师益友请益，在稳健共识里寻得长策。",
      reversedKeywords: "泥古 · 拘泥",
      reversedVerse: "旧钥难开新锁之门，繁文缛节遮蔽了典籍本意，心念在成规之内踟蹰不前。",
      reversedOracle: "辨别传统中的精华与陈壳，不必盲从他人模板，于独立思辨里重订个人准则。"
    },
    "VI": {
      id: "VI",
      uprightKeywords: "合契 · 抉择",
      uprightVerse: "双子星辉交映云端，双影并立于分岔古道，在坦诚共振中辨明心之所向。",
      uprightOracle: "以真实价值为尺作出郑重选择，珍惜彼此呼应的同行者，同心方能越过歧路。",
      reversedKeywords: "游移 · 失谐",
      reversedVerse: "双星错轨微生杂音，心意在权衡利弊间左右摇摆，承诺因含糊而渐显疏离。",
      reversedOracle: "停止两头讨好与反复试探，先厘清内心真正的底线，再与重要之人坦诚对话。"
    },
    "VII": {
      id: "VII",
      uprightKeywords: "驭势 · 疾进",
      uprightVerse: "巨蟹银甲映照星穹，战车统御黑白双兽破风前行，以定力驾驭奔涌浪潮。",
      uprightOracle: "方向既明便当果断推进，整合矛盾情绪化作前行动力，稳握缰绳直抵目标。",
      reversedKeywords: "偏航 · 急躁",
      reversedVerse: "双骥分驰令车轮微斜，外在速度盖过了内在罗盘，越是催促越难聚力成势。",
      reversedOracle: "暂时收缰校准航向，先安顿内心波动与分歧意见，步调一致后再加速奔赴。"
    },
    "VIII": {
      id: "VIII",
      uprightKeywords: "衡平 · 明断",
      uprightVerse: "天秤秋分昼夜均分，正义女神悬剑持衡，于纤毫之间丈量因果与清明公正。",
      uprightOracle: "剥离情绪滤镜以事实为据，坦然承担选择带来的回响，公允处事终得心安。",
      reversedKeywords: "偏颇 · 规避",
      reversedVerse: "天平微倾于执念一侧，明镜蒙尘致使轻重失准，迟迟不愿直面失衡的症结。",
      reversedOracle: "诚实检视自身是否隐含偏见，及时修补失衡的关系或契约，莫让小差积成远阂。"
    },
    "IX": {
      id: "IX",
      uprightKeywords: "孤灯 · 析微",
      uprightVerse: "处女宫秋露未晞，隐者手提六芒微灯，在寂静星尘中独步辨析幽微。",
      uprightOracle: "退守喧嚣之外，以冷静秩序审视内心，真相常隐于克制之中。",
      reversedKeywords: "闭目 · 孤执",
      reversedVerse: "寒山雾重灯火内敛，久居寂境渐与人间失联，过度苛察反令心绪陷入回环。",
      reversedOracle: "莫将独处变成封闭自守，适时走出思虑迷宫，向可信赖的同伴敞开一扇微窗。"
    },
    "X": {
      id: "X",
      uprightKeywords: "流转 · 契机",
      uprightVerse: "木星大轮徐徐旋动，四象星环顺应天时交替升降，新的周期正于此刻启幕。",
      uprightOracle: "顺势接纳眼前的转折与机遇，在变动中守住中心定锚，时节更迭自有佳音。",
      reversedKeywords: "阻滞 · 执常",
      reversedVerse: "轮轴暂遇逆风微顿，心念仍恋旧日顺境不肯松手，徒增与时势角力的疲惫。",
      reversedOracle: "理解起伏本是周期常态，不必强求一成不变，借此低潮盘整积蓄以待下一次回升。"
    },
    "XI": {
      id: "XI",
      uprightKeywords: "柔韧 · 驯心",
      uprightVerse: "狮子骄阳照亮旷野，智者以轻柔双掌安抚雄狮，令炽烈本能化为澄明勇气。",
      uprightOracle: "真正的笃定源于温和克制而非强硬对抗，接纳内心锋芒，以耐心与慈悲成事。",
      reversedKeywords: "耗神 · 气馁",
      reversedVerse: "烈日渐隐云层之后，自我怀疑悄然消耗内在元气，急于证明反令心弦紧绷。",
      reversedOracle: "不必时刻维持无瑕姿态，允许自己短暂歇息，从微小确幸中重拾温柔的底气。"
    },
    "XII": {
      id: "XII",
      uprightKeywords: "悬照 · 易位",
      uprightVerse: "海王星潮浸润古木，倒吊者悬于天地之间，以颠倒视野映出头顶静谧光环。",
      uprightOracle: "暂缓强推无果的僵局，换一个角度重新审视得失，主动停驻往往孕育深刻洞见。",
      reversedKeywords: "虚耗 · 滞留",
      reversedVerse: "潮汐退去仍久悬未落，在无谓忍耐中蹉跎了清晰节点，明可转身却犹疑不决。",
      reversedOracle: "辨明哪些等待已失去意义，适时松开过时的执念与角色，脚踏实地重启步履。"
    },
    "XIII": {
      id: "XIII",
      uprightKeywords: "蜕变 · 新生",
      uprightVerse: "天蝎深秋霜刃刈尽枯枝，新月玫瑰于破晓微光中静静舒瓣，旧章落幕新序初成。",
      uprightOracle: "坦然告别业已完成使命的阶段，不必留恋褪去的旧壳，彻底清理方能迎接新生。",
      reversedKeywords: "恋旧 · 延宕",
      reversedVerse: "落叶盘桓枝头不肯辞秋，明知季候已换却仍紧握残章，令新芽迟迟无处破土。",
      reversedOracle: "温和而坚定地完成早该画下的句点，放下对未知的过度设防，蜕变本是自然归途。"
    },
    "XIV": {
      id: "XIV",
      uprightKeywords: "调和 · 澄明",
      uprightVerse: "射手晴空彩虹横贯，天使于双杯间倾注清泉，令寒热两极在绵长节律中融为一体。",
      uprightOracle: "以不疾不徐的节奏平衡工作与生活，融合不同观点与专长，中道之中自有长效。",
      reversedKeywords: "失度 · 急躁",
      reversedVerse: "杯中流水忽急忽缓，极端情绪与繁杂欲念打乱原有章法，难寻片刻松弛平衡。",
      reversedOracle: "及时收回过度透支的脚步，简化日常作息与情绪消耗，先恢复平稳节律再谋远图。"
    },
    "XV": {
      id: "XV",
      uprightKeywords: "觉察 · 破执",
      uprightVerse: "摩羯黑曜映照星锁，双环看似相扣实则松垂，炽烈欲念正试炼着灵魂的清醒尺度。",
      uprightOracle: "直面深藏的执着与物质诱惑，看清束缚大多源于自身依恋，觉察即是解脱的起点。",
      reversedKeywords: "松绑 · 复明",
      reversedVerse: "暗室微光穿透沉重锁链，迷雾散后方见门扉从未上闩，久缚之心渐获轻盈自由。",
      reversedOracle: "趁此刻清醒果断断舍消耗性的习惯或关系，重掌生活主导权，莫再回头徘徊。"
    },
    "XVI": {
      id: "XVI",
      uprightKeywords: "破壁 · 顿悟",
      uprightVerse: "火星电光骤落高塔之巅，虚饰金冠在雷鸣中碎作星火，厚重旧墙豁然敞开天光。",
      uprightOracle: "突发变动实为推倒脆弱假象的契机，不必徒劳修补失衡旧局，于空明处重建真实。",
      reversedKeywords: "余震 · 缓释",
      reversedVerse: "远雷低鸣尚未直击塔身，裂缝早已显露于砖石之间，延迟变革只令压力暗自累积。",
      reversedOracle: "主动在可控范围内做出必要调整，以温和改革化解潜在隐患，比被动等待更从容。"
    },
    "XVII": {
      id: "XVII",
      uprightKeywords: "星引 · 澄澈",
      uprightVerse: "水瓶清夜八芒星耀，素影临池倾洒甘露，希望如不熄微光静静流淌于大地与心湖。",
      uprightOracle: "经历起伏后正步入疗愈与澄清之境，信赖长远愿景并保持真诚，星途自会次第点亮。",
      reversedKeywords: "微茫 · 倦心",
      reversedVerse: "云翳暂掩远方星标，漫长跋涉令眼眸渐生倦意，误将一时幽暗视作长夜无明。",
      reversedOracle: "收回对宏大结果的焦灼盯视，先照料眼前微小的希冀与热情，信心会在静养中回暖。"
    },
    "XVIII": {
      id: "XVIII",
      uprightKeywords: "月影 · 潜思",
      uprightVerse: "双鱼潮汐轻拍古塔，月华在深潭投下层叠倒影，梦境与未明之境正悄然浮上水面。",
      uprightOracle: "雾中行路宜缓不宜急，细辨事实与想象的边界，尊重直觉提示但暂缓草率定论。",
      reversedKeywords: "雾散 · 见微",
      reversedVerse: "晓风轻拂令水波渐平，盘桓心头的疑云正逐层褪色，潜藏角落的端倪渐趋清晰。",
      reversedOracle: "不必再被旧日臆测牵绊，以理性核验浮现的真相，步履踏实走出朦胧地带。"
    },
    "XIX": {
      id: "XIX",
      uprightKeywords: "朗照 · 丰明",
      uprightVerse: "骄阳当空洒下金辉，葵花向暖于石墙之前齐放，一切隐晦皆在坦荡晴光下昭然若揭。",
      uprightOracle: "此刻宜敞开心扉展现真实才华，以坦率与热忱拥抱合作与欢聚，明朗前行必有嘉果。",
      reversedKeywords: "薄云 · 暂敛",
      reversedVerse: "晴光偶被浮云轻遮，盛景未失只是稍敛锋芒，过度追求完美反令欢愉打了折扣。",
      reversedOracle: "放下对外界掌声的过度执念，回归纯粹做这件事的喜悦，微云散后晴空依旧如故。"
    },
    "XX": {
      id: "XX",
      uprightKeywords: "唤醒 · 焕新",
      uprightVerse: "冥王星号角响彻云端，沉睡羽翼迎着破晓清音舒展，过往历练在此刻凝成蜕变召唤。",
      uprightOracle: "倾听内心深处久违的召唤，总结过往得失并宽恕曾经的青涩，以崭新格局奔赴下程。",
      reversedKeywords: "迟回 · 自省",
      reversedVerse: "清钟回荡却仍掩耳徘徊，旧日懊悔牵绊着启程双足，对变革的犹疑延缓了觉醒回声。",
      reversedOracle: "停止反复苛责过往选择，从经验中提取智慧而非负罪感，轻装响应当下真正的呼唤。"
    },
    "XXI": {
      id: "XXI",
      uprightKeywords: "圆满 · 归境",
      uprightVerse: "土星桂环合拢四象星图，行者于星穹中央轻舞回旋，漫长旅途终臻丰盈圆融之境。",
      uprightOracle: "阶段性功业已近瓜熟蒂落，珍视一路积累的完整视野，在庆贺圆满之余从容迎向新纪。",
      reversedKeywords: "未竟 · 补阙",
      reversedVerse: "桂环尚余最后一寸未合，行百里者临近终点稍显松懈，仍待几笔细工方称完备。",
      reversedOracle: "耐心收拢尚未落定的尾声细节，不必急于翻篇而留遗憾，补齐最后一步即见大成。"
    }
  };

  var payload = {
    NEW_ARCANA_SPECS: NEW_ARCANA_SPECS,
    NEW_ARCANA_SVGS: NEW_ARCANA_SVGS,
    NEW_ARCANA_WEST_STARS: NEW_ARCANA_WEST_STARS,
    ARCANA_22_ORACLES: ARCANA_22_ORACLES
  };

  /* v3.14 · P3 多语言：按语言返回逐字段合并的签文（缺字段回退 en → 中文原文）。
     zh / zh-TW 直接用原创原文；其它语种 = en 全量词典 + 该语种部分词典覆盖
     （ja/ko/fr/de/es 先覆盖牌名与正逆位关键词，长签诗/神谕暂用英文兜底）。 */
  function tarotLangKey(lang) {
    var c = String(lang || '').toLowerCase();
    if (c.indexOf('zh-tw') === 0 || c.indexOf('zh-hant') === 0 || c.indexOf('zh_hant') === 0) return 'tw';
    if (!c || c.indexOf('zh') === 0) return '';
    if (c.indexOf('ja') === 0) return 'ja';
    if (c.indexOf('ko') === 0) return 'ko';
    if (c.indexOf('fr') === 0) return 'fr';
    if (c.indexOf('de') === 0) return 'de';
    if (c.indexOf('es') === 0) return 'es';
    return 'en';
  }
  function tarotEnDict(lang) {
    var key = tarotLangKey(lang);
    if (!key) return null;
    var pack = root.SNC_TAROT_I18N || (typeof window !== 'undefined' && window.SNC_TAROT_I18N) || {};
    var en = pack.en || {};
    if (key === 'tw') return pack.tw || en;
    var sec = (key !== 'en' && pack[key]) || null;
    if (!sec) return en;
    var out = {};
    Object.keys(en).concat(Object.keys(sec)).forEach(function (id) {
      out[id] = Object.assign({}, en[id] || {}, sec[id] || {});
    });
    return out;
  }
  payload.forLang = function (lang) {
    var dict = tarotEnDict(lang);
    if (!dict) return ARCANA_22_ORACLES;
    var out = {};
    Object.keys(ARCANA_22_ORACLES).forEach(function (id) {
      var zh = ARCANA_22_ORACLES[id], d = dict[id] || {};
      var r = { id: id };
      ['name', 'uprightKeywords', 'uprightVerse', 'uprightOracle', 'reversedKeywords', 'reversedVerse', 'reversedOracle'].forEach(function (f) {
        r[f] = (d[f] != null && d[f] !== '') ? d[f] : (zh[f] || '');
      });
      out[id] = r;
    });
    return out;
  };
  payload.namesForLang = function (lang) {
    var dict = tarotEnDict(lang) || {};
    var out = {};
    NEW_ARCANA_SPECS.forEach(function (s) { if (dict[s.id] && dict[s.id].name) out[s.id] = dict[s.id].name; });
    Object.keys(dict).forEach(function (id) { if (dict[id] && dict[id].name) out[id] = dict[id].name; });
    return out;
  };

  if (typeof window !== "undefined") {
    window.SNC_TAROT_22_DATA = payload;
  } else if (root) {
    root.SNC_TAROT_22_DATA = payload;
  }

  // 自检逻辑：校验 10 张新牌规格/图标白名单/SVG(>=14元素)/星座归一化坐标 + 22 张双态签文完整非空
  (function selfCheck(d) {
    var req10 = ["0", "IV", "V", "VIII", "XII", "XIII", "XV", "XVI", "XIX", "XX"];
    var req22 = ["0", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI"];
    var iconWhitelist = { "sign-aquarius": 1, "sign-aries": 1, "sign-taurus": 1, "sign-libra": 1, "sign-pisces": 1, "sign-scorpio": 1, "sign-capricorn": 1, "planet-mars": 1, "planet-sun": 1 };
    var oracleKeys = ["id", "uprightKeywords", "uprightVerse", "uprightOracle", "reversedKeywords", "reversedVerse", "reversedOracle"];
    var specOk = d.NEW_ARCANA_SPECS.length === 10 && d.NEW_ARCANA_SPECS.every(function (s, i) { return s.id === req10[i] && !!iconWhitelist[s.esotericIcon]; });
    var svgOk = req10.every(function (k) { var s = d.NEW_ARCANA_SVGS[k] || ""; return s.indexOf('viewBox="0 0 240 340"') > -1 && (s.match(/<(path|circle|polygon|rect|ellipse|line)\b/g) || []).length >= 14; });
    var starOk = req10.every(function (k) { var st = d.NEW_ARCANA_WEST_STARS[k]; return st && st.lines.length > 0 && st.stars.length >= 5 && st.stars.every(function (p) { return p[0] >= -1 && p[0] <= 1 && p[1] >= -1 && p[1] <= 1 && p[2] >= 1 && p[2] <= 4; }); });
    var oracleOk = req22.every(function (k) { var o = d.ARCANA_22_ORACLES[k]; return o && o.id === k && oracleKeys.every(function (f) { return typeof o[f] === "string" && o[f].length > 0; }); });
    if (!(specOk && svgOk && starOk && oracleOk)) { throw new Error("[SNC_TAROT_22_DATA] Self-check failed: " + JSON.stringify({ specOk: specOk, svgOk: svgOk, starOk: starOk, oracleOk: oracleOk })); }
    if (typeof console !== "undefined" && console.info) { console.info("[SNC_TAROT_22_DATA] Self-check passed: 10 specs/SVGs/star-maps & 22 dual-state oracles verified."); }
  })(payload);
})(typeof globalThis !== "undefined" ? globalThis : this);