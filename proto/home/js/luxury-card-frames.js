/**
 * luxury-card-frames.js
 * Collector-grade foil-stamped SVG border & card-back engine for C1 / C2 / C3.
 * Strict Safe-Zone Contract (viewBox="0 0 380 610"):
 *   - Top border stack:       y in [8, 16]   (clears .cdm-top-bar at y=21..51)
 *   - Bottom border stack:    y in [592, 602] (clears .cdm-nav at y=554..584)
 *   - Left / Right side rail: x in [8, 28] & [352, 372] (clears body x=40..340 & nav x=42..338)
 *   - Top numeral cartouche:  y in [54, 76], clear center x in [132, 248]
 *   - Mandorla & halo rings:  y in [84, 314] (centered 190,199, rx=82, ry=99)
 *   - Divider rule:           y = 543 (clears body y=322..538 and nav y=554..584)
 */
(function (global) {
  'use strict';

  var META = {
    c1: {
      id: 'c1',
      code: 'C1',
      badge: 'SCHEME C1 · BAROQUE FOIL',
      name: 'Theory11 维多利亚巴洛克烫金',
      lineage: 'Monarchs · Artisans · Citizens',
      notes: '四重精密细框 + 珠链点轨 + 对称茛苕卷草角花 + 光翼太阳徽章 + 菱格微压纹'
    },
    c2: {
      id: 'c2',
      code: 'C2',
      badge: 'SCHEME C2 · GOTHIC COLD FOIL',
      name: 'Stockholm17 哥特新艺术冷箔',
      lineage: 'Cartomancer · Keymaster · Rising Spade',
      notes: '三叶尖拱建筑窗框 + 鞭梢植物卷须 + 神圣几何切线星图 + 密钥剑尾徽饰'
    },
    c3: {
      id: 'c3',
      code: 'C3',
      badge: 'SCHEME C3 · DUAL-REALM RELIC',
      name: '暗黑圣殿雕花 × 昼宵双仪演化',
      lineage: 'Diablo Tarot × Stockholm17',
      notes: '昼仪暗黑教堂棘刺玫瑰窗 vs 宵仪汉唐宋青铜回纹·浑仪二十八宿刻度'
    }
  };

  function safeUid(uid) {
    return String(uid || 'snc-card').replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function sharedDefs(id, isInner, extraDefs) {
    var darkSoftA = isInner ? '0.52' : '0.42';
    var darkSoftB = isInner ? '0.26' : '0.22';
    return (
      '<defs>' +
      '<linearGradient id="' + id + '-foil" gradientUnits="userSpaceOnUse" x1="18" y1="24" x2="362" y2="586">' +
      '<stop offset="0%" style="stop-color:var(--foil-a,#8e682c)"/>' +
      '<stop offset="28%" style="stop-color:var(--foil-c,#f0d494)"/>' +
      '<stop offset="52%" style="stop-color:var(--foil-d,#fff5d6)"/>' +
      '<stop offset="76%" style="stop-color:var(--foil-b,#c89d54)"/>' +
      '<stop offset="100%" style="stop-color:var(--foil-a,#8e682c)"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + '-foil-soft" gradientUnits="userSpaceOnUse" x1="18" y1="24" x2="362" y2="586">' +
      '<stop offset="0%" style="stop-color:var(--foil-a,#8e682c);stop-opacity:' + darkSoftA + '"/>' +
      '<stop offset="50%" style="stop-color:var(--foil-c,#f0d494);stop-opacity:0.72"/>' +
      '<stop offset="100%" style="stop-color:var(--foil-b,#c89d54);stop-opacity:' + darkSoftB + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + '-foil-hi" gradientUnits="userSpaceOnUse" x1="360" y1="40" x2="20" y2="570">' +
      '<stop offset="0%" style="stop-color:var(--foil-d,#fff5d6);stop-opacity:0.95"/>' +
      '<stop offset="50%" style="stop-color:var(--foil-b,#c89d54);stop-opacity:0.65"/>' +
      '<stop offset="100%" style="stop-color:var(--foil-c,#f0d494);stop-opacity:0.92"/>' +
      '</linearGradient>' +
      (extraDefs || '') +
      '</defs>'
    );
  }

  function mirror4Use(defId) {
    return (
      '<use href="#' + defId + '"/>' +
      '<use href="#' + defId + '" transform="translate(380,0) scale(-1,1)"/>' +
      '<use href="#' + defId + '" transform="translate(0,610) scale(1,-1)"/>' +
      '<use href="#' + defId + '" transform="translate(380,610) scale(-1,-1)"/>'
    );
  }

  function mirrorLRUse(defId) {
    return (
      '<use href="#' + defId + '"/>' +
      '<use href="#' + defId + '" transform="translate(380,0) scale(-1,1)"/>'
    );
  }

  function rotate180Use(defId) {
    return (
      '<use href="#' + defId + '"/>' +
      '<use href="#' + defId + '" transform="rotate(180 190 305)"/>'
    );
  }

  function radialTicks(cx, cy, rx, ry, count, innerLen, outerLen, strokeUrl, width, op) {
    var out = '<g stroke="' + strokeUrl + '" stroke-width="' + (width || 0.75) + '" stroke-linecap="round" opacity="' + (op || 0.85) + '">';
    for (var i = 0; i < count; i++) {
      var a = (Math.PI * 2 * i) / count;
      var cos = Math.cos(a);
      var sin = Math.sin(a);
      var x1 = (cx + cos * (rx + innerLen)).toFixed(2);
      var y1 = (cy + sin * (ry + innerLen)).toFixed(2);
      var x2 = (cx + cos * (rx + outerLen)).toFixed(2);
      var y2 = (cy + sin * (ry + outerLen)).toFixed(2);
      out += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>';
    }
    return out + '</g>';
  }

  function diamond(cx, cy, r, fill, stroke, sw) {
    return (
      '<polygon points="' +
      cx + ',' + (cy - r) + ' ' +
      (cx + r) + ',' + cy + ' ' +
      cx + ',' + (cy + r) + ' ' +
      (cx - r) + ',' + cy + '" ' +
      (fill ? 'fill="' + fill + '" ' : 'fill="none" ') +
      (stroke ? 'stroke="' + stroke + '" stroke-width="' + (sw || 0.8) + '"' : '') +
      '/>'
    );
  }

  /* =========================================================================
   * C1: Theory11 Victorian Baroque Foil (Monarchs / Artisans / Citizens)
   * ========================================================================= */
  function buildC1Frame(id, isInner) {
    var foil = 'url(#' + id + '-foil)';
    var soft = 'url(#' + id + '-foil-soft)';
    var hi = 'url(#' + id + '-foil-hi)';
    var patId = id + '-c1-hatch';
    var maskId = id + '-c1-bmask';
    var cId = id + '-c1-corner';
    var flId = id + '-c1-flank';

    var defs =
      '<pattern id="' + patId + '" width="10" height="10" patternUnits="userSpaceOnUse">' +
      '<path d="M0,5 L5,0 L10,5 L5,10 Z" fill="none" stroke="' + soft + '" stroke-width="0.45" opacity="0.40"/>' +
      '<circle cx="5" cy="5" r="0.6" fill="' + foil + '" opacity="0.42"/>' +
      '</pattern>' +
      // Mask confines micro-lattice STRICTLY to outer margin & upper/lower bevels (clear of top bar & nav)
      '<mask id="' + maskId + '">' +
      '<rect x="8" y="8" width="364" height="594" rx="15" fill="#fff"/>' +
      '<rect x="27" y="18" width="326" height="572" rx="10" fill="#000"/>' +
      '</mask>' +
      '<g id="' + cId + '">' +
      // Strictly confined to corner + side rail x in [8, 28], NEVER crossing x >= 32 inside y in [18, 52] or [548, 588]
      '<path d="M8,46 L8,18 Q8,8 18,8 L42,8" fill="none" stroke="' + foil + '" stroke-width="1.8"/>' +
      '<path d="M12,54 C12,26 14,14 34,12" fill="none" stroke="' + foil + '" stroke-width="0.85"/>' +
      '<path d="M12,62 C20,62 23,74 16,80 C11,84 11,93 18,97 C24,100 26,109 20,116" fill="none" stroke="' + foil + '" stroke-width="1.05"/>' +
      '<path d="M15,66 C23,65 27,73 22,84 C19,91 24,98 27,94" fill="none" stroke="' + hi + '" stroke-width="0.8"/>' +
      '<path d="M13,34 C18,30 21,22 17,16 C14,21 14,27 13,34 Z" fill="' + foil + '" opacity="0.85"/>' +
      '<circle cx="19" cy="18" r="1.9" fill="' + foil + '"/>' +
      '<circle cx="20" cy="116" r="1.3" fill="' + hi + '"/>' +
      diamond(14, 53, 2.0, foil) +
      '</g>' +
      // Side wings alongside Mandorla (cx=190, cy=199, rx=82 -> oval starts at x=108)
      '<g id="' + flId + '">' +
      '<path d="M24,199 L90,199" stroke="' + soft + '" stroke-width="0.65" stroke-dasharray="2 3"/>' +
      '<path d="M27,199 C35,183 47,171 63,174 C56,182 55,191 65,194 C51,197 43,199 27,199 Z" fill="none" stroke="' + foil + '" stroke-width="1.0"/>' +
      '<path d="M27,199 C35,215 47,227 63,224 C56,216 55,207 65,204 C51,201 43,199 27,199 Z" fill="none" stroke="' + foil + '" stroke-width="1.0"/>' +
      '<path d="M35,199 C44,164 65,138 88,128" fill="none" stroke="' + soft + '" stroke-width="0.72"/>' +
      '<path d="M35,199 C44,234 65,260 88,270" fill="none" stroke="' + soft + '" stroke-width="0.72"/>' +
      '<circle cx="39" cy="199" r="3.2" fill="none" stroke="' + foil + '" stroke-width="0.95"/>' +
      '<circle cx="39" cy="199" r="1.2" fill="' + foil + '"/>' +
      diamond(72, 199, 2.3, foil) +
      '</g>';

    var out = sharedDefs(id, isInner, defs);

    // 1. Pressed guilloche pattern strictly in outer margin band
    out += '<rect x="8" y="8" width="364" height="594" rx="15" fill="url(#' + patId + ')" mask="url(#' + maskId + ')" opacity="0.86"/>';

    // 2. 4-tier nested Theory11 border stack (top strictly y=8..15, bottom strictly y=593..602 -> zero button overlap!)
    out += '<rect x="8" y="8" width="364" height="594" rx="15" fill="none" stroke="' + foil + '" stroke-width="1.45"/>';
    out += '<rect x="11.5" y="11.5" width="357" height="587" rx="12.5" fill="none" stroke="' + soft + '" stroke-width="0.75"/>';
    out += '<rect x="15" y="15" width="350" height="580" rx="10" fill="none" stroke="' + foil + '" stroke-width="1.1" stroke-dasharray="1.3 4.2" stroke-linecap="round"/>';
    // Vertical inner side hairlines only (not crossing top bar or bottom nav!)
    out += '<line x1="23" y1="120" x2="23" y2="490" stroke="' + soft + '" stroke-width="0.7"/>';
    out += '<line x1="357" y1="120" x2="357" y2="490" stroke="' + soft + '" stroke-width="0.7"/>';
    // Subtle inner top & bottom horizontal rules safely above/below UI controls
    out += '<line x1="34" y1="591.5" x2="346" y2="591.5" stroke="' + soft + '" stroke-width="0.7"/>';

    out += mirror4Use(cId);
    out += mirrorLRUse(flId);

    // 3. Top Numeral Cartouche (strictly y in [54, 75], clear center x in [132, 248])
    out +=
      '<g>' +
      '<path d="M104,65 C115,56 128,55 138,58 C154,54 174,54 190,54 C206,54 226,54 242,58 C252,55 265,56 276,65 C265,74 252,75 242,72 C226,76 206,76 190,76 C174,76 154,76 138,72 C128,75 115,74 104,65 Z" fill="none" stroke="' + foil + '" stroke-width="1.05"/>' +
      '<path d="M88,65 L106,65 M274,65 L292,65" stroke="' + foil + '" stroke-width="0.85"/>' +
      diamond(85, 65, 2.0, foil) +
      diamond(295, 65, 2.0, foil) +
      '</g>';

    // 4. Mandorla Baroque Bezel + Sunburst (cx=190, cy=199, rx=82, ry=99 -> outermost ring/ticks strictly y in [85, 313])
    out += radialTicks(190, 199, 86, 103, 36, 0, 5.5, soft, 0.72, 0.76);
    out += radialTicks(190, 199, 86, 103, 12, 0, 10.5, foil, 1.05, 0.90);
    out += '<ellipse cx="190" cy="199" rx="85" ry="102" fill="none" stroke="' + foil + '" stroke-width="1.4"/>';
    out += '<ellipse cx="190" cy="199" rx="90" ry="107" fill="none" stroke="' + hi + '" stroke-width="0.85" stroke-dasharray="1.4 4.8" stroke-linecap="round"/>';
    out += '<ellipse cx="190" cy="199" rx="93.5" ry="110.5" fill="none" stroke="' + soft + '" stroke-width="0.55"/>';
    // North & South petite clasps (staying strictly inside y in [84, 314])
    out += diamond(190, 86, 2.3, foil);
    out += '<path d="M174,308 Q190,316 206,308" fill="none" stroke="' + foil + '" stroke-width="1.05"/>';
    out += diamond(190, 312, 2.2, foil);

    // 5. Divider rule cleanly between body (y<=538) and bottom nav (y>=554)
    if (isInner) {
      out += '<path d="M132,543 L178,543 L190,539 L202,543 L248,543 M178,543 L190,547 L202,543" fill="none" stroke="' + foil + '" stroke-width="0.85" opacity="0.85"/>';
    } else {
      out += '<path d="M132,543 L184,543 M196,543 L248,543" stroke="' + soft + '" stroke-width="0.75"/>';
      out += diamond(190, 543, 2.1, foil);
    }

    return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out + '</svg>';
  }

  /* =========================================================================
   * C2: Stockholm17 Gothic Art Nouveau Cold Foil
   * ========================================================================= */
  function buildC2Frame(id, isInner) {
    var foil = 'url(#' + id + '-foil)';
    var soft = 'url(#' + id + '-foil-soft)';
    var hi = 'url(#' + id + '-foil-hi)';
    var cId = id + '-c2-corner';
    var wId = id + '-c2-wing';

    var defs =
      '<g id="' + cId + '">' +
      // Confined to x in [8, 27], top/bottom y strictly outside 18..52 and 548..588
      '<path d="M8,52 L8,20 L20,8 L44,8" fill="none" stroke="' + foil + '" stroke-width="1.45"/>' +
      '<path d="M12.5,58 L12.5,22 L22,12.5 L40,12.5" fill="none" stroke="' + soft + '" stroke-width="0.75"/>' +
      '<path d="M14,68 C22,74 25,94 17,114 C13,124 20,138 25,129 C27,125 23,120 20,124" fill="none" stroke="' + foil + '" stroke-width="1.1" stroke-linecap="round"/>' +
      '<path d="M18,54 L27,54 L20,70 Z" fill="none" stroke="' + hi + '" stroke-width="0.8"/>' +
      '<circle cx="17" cy="17" r="2.0" fill="none" stroke="' + foil + '" stroke-width="0.95"/>' +
      '<circle cx="17" cy="17" r="0.75" fill="' + foil + '"/>' +
      '</g>' +
      '<g id="' + wId + '">' +
      '<line x1="24" y1="98" x2="102" y2="199" stroke="' + soft + '" stroke-width="0.55" stroke-dasharray="1.8 3.2"/>' +
      '<line x1="24" y1="300" x2="102" y2="199" stroke="' + soft + '" stroke-width="0.55" stroke-dasharray="1.8 3.2"/>' +
      '<path d="M35,124 C56,130 74,147 80,168 C65,161 52,167 45,182 C40,167 35,147 35,124 Z" fill="none" stroke="' + foil + '" stroke-width="0.95"/>' +
      '<path d="M35,274 C56,268 74,251 80,230 C65,237 52,231 45,216 C40,231 35,251 35,274 Z" fill="none" stroke="' + soft + '" stroke-width="0.88"/>' +
      '<path d="M60,192 A8,8 0 1,0 60,206 A5.8,5.8 0 1,1 60,192 Z" fill="' + foil + '" opacity="0.86"/>' +
      '<path d="M39,199 L44,197 L46,192 L48,197 L53,199 L48,201 L46,206 L44,201 Z" fill="' + hi + '"/>' +
      '<circle cx="76" cy="199" r="2.8" fill="none" stroke="' + foil + '" stroke-width="0.82"/>' +
      '</g>';

    var out = sharedDefs(id, isInner, defs);

    // 1. Chamfered Gothic outer frame & twin fluted colonnettes strictly in x=13..23 / 357..367
    out += '<polygon points="20,8 360,8 372,20 372,590 360,602 20,602 8,590 8,20" fill="none" stroke="' + foil + '" stroke-width="1.35"/>';
    out += '<line x1="28" y1="13" x2="352" y2="13" stroke="' + soft + '" stroke-width="0.65"/>';
    out += '<line x1="28" y1="595" x2="352" y2="595" stroke="' + soft + '" stroke-width="0.65"/>';
    out += '<rect x="18" y="60" width="4.5" height="476" rx="2.2" fill="none" stroke="' + soft + '" stroke-width="0.68"/>';
    out += '<rect x="357.5" y="60" width="4.5" height="476" rx="2.2" fill="none" stroke="' + soft + '" stroke-width="0.68"/>';
    out += '<line x1="13" y1="60" x2="13" y2="548" stroke="' + foil + '" stroke-width="0.85"/>';
    out += '<line x1="367" y1="60" x2="367" y2="548" stroke="' + foil + '" stroke-width="0.85"/>';
    out += mirror4Use(cId);
    out += mirrorLRUse(wId);

    // 2. Numeral Diamond Clasp (strictly y in [54, 76], interior flat clearance x in [136, 244])
    out +=
      '<g>' +
      '<path d="M104,65 L128,65 M252,65 L276,65" stroke="' + foil + '" stroke-width="0.85"/>' +
      '<polygon points="130,65 144,54.5 236,54.5 250,65 236,75.5 144,75.5" fill="none" stroke="' + foil + '" stroke-width="1.05"/>' +
      '<circle cx="130" cy="65" r="1.5" fill="' + foil + '"/>' +
      '<circle cx="250" cy="65" r="1.5" fill="' + foil + '"/>' +
      '</g>';

    // 3. Gothic Triple-Cusped Lancet Arch strictly within y in [84, 314] (cx=190, cy=199, rx=82, ry=99)
    out += '<ellipse cx="190" cy="199" rx="85.5" ry="102.5" fill="none" stroke="' + foil + '" stroke-width="1.3"/>';
    out += '<ellipse cx="190" cy="199" rx="92" ry="109" fill="none" stroke="' + soft + '" stroke-width="0.72" stroke-dasharray="4 3"/>';
    // Pointed gothic arch peak at y=85 (9px clear below y=76 cartouche!)
    out += '<path d="M98,214 C96,144 127,99 190,85 C253,99 284,144 282,214" fill="none" stroke="' + foil + '" stroke-width="1.25"/>';
    out += '<path d="M103,206 C105,146 133,105 190,91 C247,105 275,146 277,206" fill="none" stroke="' + hi + '" stroke-width="0.72"/>';
    out += '<path d="M127,123 Q144,129 154,107 M253,123 Q236,129 226,107" fill="none" stroke="' + foil + '" stroke-width="0.88"/>';
    out += diamond(190, 86, 3.4, 'none', foil, 1.05);
    out += diamond(190, 86, 1.3, foil);
    // Keymaster tail strictly ending at y=314 (8px clear above body top=322)
    out += '<path d="M174,304 Q190,313 206,304 M190,303 L190,314 M186,311 L194,311" fill="none" stroke="' + foil + '" stroke-width="1.05" stroke-linecap="round"/>';

    // 4. Divider at y=543
    if (isInner) {
      out += '<path d="M124,543 L178,543 L190,538 L202,543 L256,543" fill="none" stroke="' + foil + '" stroke-width="0.9"/>';
      out += '<circle cx="190" cy="543" r="1.8" fill="' + foil + '"/>';
    } else {
      out += '<path d="M132,543 L184,543 M196,543 L248,543" stroke="' + soft + '" stroke-width="0.78"/>';
      out += diamond(190, 543, 2.1, foil);
    }

    return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out + '</svg>';
  }

  /* =========================================================================
   * C3: Diablo Tarot × Stockholm17 Dual-Realm Collector Evolution
   * ========================================================================= */
  function buildC3Frame(id, isInner) {
    var foil = 'url(#' + id + '-foil)';
    var soft = 'url(#' + id + '-foil-soft)';
    var hi = 'url(#' + id + '-foil-hi)';

    if (!isInner) {
      var cId = id + '-c3s-corner';
      var wId = id + '-c3s-wing';
      var defsS =
        '<g id="' + cId + '">' +
        '<path d="M8,50 L8,14 L14,8 L44,8" fill="none" stroke="' + foil + '" stroke-width="2.0"/>' +
        '<path d="M13,64 L13,17 L17,13 L38,13" fill="none" stroke="' + foil + '" stroke-width="0.9"/>' +
        '<path d="M13,64 L24,72 L17,88 L26,100 L15,116" fill="none" stroke="' + foil + '" stroke-width="1.2" stroke-linejoin="miter"/>' +
        '<path d="M11,25 L24,11 L20,21 L11,25 Z" fill="' + foil + '" opacity="0.9"/>' +
        '<path d="M15,56 L27,53 L20,64 Z" fill="' + hi + '" opacity="0.85"/>' +
        diamond(13.5, 13.5, 2.4, foil) +
        '</g>' +
        '<g id="' + wId + '">' +
        '<path d="M23,199 L88,199" stroke="' + foil + '" stroke-width="1.1"/>' +
        '<path d="M23,199 L39,193 L35,199 L39,205 Z" fill="' + foil + '"/>' +
        '<path d="M46,151 C65,165 75,180 75,199 C75,218 65,233 46,247 C59,229 63,214 63,199 C63,184 59,169 46,151 Z" fill="none" stroke="' + foil + '" stroke-width="1.1"/>' +
        '<path d="M35,167 L85,185 M35,231 L85,213" stroke="' + soft + '" stroke-width="0.68"/>' +
        '<path d="M27,139 L32,150 L27,161" fill="none" stroke="' + hi + '" stroke-width="0.85"/>' +
        '<path d="M27,259 L32,248 L27,237" fill="none" stroke="' + hi + '" stroke-width="0.85"/>' +
        diamond(53, 199, 2.9, foil) +
        '</g>';

      var outS = sharedDefs(id, false, defsS);
      outS += '<polygon points="14,8 366,8 372,14 372,596 366,602 14,602 8,596 8,14" fill="none" stroke="' + foil + '" stroke-width="1.55"/>';
      outS += '<rect x="14" y="14.5" width="352" height="580" rx="3" fill="none" stroke="' + soft + '" stroke-width="0.7" stroke-dasharray="1.5 4.4"/>';
      outS += '<line x1="20" y1="60" x2="20" y2="546" stroke="' + foil + '" stroke-width="0.85"/>';
      outS += '<line x1="360" y1="60" x2="360" y2="546" stroke="' + foil + '" stroke-width="0.85"/>';
      outS += mirror4Use(cId);
      outS += mirrorLRUse(wId);

      // Reliquary Numeral Crest strictly y in [55, 75]
      outS +=
        '<g>' +
        '<path d="M108,65 L140,65 L150,55 L230,55 L240,65 L272,65" fill="none" stroke="' + foil + '" stroke-width="1.15"/>' +
        '<path d="M140,65 L150,75 L230,75 L240,65" fill="none" stroke="' + hi + '" stroke-width="0.9"/>' +
        '<polygon points="108,65 115,61 119,65 115,69" fill="' + foil + '"/>' +
        '<polygon points="272,65 265,61 261,65 265,69" fill="' + foil + '"/>' +
        '</g>';

      // 8-Point Sanctuary Rose Window strictly y in [85, 313]
      outS += radialTicks(190, 199, 86, 103, 24, 0, 5.5, soft, 0.72, 0.84);
      outS += radialTicks(190, 199, 86, 103, 8, -1, 11.5, foil, 1.25, 0.94);
      outS += '<ellipse cx="190" cy="199" rx="85.5" ry="102.5" fill="none" stroke="' + foil + '" stroke-width="1.45"/>';
      outS += '<ellipse cx="190" cy="199" rx="92" ry="109" fill="none" stroke="' + foil + '" stroke-width="0.85"/>';
      outS +=
        '<polygon points="190,85 186,95 194,95" fill="' + foil + '"/>' +
        '<polygon points="190,313 186,303 194,303" fill="' + foil + '"/>' +
        '<polygon points="94,199 104,195 104,203" fill="' + foil + '"/>' +
        '<polygon points="286,199 276,195 276,203" fill="' + foil + '"/>';

      outS += '<path d="M124,543 L182,543 L190,538 L198,543 L256,543" fill="none" stroke="' + foil + '" stroke-width="1"/>';
      outS += diamond(190, 543, 2.4, foil);

      return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + outS + '</svg>';
    }

    // === C3 INNER: Han-Tang / Song Bronzeware Key-Fret & 28-Mansion Armillary ===
    var cIdIn = id + '-c3i-corner';
    var wIdIn = id + '-c3i-wing';
    var defsI =
      '<g id="' + cIdIn + '">' +
      '<path d="M8,46 L8,8 L46,8" fill="none" stroke="' + foil + '" stroke-width="2.0"/>' +
      '<path d="M13,56 L13,13 L40,13" fill="none" stroke="' + foil + '" stroke-width="0.95"/>' +
      '<path d="M13,60 L26,60 L26,75 L18,75 L18,68 L22,68" fill="none" stroke="' + foil + '" stroke-width="1.2"/>' +
      '<path d="M13,83 L26,83 L26,98 L18,98 L18,91 L22,91" fill="none" stroke="' + hi + '" stroke-width="1.05"/>' +
      '<path d="M13,105 L24,105 L24,113" fill="none" stroke="' + soft + '" stroke-width="0.9"/>' +
      '<rect x="12" y="12" width="5" height="5" fill="' + foil + '"/>' +
      '</g>' +
      '<g id="' + wIdIn + '">' +
      '<line x1="23" y1="199" x2="88" y2="199" stroke="' + foil + '" stroke-width="1.15"/>' +
      '<line x1="27" y1="194" x2="53" y2="194" stroke="' + soft + '" stroke-width="0.72"/>' +
      '<line x1="27" y1="204" x2="53" y2="204" stroke="' + soft + '" stroke-width="0.72"/>' +
      '<path d="M56,178 C43,178 41,189 51,194 C39,199 39,199 51,204 C41,209 43,220 56,220" fill="none" stroke="' + foil + '" stroke-width="1.1"/>' +
      '<circle cx="70" cy="199" r="3.2" fill="none" stroke="' + foil + '" stroke-width="1.05"/>' +
      '<circle cx="70" cy="199" r="1.1" fill="' + hi + '"/>' +
      '<circle cx="33" cy="199" r="1.8" fill="' + foil + '"/>' +
      '</g>';

    var outI = sharedDefs(id, true, defsI);
    outI += '<rect x="8" y="8" width="364" height="594" rx="4" fill="none" stroke="' + foil + '" stroke-width="1.7"/>';
    outI += '<rect x="13" y="14" width="354" height="580" rx="2" fill="none" stroke="' + soft + '" stroke-width="0.85"/>';
    outI += '<line x1="20" y1="120" x2="20" y2="534" stroke="' + foil + '" stroke-width="0.8"/>';
    outI += '<line x1="360" y1="120" x2="360" y2="534" stroke="' + foil + '" stroke-width="0.8"/>';
    outI += mirror4Use(cIdIn);
    outI += mirrorLRUse(wIdIn);

    // Song Fishtail Cartouche strictly y in [55, 75]
    outI +=
      '<g>' +
      '<path d="M114,65 L142,65 M238,65 L266,65" stroke="' + foil + '" stroke-width="1"/>' +
      '<path d="M142,55 L238,55 L232,65 L238,75 L142,75 L148,65 Z" fill="none" stroke="' + foil + '" stroke-width="1.15"/>' +
      '<rect x="153" y="58" width="74" height="14" fill="none" stroke="' + soft + '" stroke-width="0.65"/>' +
      '</g>';

    // 28-Mansion Armillary Scale Ring strictly y in [84, 314]
    outI += radialTicks(190, 199, 86, 103, 28, 0.5, 6, foil, 0.85, 0.88);
    outI += radialTicks(190, 199, 86, 103, 8, 0.5, 11, hi, 1.25, 0.95);
    outI += '<ellipse cx="190" cy="199" rx="85.5" ry="102.5" fill="none" stroke="' + foil + '" stroke-width="1.5"/>';
    outI += '<ellipse cx="190" cy="199" rx="94.5" ry="111.5" fill="none" stroke="' + soft + '" stroke-width="0.9"/>';
    outI += '<circle cx="190" cy="87" r="3.6" fill="none" stroke="' + foil + '" stroke-width="1.1"/>';
    outI += '<circle cx="190" cy="87" r="1.2" fill="' + hi + '"/>';
    outI += '<circle cx="190" cy="311" r="3.6" fill="none" stroke="' + foil + '" stroke-width="1.1"/>';
    outI += '<circle cx="190" cy="311" r="1.2" fill="' + hi + '"/>';

    outI += '<path d="M124,543 L176,543 L184,539 L190,543 L196,539 L204,543 L256,543" fill="none" stroke="' + foil + '" stroke-width="0.95"/>';

    return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + outI + '</svg>';
  }

  /* =========================================================================
   * Collector Card Backs (Two-Way 180-Degree Rotational Playing Card Symmetry)
   * ========================================================================= */
  function buildBack(scheme, id) {
    var foil = 'url(#' + id + '-foil)';
    var soft = 'url(#' + id + '-foil-soft)';
    var hi = 'url(#' + id + '-foil-hi)';

    if (scheme === 'c1') {
      var c1Pat = id + '-b1-pat';
      var c1C = id + '-b1-c';
      var c1M = id + '-b1-m';
      var defs1 =
        '<pattern id="' + c1Pat + '" width="14" height="14" patternUnits="userSpaceOnUse">' +
        '<path d="M0,7 L7,0 L14,7 L7,14 Z" fill="none" stroke="' + soft + '" stroke-width="0.6"/>' +
        '<circle cx="7" cy="7" r="1.1" fill="' + foil + '" opacity="0.55"/>' +
        '</pattern>' +
        '<g id="' + c1C + '">' +
        '<path d="M18,76 L18,22 Q18,18 22,18 L76,18" fill="none" stroke="' + foil + '" stroke-width="1.6"/>' +
        '<path d="M24,96 C24,42 36,24 96,24" fill="none" stroke="' + foil + '" stroke-width="1.15"/>' +
        '<path d="M32,82 C44,72 52,58 46,44 C56,50 68,44 78,32" fill="none" stroke="' + hi + '" stroke-width="1.1"/>' +
        '<circle cx="38" cy="38" r="7" fill="none" stroke="' + foil + '" stroke-width="1.1"/>' +
        '<circle cx="38" cy="38" r="2.5" fill="' + foil + '"/>' +
        '</g>' +
        '<g id="' + c1M + '">' +
        '<path d="M132,146 C150,118 172,102 190,82 C208,102 230,118 248,146 C228,136 208,138 190,152 C172,138 152,136 132,146 Z" fill="none" stroke="' + foil + '" stroke-width="1.35"/>' +
        '<ellipse cx="190" cy="126" rx="22" ry="14" fill="none" stroke="' + hi + '" stroke-width="1"/>' +
        '<circle cx="190" cy="126" r="5" fill="' + foil + '"/>' +
        '</g>';
      var out1 = sharedDefs(id, true, defs1);
      out1 += '<rect x="14" y="14" width="352" height="582" rx="14" fill="url(#' + c1Pat + ')" opacity="0.65"/>';
      out1 += '<rect x="14" y="14" width="352" height="582" rx="14" fill="none" stroke="' + foil + '" stroke-width="1.8"/>';
      out1 += '<rect x="22" y="22" width="336" height="566" rx="10" fill="none" stroke="' + soft + '" stroke-width="1"/>';
      out1 += '<rect x="30" y="30" width="320" height="550" rx="8" fill="none" stroke="' + foil + '" stroke-width="1.2" stroke-dasharray="1.5 4.5" stroke-linecap="round"/>';
      out1 += mirror4Use(c1C);
      out1 += rotate180Use(c1M);
      out1 += '<g>';
      out1 += radialTicks(190, 305, 62, 62, 32, 0, 14, foil, 1.0, 0.9);
      out1 += radialTicks(190, 305, 36, 36, 16, 0, 18, hi, 0.9, 0.85);
      out1 += '<circle cx="190" cy="305" r="76" fill="none" stroke="' + foil + '" stroke-width="1.6"/>';
      out1 += '<circle cx="190" cy="305" r="62" fill="none" stroke="' + soft + '" stroke-width="1"/>';
      out1 += '<circle cx="190" cy="305" r="36" fill="none" stroke="' + foil + '" stroke-width="1.3"/>';
      out1 += diamond(190, 305, 20, 'none', hi, 1.3);
      out1 += '<circle cx="190" cy="305" r="6" fill="' + foil + '"/>';
      out1 += '<path d="M90,305 C115,250 140,210 190,192 C240,210 265,250 290,305 C265,360 240,400 190,418 C140,400 115,360 90,305 Z" fill="none" stroke="' + foil + '" stroke-width="1.2"/>';
      out1 += '</g>';
      return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out1 + '</svg>';
    }

    if (scheme === 'c2') {
      var c2C = id + '-b2-c';
      var c2K = id + '-b2-k';
      var defs2 =
        '<g id="' + c2C + '">' +
        '<path d="M18,92 L18,28 L28,18 L92,18" fill="none" stroke="' + foil + '" stroke-width="1.5"/>' +
        '<path d="M26,118 C42,88 60,56 108,34" fill="none" stroke="' + hi + '" stroke-width="1"/>' +
        '<circle cx="44" cy="44" r="14" fill="none" stroke="' + soft + '" stroke-width="0.85"/>' +
        '<path d="M44,32 L46,42 L56,44 L46,46 L44,56 L42,46 L32,44 L42,42 Z" fill="' + foil + '"/>' +
        '</g>' +
        '<g id="' + c2K + '">' +
        '<path d="M190,92 L190,225" stroke="' + foil + '" stroke-width="1.8"/>' +
        '<circle cx="190" cy="112" r="20" fill="none" stroke="' + foil + '" stroke-width="1.4"/>' +
        '<circle cx="190" cy="112" r="11" fill="none" stroke="' + hi + '" stroke-width="1"/>' +
        '<path d="M190,146 L206,146 L206,154 L196,154 M190,162 L202,162" fill="none" stroke="' + foil + '" stroke-width="1.4"/>' +
        '<path d="M150,180 C150,152 175,134 190,118 C205,134 230,152 230,180 C212,174 202,178 190,192 C178,178 168,174 150,180 Z" fill="none" stroke="' + soft + '" stroke-width="1.05"/>' +
        '</g>';
      var out2 = sharedDefs(id, true, defs2);
      out2 += '<polygon points="28,12 352,12 368,28 368,582 352,598 28,598 12,582 12,28" fill="none" stroke="' + foil + '" stroke-width="1.6"/>';
      out2 += '<rect x="24" y="24" width="332" height="562" rx="8" fill="none" stroke="' + soft + '" stroke-width="0.9"/>';
      out2 += '<polygon points="190,34 342,305 190,576 38,305" fill="none" stroke="' + soft + '" stroke-width="0.85"/>';
      out2 += '<circle cx="190" cy="240" r="96" fill="none" stroke="' + soft + '" stroke-width="0.75" stroke-dasharray="3 4"/>';
      out2 += '<circle cx="190" cy="370" r="96" fill="none" stroke="' + soft + '" stroke-width="0.75" stroke-dasharray="3 4"/>';
      out2 += mirror4Use(c2C);
      out2 += rotate180Use(c2K);
      out2 += '<circle cx="190" cy="305" r="54" fill="none" stroke="' + foil + '" stroke-width="1.7"/>';
      out2 += '<circle cx="190" cy="305" r="42" fill="none" stroke="' + hi + '" stroke-width="0.9" stroke-dasharray="2 3"/>';
      out2 += radialTicks(190, 305, 42, 42, 12, 0, 12, foil, 1.1, 0.9);
      out2 += '<polygon points="190,263 226,305 190,347 154,305" fill="none" stroke="' + foil + '" stroke-width="1.3"/>';
      out2 += '<circle cx="190" cy="305" r="8" fill="none" stroke="' + hi + '" stroke-width="1.4"/>';
      out2 += '<circle cx="190" cy="305" r="3" fill="' + foil + '"/>';
      return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out2 + '</svg>';
    }

    var c3C = id + '-b3-c';
    var c3R = id + '-b3-r';
    var c3Pat = id + '-b3-pat';
    var defs3 =
      '<pattern id="' + c3Pat + '" width="18" height="18" patternUnits="userSpaceOnUse">' +
      '<path d="M0,9 L9,0 L18,9 L9,18 Z" fill="none" stroke="' + soft + '" stroke-width="0.45" opacity="0.35"/>' +
      '<circle cx="9" cy="9" r="0.8" fill="' + soft + '" opacity="0.45"/>' +
      '</pattern>' +
      '<g id="' + c3C + '">' +
      '<path d="M12,86 L12,18 L18,12 L86,12" fill="none" stroke="' + foil + '" stroke-width="2"/>' +
      '<path d="M22,74 L22,22 L74,22" fill="none" stroke="' + hi + '" stroke-width="1.1"/>' +
      '<path d="M22,42 L44,42 L44,22" fill="none" stroke="' + foil + '" stroke-width="1.2"/>' +
      '<path d="M22,56 L56,22" stroke="' + soft + '" stroke-width="1"/>' +
      '<path d="M26,96 L38,96 L38,112 L28,112 L28,104" fill="none" stroke="' + soft + '" stroke-width="0.95"/>' +
      '<polygon points="34,34 44,28 38,38 28,44" fill="' + foil + '"/>' +
      '</g>' +
      '<g id="' + c3R + '">' +
      '<path d="M108,154 L190,68 L272,154 L232,154 L190,110 L148,154 Z" fill="none" stroke="' + foil + '" stroke-width="1.45"/>' +
      '<path d="M132,148 C154,126 172,116 190,116 C208,116 226,126 248,148" fill="none" stroke="' + soft + '" stroke-width="0.9"/>' +
      '<circle cx="190" cy="146" r="24" fill="none" stroke="' + hi + '" stroke-width="1.1"/>' +
      '<polygon points="190,124 196,140 212,146 196,152 190,168 184,152 168,146 184,140" fill="none" stroke="' + foil + '" stroke-width="1"/>' +
      '</g>';
    var out3 = sharedDefs(id, true, defs3);
    out3 += '<rect x="18" y="18" width="344" height="574" rx="4" fill="url(#' + c3Pat + ')" opacity="0.55"/>';
    out3 += '<polygon points="20,10 360,10 370,20 370,590 360,600 20,600 10,590 10,20" fill="none" stroke="' + foil + '" stroke-width="1.9"/>';
    out3 += '<rect x="20" y="20" width="340" height="570" rx="4" fill="none" stroke="' + soft + '" stroke-width="1" stroke-dasharray="1.8 4"/>';
    out3 += '<line x1="28" y1="126" x2="28" y2="484" stroke="' + soft + '" stroke-width="0.85"/>';
    out3 += '<line x1="352" y1="126" x2="352" y2="484" stroke="' + soft + '" stroke-width="0.85"/>';
    out3 += mirror4Use(c3C);
    out3 += rotate180Use(c3R);
    out3 += radialTicks(190, 305, 72, 72, 28, 0, 12, soft, 0.9, 0.85);
    out3 += radialTicks(190, 305, 72, 72, 8, -10, 24, foil, 1.5, 0.95);
    out3 += '<circle cx="190" cy="305" r="88" fill="none" stroke="' + foil + '" stroke-width="1.8"/>';
    out3 += '<circle cx="190" cy="305" r="72" fill="none" stroke="' + hi + '" stroke-width="1.1"/>';
    out3 += '<circle cx="190" cy="305" r="46" fill="none" stroke="' + foil + '" stroke-width="1.2"/>';
    out3 += '<polygon points="190,224 214,281 271,305 214,329 190,386 166,329 109,305 166,281" fill="none" stroke="' + hi + '" stroke-width="1.25"/>';
    out3 += '<circle cx="190" cy="305" r="14" fill="none" stroke="' + foil + '" stroke-width="1.4"/>';
    out3 += '<circle cx="190" cy="305" r="5" fill="' + foil + '"/>';
    return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out3 + '</svg>';
  }

  /* =========================================================================
   * Twin Folio Outer Filigree Border (Exact C1/C2/C3 Perimeter + Corners,
   * Zero Center Mandorla — keeps dense reading/charts 100% unobstructed!)
   * ========================================================================= */
  function renderFolioBorderSvg(scheme, realm, uid) {
    var key = String(scheme || 'c1').toLowerCase();
    var isInner = realm === 'inner';
    var id = safeUid(uid || ('snc-folio-' + key + '-' + (isInner ? 'in' : 'sf')));
    var foil = 'url(#' + id + '-foil)';
    var soft = 'url(#' + id + '-foil-soft)';
    var hi = 'url(#' + id + '-foil-hi)';

    if (key === 'c2') {
      var c2Id = id + '-fc2-c';
      var defs2 =
        '<g id="' + c2Id + '">' +
        '<path d="M8,52 L8,20 L20,8 L44,8" fill="none" stroke="' + foil + '" stroke-width="1.45"/>' +
        '<path d="M12.5,58 L12.5,22 L22,12.5 L40,12.5" fill="none" stroke="' + soft + '" stroke-width="0.75"/>' +
        '<path d="M14,68 C20,76 21,94 15,112" fill="none" stroke="' + foil + '" stroke-width="1.0" stroke-linecap="round"/>' +
        '<circle cx="17" cy="17" r="2.0" fill="none" stroke="' + foil + '" stroke-width="0.95"/>' +
        '<circle cx="17" cy="17" r="0.75" fill="' + foil + '"/>' +
        '</g>';
      var o2 = sharedDefs(id, isInner, defs2);
      o2 += '<polygon points="20,8 360,8 372,20 372,590 360,602 20,602 8,590 8,20" fill="none" stroke="' + foil + '" stroke-width="1.35"/>';
      o2 += '<line x1="28" y1="13" x2="352" y2="13" stroke="' + soft + '" stroke-width="0.65"/>';
      o2 += '<line x1="28" y1="595" x2="352" y2="595" stroke="' + soft + '" stroke-width="0.65"/>';
      o2 += '<line x1="13" y1="60" x2="13" y2="548" stroke="' + foil + '" stroke-width="0.85"/>';
      o2 += '<line x1="367" y1="60" x2="367" y2="548" stroke="' + foil + '" stroke-width="0.85"/>';
      o2 += '<rect x="17" y="122" width="3.5" height="366" rx="1.7" fill="none" stroke="' + soft + '" stroke-width="0.62"/>';
      o2 += '<rect x="359.5" y="122" width="3.5" height="366" rx="1.7" fill="none" stroke="' + soft + '" stroke-width="0.62"/>';
      o2 += mirror4Use(c2Id);
      o2 += diamond(190, 10.5, 2.2, foil);
      o2 += diamond(190, 599.5, 2.2, foil);
      return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + o2 + '</svg>';
    }

    if (key === 'c3') {
      if (!isInner) {
        var c3sId = id + '-fc3s-c';
        var defs3s =
          '<g id="' + c3sId + '">' +
          '<path d="M8,50 L8,14 L14,8 L44,8" fill="none" stroke="' + foil + '" stroke-width="1.9"/>' +
          '<path d="M13,60 L13,17 L17,13 L38,13" fill="none" stroke="' + foil + '" stroke-width="0.88"/>' +
          '<path d="M13,64 L21,72 L15,86 L22,98 L14,112" fill="none" stroke="' + foil + '" stroke-width="1.1" stroke-linejoin="miter"/>' +
          '<path d="M11,24 L23,11 L19,20 L11,24 Z" fill="' + foil + '" opacity="0.88"/>' +
          diamond(13.5, 13.5, 2.2, foil) +
          '</g>';
        var o3s = sharedDefs(id, false, defs3s);
        o3s += '<polygon points="14,8 366,8 372,14 372,596 366,602 14,602 8,596 8,14" fill="none" stroke="' + foil + '" stroke-width="1.5"/>';
        o3s += '<rect x="14" y="14.5" width="352" height="580" rx="3" fill="none" stroke="' + soft + '" stroke-width="0.68" stroke-dasharray="1.5 4.4"/>';
        o3s += '<line x1="19" y1="118" x2="19" y2="492" stroke="' + foil + '" stroke-width="0.78"/>';
        o3s += '<line x1="361" y1="118" x2="361" y2="492" stroke="' + foil + '" stroke-width="0.78"/>';
        o3s += mirror4Use(c3sId);
        o3s += diamond(190, 11, 2.3, foil);
        o3s += diamond(190, 599, 2.3, foil);
        return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + o3s + '</svg>';
      }
      var c3iId = id + '-fc3i-c';
      var defs3i =
        '<g id="' + c3iId + '">' +
        '<path d="M8,46 L8,8 L46,8" fill="none" stroke="' + foil + '" stroke-width="1.9"/>' +
        '<path d="M13,56 L13,13 L40,13" fill="none" stroke="' + foil + '" stroke-width="0.9"/>' +
        '<path d="M13,60 L23,60 L23,73 L17,73 L17,67 L20,67" fill="none" stroke="' + foil + '" stroke-width="1.1"/>' +
        '<path d="M13,81 L23,81 L23,94 L17,94 L17,88 L20,88" fill="none" stroke="' + hi + '" stroke-width="0.98"/>' +
        '<rect x="12" y="12" width="4.5" height="4.5" fill="' + foil + '"/>' +
        '</g>';
      var o3i = sharedDefs(id, true, defs3i);
      o3i += '<rect x="8" y="8" width="364" height="594" rx="4" fill="none" stroke="' + foil + '" stroke-width="1.6"/>';
      o3i += '<rect x="13" y="14" width="354" height="580" rx="2" fill="none" stroke="' + soft + '" stroke-width="0.82"/>';
      o3i += '<line x1="19" y1="106" x2="19" y2="504" stroke="' + foil + '" stroke-width="0.75"/>';
      o3i += '<line x1="361" y1="106" x2="361" y2="504" stroke="' + foil + '" stroke-width="0.75"/>';
      o3i += mirror4Use(c3iId);
      o3i += '<path d="M174,11 L190,8 L206,11 M174,599 L190,602 L206,599" fill="none" stroke="' + foil + '" stroke-width="0.95"/>';
      return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + o3i + '</svg>';
    }

    // Default C1 Baroque Foil Perimeter
    var c1Pat = id + '-fc1-h';
    var c1Mask = id + '-fc1-m';
    var c1Id = id + '-fc1-c';
    var defs1 =
      '<pattern id="' + c1Pat + '" width="10" height="10" patternUnits="userSpaceOnUse">' +
      '<path d="M0,5 L5,0 L10,5 L5,10 Z" fill="none" stroke="' + soft + '" stroke-width="0.42" opacity="0.36"/>' +
      '<circle cx="5" cy="5" r="0.55" fill="' + foil + '" opacity="0.38"/>' +
      '</pattern>' +
      '<mask id="' + c1Mask + '">' +
      '<rect x="8" y="8" width="364" height="594" rx="15" fill="#fff"/>' +
      '<rect x="24" y="17" width="332" height="576" rx="10" fill="#000"/>' +
      '</mask>' +
      '<g id="' + c1Id + '">' +
      '<path d="M8,46 L8,18 Q8,8 18,8 L42,8" fill="none" stroke="' + foil + '" stroke-width="1.75"/>' +
      '<path d="M12,54 C12,26 14,14 34,12" fill="none" stroke="' + foil + '" stroke-width="0.82"/>' +
      '<path d="M12,62 C19,62 21,74 15,80 C11,84 11,92 17,96 C22,99 23,108 18,114" fill="none" stroke="' + foil + '" stroke-width="1.0"/>' +
      '<path d="M13,34 C18,30 21,22 17,16 C14,21 14,27 13,34 Z" fill="' + foil + '" opacity="0.85"/>' +
      '<circle cx="19" cy="18" r="1.8" fill="' + foil + '"/>' +
      diamond(14, 53, 1.9, foil) +
      '</g>';
    var o1 = sharedDefs(id, isInner, defs1);
    o1 += '<rect x="8" y="8" width="364" height="594" rx="15" fill="url(#' + c1Pat + ')" mask="url(#' + c1Mask + ')" opacity="0.82"/>';
    o1 += '<rect x="8" y="8" width="364" height="594" rx="15" fill="none" stroke="' + foil + '" stroke-width="1.4"/>';
    o1 += '<rect x="11.5" y="11.5" width="357" height="587" rx="12.5" fill="none" stroke="' + soft + '" stroke-width="0.72"/>';
    o1 += '<rect x="15" y="15" width="350" height="580" rx="10" fill="none" stroke="' + foil + '" stroke-width="1.05" stroke-dasharray="1.3 4.2" stroke-linecap="round"/>';
    o1 += '<line x1="21" y1="120" x2="21" y2="490" stroke="' + soft + '" stroke-width="0.65"/>';
    o1 += '<line x1="359" y1="120" x2="359" y2="490" stroke="' + soft + '" stroke-width="0.65"/>';
    o1 += mirror4Use(c1Id);
    o1 += diamond(190, 11.5, 2.0, foil);
    o1 += diamond(190, 598.5, 2.0, foil);
    return '<svg class="cdm-foil-svg" viewBox="0 0 380 610" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + o1 + '</svg>';
  }

  function renderFrameSvg(scheme, realm, uid) {
    var key = String(scheme || 'c1').toLowerCase();
    var isInner = realm === 'inner';
    var id = safeUid(uid || ('snc-' + key + '-' + (isInner ? 'in' : 'sf')));
    if (key === 'c2') return buildC2Frame(id, isInner);
    if (key === 'c3') return buildC3Frame(id, isInner);
    return buildC1Frame(id, isInner);
  }

  function renderBackSvg(scheme, uid) {
    var key = String(scheme || 'c1').toLowerCase();
    var id = safeUid(uid || ('snc-back-' + key));
    return buildBack(key, id);
  }

  function updateFoilAngle(svgEl, nx, ny) {
    if (!svgEl) return;
    var cx = 190;
    var cy = 305;
    var angle = Math.atan2(ny || 0, nx || 0) + Math.PI * 0.28;
    var span = 290;
    var dx = Math.cos(angle) * span;
    var dy = Math.sin(angle) * span;
    var grads = svgEl.querySelectorAll('linearGradient[id$="-foil"], linearGradient[id$="-foil-soft"], linearGradient[id$="-foil-hi"]');
    for (var i = 0; i < grads.length; i++) {
      var g = grads[i];
      var flip = g.id.slice(-8) === '-foil-hi' ? -1 : 1;
      g.setAttribute('x1', (cx - dx * flip).toFixed(1));
      g.setAttribute('y1', (cy - dy * flip).toFixed(1));
      g.setAttribute('x2', (cx + dx * flip).toFixed(1));
      g.setAttribute('y2', (cy + dy * flip).toFixed(1));
    }
  }

  global.SNC_CARD_FRAMES = {
    meta: META,
    renderFrameSvg: renderFrameSvg,
    renderFolioBorderSvg: renderFolioBorderSvg,
    renderBackSvg: renderBackSvg,
    updateFoilAngle: updateFoilAngle
  };
})(window);
