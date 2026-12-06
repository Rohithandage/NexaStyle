// Shared IP + geolocation helpers (offline geoip-lite database, no external calls)
const geoip = require('geoip-lite');

const regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });

// Subdivision codes -> readable names for the countries we see most
const REGION_NAMES = {
  IN: {
    AN: 'Andaman and Nicobar Islands', AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh', AS: 'Assam',
    BR: 'Bihar', CH: 'Chandigarh', CT: 'Chhattisgarh', CG: 'Chhattisgarh', DN: 'Dadra and Nagar Haveli and Daman and Diu',
    DH: 'Dadra and Nagar Haveli and Daman and Diu', DD: 'Daman and Diu', DL: 'Delhi', GA: 'Goa', GJ: 'Gujarat',
    HR: 'Haryana', HP: 'Himachal Pradesh', JK: 'Jammu and Kashmir', JH: 'Jharkhand', KA: 'Karnataka',
    KL: 'Kerala', LA: 'Ladakh', LD: 'Lakshadweep', MP: 'Madhya Pradesh', MH: 'Maharashtra', MN: 'Manipur',
    ML: 'Meghalaya', MZ: 'Mizoram', NL: 'Nagaland', OR: 'Odisha', OD: 'Odisha', PY: 'Puducherry', PB: 'Punjab',
    RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu', TG: 'Telangana', TS: 'Telangana', TR: 'Tripura',
    UP: 'Uttar Pradesh', UT: 'Uttarakhand', UK: 'Uttarakhand', WB: 'West Bengal'
  },
  US: {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
    CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii',
    ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
    ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi',
    MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
    NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
    OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
    TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
    WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico'
  }
};

function isPrivateIP(ip) {
  if (!ip || ip === 'unknown' || ip === 'localhost') return true;
  const clean = ip.replace('::ffff:', '');
  if (clean === '::1' || clean === '127.0.0.1') return true;
  if (clean.startsWith('192.168.') || clean.startsWith('10.')) return true;
  const m = clean.match(/^172\.(\d+)\./);
  return !!(m && Number(m[1]) >= 16 && Number(m[1]) <= 31);
}

// Best-effort real client IP (respects common proxy headers)
function getClientIp(req) {
  let ip = null;
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) {
    const list = fwd.split(',').map(s => s.trim()).filter(Boolean);
    ip = list.find(x => !isPrivateIP(x)) || list[0] || null;
  }
  if (!ip || isPrivateIP(ip)) {
    ip = req.headers['x-real-ip'] || req.headers['cf-connecting-ip'] ||
      req.headers['x-client-ip'] || req.headers['true-client-ip'] || ip;
  }
  if (!ip || isPrivateIP(ip)) ip = req.ip || ip;
  if (!ip || isPrivateIP(ip)) ip = req.connection?.remoteAddress || req.socket?.remoteAddress || ip || 'unknown';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip.includes('.') && ip.includes(':')) ip = ip.split(':')[0];
  return ip;
}

function getRegionName(countryCode, region) {
  if (!region) return '';
  return REGION_NAMES[countryCode]?.[region] || region;
}

// { country, countryCode, region, regionName, city, timezone }
function lookupGeo(ip) {
  const empty = { country: 'Unknown', countryCode: 'XX', region: '', regionName: '', city: '', timezone: '' };
  try {
    if (!ip || ip === 'unknown') return empty;
    if (isPrivateIP(ip)) return { ...empty, country: 'Local', countryCode: 'LOC' };
    const geo = geoip.lookup(ip);
    if (!geo || !geo.country) return empty;
    const code = geo.country.toUpperCase();
    let name = code;
    try { name = regionDisplayNames.of(code) || code; } catch (e) { /* keep code */ }
    return {
      country: name,
      countryCode: code,
      region: geo.region || '',
      regionName: getRegionName(code, geo.region),
      city: geo.city || '',
      timezone: geo.timezone || ''
    };
  } catch (e) {
    return empty;
  }
}

// Short "Chrome · Windows" style label from a user-agent string
function describeUserAgent(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari'
    : '';
  const os = /Android/.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : '';
  const mobile = /Mobi|Android|iPhone/.test(ua);
  return { browser, os, device: mobile ? 'Mobile' : 'Desktop', label: [browser, os].filter(Boolean).join(' · ') || 'Unknown device' };
}

module.exports = { isPrivateIP, getClientIp, lookupGeo, getRegionName, describeUserAgent };
