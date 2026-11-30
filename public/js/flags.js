/* Version 20: the countries' flags, drawn by the game (simple shapes, so they look the same on every device - flag
   emoji show as two letters on Windows - and stay clear when small). Flags.svg(country) -> an inline <svg> (3:2,
   viewBox 0 0 30 20), or '' for a country it doesn't know. */
(function () {
  'use strict';
  function star(cx, cy, r, n, k, rot) {
    n = n || 5; k = k || 0.4; rot = rot === undefined ? -Math.PI / 2 : rot;
    const p = [];
    for (let i = 0; i < n * 2; i++) {
      const a = rot + i * Math.PI / n, rr = i % 2 ? r * k : r;
      p.push((cx + Math.cos(a) * rr).toFixed(2) + ',' + (cy + Math.sin(a) * rr).toFixed(2));
    }
    return '<polygon points="' + p.join(' ') + '"/>';
  }
  const rect = (x, y, w, h, c) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>';
  const h3 = (a, b, c) => rect(0, 0, 30, 6.67, a) + rect(0, 6.67, 30, 6.67, b) + rect(0, 13.33, 30, 6.67, c);
  const v3 = (a, b, c) => rect(0, 0, 10, 20, a) + rect(10, 0, 10, 20, b) + rect(20, 0, 10, 20, c);
  // the Union Flag in a box w x h at x, y
  function union(x, y, w, h) {
    const sx = w / 60, sy = h / 30;
    const g = '<g transform="translate(' + x + ',' + y + ') scale(' + sx + ',' + sy + ')">';
    return g + '<rect width="60" height="30" fill="#012169"/>' +
      '<path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/>' +
      '<path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" stroke-width="2"/>' +
      '<path d="M30,0 V30 M0,15 H60" stroke="#fff" stroke-width="10"/>' +
      '<path d="M30,0 V30 M0,15 H60" stroke="#C8102E" stroke-width="6"/></g>';
  }
  function crescent(cx, cy, r, off, col, bg) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + col + '"/><circle cx="' + (cx + off) + '" cy="' + cy + '" r="' + (r * 0.82) + '" fill="' + bg + '"/>';
  }
  function stripes(n, a, b) { let s = ''; for (let i = 0; i < n; i++) s += rect(0, i * 20 / n, 30, 20 / n + 0.05, i % 2 ? b : a); return s; }
  function serrated(points, w, col) {
    // a white band at the hoist with a zigzag edge
    let d = 'M0,0 H' + w;
    const n = points, step = 20 / n;
    for (let i = 0; i < n; i++) d += ' L' + (w + 3) + ',' + (i * step + step / 2) + ' L' + w + ',' + ((i + 1) * step);
    return '<path d="' + d + ' H0 Z" fill="' + col + '"/>';
  }
  const D = {
    'Australia': () => rect(0, 0, 30, 20, '#012169') + union(0, 0, 15, 10) + '<g fill="#fff">' + star(7.5, 15, 2.6, 7, 0.45) + star(22.5, 16.5, 1.3, 7, 0.45) + star(19.5, 8.5, 1.2, 7, 0.45) + star(22.5, 4, 1.2, 7, 0.45) + star(25.5, 7.5, 1.2, 7, 0.45) + star(23.8, 10.5, 0.7, 5, 0.45) + '</g>',
    'China': () => rect(0, 0, 30, 20, '#EE1C25') + '<g fill="#FFFF00">' + star(5, 5, 3) + star(10, 2, 1, 5, 0.4, 0.3) + star(12, 4, 1, 5, 0.4, 0.1) + star(12, 7, 1, 5, 0.4, -0.2) + star(10, 9, 1, 5, 0.4, -0.4) + '</g>',
    'Japan': () => rect(0, 0, 30, 20, '#fff') + '<circle cx="15" cy="10" r="6" fill="#BC002D"/>',
    'Bahrain': () => rect(0, 0, 30, 20, '#CE1126') + serrated(5, 6, '#fff'),
    'Saudi Arabia': () => rect(0, 0, 30, 20, '#006C35') + '<g fill="none" stroke="#fff" stroke-linecap="round"><path d="M8,8.5 q2,-2 4,0 t4,0 t4,0 t3,0" stroke-width="1.3"/><path d="M8,14 H22" stroke-width="1.1"/><path d="M21,12.6 V15.4" stroke-width="1"/></g>',
    'United States': () => stripes(13, '#B22234', '#fff') + rect(0, 0, 12, 10.77, '#3C3B6E') + (function () { let s = '<g fill="#fff">'; for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) s += '<circle cx="' + (1.2 + c * 1.9 + (r % 2) * 0.95) + '" cy="' + (1.3 + r * 2.05) + '" r="0.45"/>'; return s + '</g>'; })(),
    'Canada': () => rect(0, 0, 30, 20, '#fff') + rect(0, 0, 7.5, 20, '#D52B1E') + rect(22.5, 0, 7.5, 20, '#D52B1E') + '<path fill="#D52B1E" d="M15,3.2 l1.1,2.2 1.2,-0.6 -0.5,3.2 1.9,-2 0.4,1 2,-0.4 -0.7,2.2 0.9,0.4 -3,2.5 0.3,1.1 -3.2,-0.4 0.1,3.2 h-1 l0.1,-3.2 -3.2,0.4 0.3,-1.1 -3,-2.5 0.9,-0.4 -0.7,-2.2 2,0.4 0.4,-1 1.9,2 -0.5,-3.2 1.2,0.6z"/>',
    'Monaco': () => rect(0, 0, 30, 10, '#CE1126') + rect(0, 10, 30, 10, '#fff'),
    'Spain': () => rect(0, 0, 30, 5, '#AA151B') + rect(0, 5, 30, 10, '#F1BF00') + rect(0, 15, 30, 5, '#AA151B') + '<g><rect x="7" y="7.2" width="3.4" height="5" rx="0.8" fill="#AA151B"/><rect x="7.9" y="8.2" width="1.6" height="2" fill="#F1BF00"/></g>',
    'Austria': () => h3('#ED2939', '#fff', '#ED2939'),
    'Great Britain': () => union(0, 0, 30, 20),
    'Belgium': () => v3('#000000', '#FDDA24', '#EF3340'),
    'Hungary': () => h3('#CD2A3E', '#fff', '#436F4D'),
    'Netherlands': () => h3('#AE1C28', '#fff', '#21468B'),
    'Italy': () => v3('#009246', '#fff', '#CE2B37'),
    'Azerbaijan': () => h3('#00B5E2', '#EF3340', '#509E2F') + crescent(14, 10, 2.6, 0.75, '#fff', '#EF3340') + '<g fill="#fff">' + star(17.2, 10, 1.15, 8, 0.5) + '</g>',
    'Singapore': () => rect(0, 0, 30, 10, '#EF3340') + rect(0, 10, 30, 10, '#fff') + crescent(6.2, 5, 3, 1.2, '#fff', '#EF3340') + '<g fill="#fff">' + star(9.4, 2.7, 0.6) + star(11.3, 4.1, 0.6) + star(10.6, 6.4, 0.6) + star(8.2, 6.4, 0.6) + star(7.5, 4.1, 0.6) + '</g>',
    'Mexico': () => v3('#006847', '#fff', '#CE1126') + '<circle cx="15" cy="10" r="2.6" fill="#8C5A2B"/><path d="M12.6,11.4 q2.4,2.2 4.8,0" stroke="#006847" stroke-width="0.8" fill="none"/>',
    'Brazil': () => rect(0, 0, 30, 20, '#009C3B') + '<polygon points="15,2.2 27.5,10 15,17.8 2.5,10" fill="#FFDF00"/><circle cx="15" cy="10" r="4.6" fill="#002776"/><path d="M10.6,9 q4.4,-1.6 8.8,1.4" stroke="#fff" stroke-width="0.8" fill="none"/>',
    'Qatar': () => rect(0, 0, 30, 20, '#8A1538') + serrated(9, 8, '#fff'),
    'United Arab Emirates': () => rect(0, 0, 30, 6.67, '#00732F') + rect(0, 6.67, 30, 6.67, '#fff') + rect(0, 13.33, 30, 6.67, '#000') + rect(0, 0, 7.5, 20, '#FF0000'),
    'France': () => v3('#0055A4', '#fff', '#EF4135'),
    'Portugal': () => rect(0, 0, 12, 20, '#006600') + rect(12, 0, 18, 20, '#FF0000') + '<circle cx="12" cy="10" r="3.6" fill="#FFE900"/><rect x="10.6" y="8.2" width="2.8" height="3.6" rx="0.6" fill="#FF0000"/><rect x="11.3" y="9" width="1.4" height="2" fill="#fff"/>',
    'Türkiye': () => rect(0, 0, 30, 20, '#E30A17') + crescent(11.5, 10, 5, 1.25, '#fff', '#E30A17') + '<g fill="#fff">' + star(17.3, 10, 2, 5, 0.4, Math.PI) + '</g>',
    'Russia': () => h3('#fff', '#0039A6', '#D52B1E'),
    'Germany': () => h3('#000', '#DD0000', '#FFCE00'),
    'Malaysia': () => stripes(14, '#CC0001', '#fff') + rect(0, 0, 15, 11.43, '#010066') + crescent(5.6, 5.7, 3.6, 1.3, '#FFCC00', '#010066') + '<g fill="#FFCC00">' + star(10.8, 5.7, 2.4, 14, 0.45) + '</g>',
    'South Africa': () => rect(0, 0, 30, 10, '#E03C31') + rect(0, 10, 30, 10, '#001489') +
      '<path d="M0,0 L12,10 L0,20 Z" fill="#fff"/><path d="M0,0 H4 L15,8 H30 V12 H15 L4,20 H0 L12,10 Z" fill="#fff"/>' +
      '<path d="M0,1.8 L13.4,10 L0,18.2 Z" fill="#FFB81C"/><path d="M0,0 H2.6 L14.2,8.9 H30 V11.1 H14.2 L2.6,20 H0 L12.2,10 Z" fill="#007749"/>' +
      '<path d="M0,3.3 L10.6,10 L0,16.7 Z" fill="#000"/>'
  };
  window.Flags = {
    has: function (country) { return !!D[country]; },
    svg: function (country, cls) {
      const f = D[country];
      if (!f) return '';
      return '<svg class="flag' + (cls ? ' ' + cls : '') + '" viewBox="0 0 30 20" aria-hidden="true" preserveAspectRatio="none">' + f() + '</svg>';
    },
    list: Object.keys(D)
  };
})();
