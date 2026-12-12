/* The countries' flags (version 21): accurate flags from the flag-icons project (MIT licence, public/flags/LICENSE),
   4:3, one small file each in /flags/ (kept by the browser after the first time). Flags.svg(country[, cls]) -> an
   <img> to put in a page (the name is from version 20, when the flags were drawn by the game), or '' for a country it
   doesn't know. Flags.url(country) -> the file. */
(function () {
  'use strict';
  const CODE = {
    'Australia': 'au', 'China': 'cn', 'Japan': 'jp', 'Bahrain': 'bh', 'Saudi Arabia': 'sa', 'United States': 'us',
    'Canada': 'ca', 'Monaco': 'mc', 'Spain': 'es', 'Austria': 'at', 'Great Britain': 'gb', 'Belgium': 'be',
    'Hungary': 'hu', 'Netherlands': 'nl', 'Italy': 'it', 'Azerbaijan': 'az', 'Singapore': 'sg', 'Mexico': 'mx',
    'Brazil': 'br', 'Qatar': 'qa', 'United Arab Emirates': 'ae', 'France': 'fr', 'Portugal': 'pt', 'Türkiye': 'tr',
    'Russia': 'ru', 'Germany': 'de', 'Malaysia': 'my', 'South Africa': 'za'
  };
  // (version 26: the Specials, tracks of the game's own, have a chequered flag - not a country you can pick)
  const OWN = { 'Specials': 'specials' };
  function url(country) { const c = CODE[country] || OWN[country]; return c ? '/flags/' + c + '.svg' : ''; }
  window.Flags = {
    has: function (country) { return !!(CODE[country] || OWN[country]); },
    url: url,
    svg: function (country, cls) {
      const u = url(country);
      if (!u) return '';
      return '<img class="flag' + (cls ? ' ' + cls : '') + '" src="' + u + '" alt="" aria-hidden="true" decoding="async">';
    },
    list: Object.keys(CODE)
  };
})();
