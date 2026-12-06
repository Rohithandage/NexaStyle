const express = require('express');
const router = express.Router();
const Analytics = require('../models/Analytics');
const Order = require('../models/Order');
const CountryCurrency = require('../models/CountryCurrency');
const { auth, admin } = require('../middleware/auth');
const geoip = require('geoip-lite');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { lookupGeo, describeUserAgent, getClientIp } = require('../utils/geo');

// Helper function to get currency for a country (fallback when not in database)
function getCurrencyForCountry(country, countryCode) {
  if (!country) return { currency: 'USD', currencySymbol: '$', countryCode: null };
  
  const countryUpper = country.toUpperCase().trim();
  const codeUpper = (countryCode || '').toUpperCase().trim();
  
  // Comprehensive country to currency mapping
  const countryCurrencyMap = {
    // By country name
    'UNITED STATES': { currency: 'USD', currencySymbol: '$' },
    'USA': { currency: 'USD', currencySymbol: '$' },
    'US': { currency: 'USD', currencySymbol: '$' },
    'UNITED KINGDOM': { currency: 'GBP', currencySymbol: '£' },
    'UK': { currency: 'GBP', currencySymbol: '£' },
    'CANADA': { currency: 'CAD', currencySymbol: 'C$' },
    'AUSTRALIA': { currency: 'AUD', currencySymbol: 'A$' },
    'INDIA': { currency: 'INR', currencySymbol: '₹' },
    'GERMANY': { currency: 'EUR', currencySymbol: '€' },
    'FRANCE': { currency: 'EUR', currencySymbol: '€' },
    'ITALY': { currency: 'EUR', currencySymbol: '€' },
    'SPAIN': { currency: 'EUR', currencySymbol: '€' },
    'NETHERLANDS': { currency: 'EUR', currencySymbol: '€' },
    'BELGIUM': { currency: 'EUR', currencySymbol: '€' },
    'AUSTRIA': { currency: 'EUR', currencySymbol: '€' },
    'PORTUGAL': { currency: 'EUR', currencySymbol: '€' },
    'IRELAND': { currency: 'EUR', currencySymbol: '€' },
    'FINLAND': { currency: 'EUR', currencySymbol: '€' },
    'GREECE': { currency: 'EUR', currencySymbol: '€' },
    'POLAND': { currency: 'PLN', currencySymbol: 'zł' },
    'SWEDEN': { currency: 'SEK', currencySymbol: 'kr' },
    'NORWAY': { currency: 'NOK', currencySymbol: 'kr' },
    'DENMARK': { currency: 'DKK', currencySymbol: 'kr' },
    'SWITZERLAND': { currency: 'CHF', currencySymbol: 'CHF' },
    'JAPAN': { currency: 'JPY', currencySymbol: '¥' },
    'CHINA': { currency: 'CNY', currencySymbol: '¥' },
    'SOUTH KOREA': { currency: 'KRW', currencySymbol: '₩' },
    'SINGAPORE': { currency: 'SGD', currencySymbol: 'S$' },
    'MALAYSIA': { currency: 'MYR', currencySymbol: 'RM' },
    'THAILAND': { currency: 'THB', currencySymbol: '฿' },
    'INDONESIA': { currency: 'IDR', currencySymbol: 'Rp' },
    'PHILIPPINES': { currency: 'PHP', currencySymbol: '₱' },
    'VIETNAM': { currency: 'VND', currencySymbol: '₫' },
    'NEW ZEALAND': { currency: 'NZD', currencySymbol: 'NZ$' },
    'BRAZIL': { currency: 'BRL', currencySymbol: 'R$' },
    'MEXICO': { currency: 'MXN', currencySymbol: '$' },
    'ARGENTINA': { currency: 'ARS', currencySymbol: '$' },
    'CHILE': { currency: 'CLP', currencySymbol: '$' },
    'COLOMBIA': { currency: 'COP', currencySymbol: '$' },
    'PERU': { currency: 'PEN', currencySymbol: 'S/' },
    'SOUTH AFRICA': { currency: 'ZAR', currencySymbol: 'R' },
    'EGYPT': { currency: 'EGP', currencySymbol: 'E£' },
    'NIGERIA': { currency: 'NGN', currencySymbol: '₦' },
    'KENYA': { currency: 'KES', currencySymbol: 'KSh' },
    'RUSSIA': { currency: 'RUB', currencySymbol: '₽' },
    'TURKEY': { currency: 'TRY', currencySymbol: '₺' },
    'SAUDI ARABIA': { currency: 'SAR', currencySymbol: '﷼' },
    'UNITED ARAB EMIRATES': { currency: 'AED', currencySymbol: 'د.إ' },
    'UAE': { currency: 'AED', currencySymbol: 'د.إ' },
    'ISRAEL': { currency: 'ILS', currencySymbol: '₪' },
    'HONG KONG': { currency: 'HKD', currencySymbol: 'HK$' },
    'TAIWAN': { currency: 'TWD', currencySymbol: 'NT$' },
    'CZECH REPUBLIC': { currency: 'CZK', currencySymbol: 'Kč' },
    'HUNGARY': { currency: 'HUF', currencySymbol: 'Ft' },
    'ROMANIA': { currency: 'RON', currencySymbol: 'lei' },
    'BULGARIA': { currency: 'BGN', currencySymbol: 'лв' },
  };
  
  // By country code
  const codeCurrencyMap = {
    'US': { currency: 'USD', currencySymbol: '$' },
    'GB': { currency: 'GBP', currencySymbol: '£' },
    'CA': { currency: 'CAD', currencySymbol: 'C$' },
    'AU': { currency: 'AUD', currencySymbol: 'A$' },
    'IN': { currency: 'INR', currencySymbol: '₹' },
    'DE': { currency: 'EUR', currencySymbol: '€' },
    'FR': { currency: 'EUR', currencySymbol: '€' },
    'IT': { currency: 'EUR', currencySymbol: '€' },
    'ES': { currency: 'EUR', currencySymbol: '€' },
    'NL': { currency: 'EUR', currencySymbol: '€' },
    'BE': { currency: 'EUR', currencySymbol: '€' },
    'AT': { currency: 'EUR', currencySymbol: '€' },
    'PT': { currency: 'EUR', currencySymbol: '€' },
    'IE': { currency: 'EUR', currencySymbol: '€' },
    'FI': { currency: 'EUR', currencySymbol: '€' },
    'GR': { currency: 'EUR', currencySymbol: '€' },
    'PL': { currency: 'PLN', currencySymbol: 'zł' },
    'SE': { currency: 'SEK', currencySymbol: 'kr' },
    'NO': { currency: 'NOK', currencySymbol: 'kr' },
    'DK': { currency: 'DKK', currencySymbol: 'kr' },
    'CH': { currency: 'CHF', currencySymbol: 'CHF' },
    'JP': { currency: 'JPY', currencySymbol: '¥' },
    'CN': { currency: 'CNY', currencySymbol: '¥' },
    'KR': { currency: 'KRW', currencySymbol: '₩' },
    'SG': { currency: 'SGD', currencySymbol: 'S$' },
    'MY': { currency: 'MYR', currencySymbol: 'RM' },
    'TH': { currency: 'THB', currencySymbol: '฿' },
    'ID': { currency: 'IDR', currencySymbol: 'Rp' },
    'PH': { currency: 'PHP', currencySymbol: '₱' },
    'VN': { currency: 'VND', currencySymbol: '₫' },
    'NZ': { currency: 'NZD', currencySymbol: 'NZ$' },
    'BR': { currency: 'BRL', currencySymbol: 'R$' },
    'MX': { currency: 'MXN', currencySymbol: '$' },
    'AR': { currency: 'ARS', currencySymbol: '$' },
    'CL': { currency: 'CLP', currencySymbol: '$' },
    'CO': { currency: 'COP', currencySymbol: '$' },
    'PE': { currency: 'PEN', currencySymbol: 'S/' },
    'ZA': { currency: 'ZAR', currencySymbol: 'R' },
    'EG': { currency: 'EGP', currencySymbol: 'E£' },
    'NG': { currency: 'NGN', currencySymbol: '₦' },
    'KE': { currency: 'KES', currencySymbol: 'KSh' },
    'RU': { currency: 'RUB', currencySymbol: '₽' },
    'TR': { currency: 'TRY', currencySymbol: '₺' },
    'SA': { currency: 'SAR', currencySymbol: '﷼' },
    'AE': { currency: 'AED', currencySymbol: 'د.إ' },
    'IL': { currency: 'ILS', currencySymbol: '₪' },
    'HK': { currency: 'HKD', currencySymbol: 'HK$' },
    'TW': { currency: 'TWD', currencySymbol: 'NT$' },
    'CZ': { currency: 'CZK', currencySymbol: 'Kč' },
    'HU': { currency: 'HUF', currencySymbol: 'Ft' },
    'RO': { currency: 'RON', currencySymbol: 'lei' },
    'BG': { currency: 'BGN', currencySymbol: 'лв' },
  };
  
  // Try country code first (most reliable)
  if (codeUpper && codeCurrencyMap[codeUpper]) {
    return { ...codeCurrencyMap[codeUpper], countryCode: codeUpper };
  }
  
  // Try exact country name match
  if (countryCurrencyMap[countryUpper]) {
    return { ...countryCurrencyMap[countryUpper], countryCode: codeUpper || null };
  }
  
  // Try partial match (e.g., "United States" contains "United States")
  for (const [key, value] of Object.entries(countryCurrencyMap)) {
    if (countryUpper.includes(key) || key.includes(countryUpper)) {
      return { ...value, countryCode: codeUpper || null };
    }
  }
  
  // Default to USD
  return { currency: 'USD', currencySymbol: '$', countryCode: codeUpper || null };
}

// Helper function to normalize country names (merge duplicates)
function normalizeCountryName(country) {
  if (!country) return country;
  
  const countryName = country.trim();
  
  // Country name normalization map
  const countryMap = {
    // United States variations
    'usa': 'United States',
    'us': 'United States',
    'united states': 'United States',
    'united states of america': 'United States',
    'u.s.a.': 'United States',
    'u.s.': 'United States',
    
    // United Kingdom variations
    'uk': 'United Kingdom',
    'united kingdom': 'United Kingdom',
    'great britain': 'United Kingdom',
    'britain': 'United Kingdom',
    'england': 'United Kingdom',
    'scotland': 'United Kingdom',
    'wales': 'United Kingdom',
    'northern ireland': 'United Kingdom',
    
    // Other common variations
    'uae': 'United Arab Emirates',
    'united arab emirates': 'United Arab Emirates',
    'south korea': 'South Korea',
    'korea': 'South Korea',
    'north korea': 'North Korea',
    'russia': 'Russia',
    'russian federation': 'Russia',
    'czech republic': 'Czech Republic',
    'czechia': 'Czech Republic',
  };
  
  // Check exact match (case-insensitive)
  const normalized = countryMap[countryName.toLowerCase()];
  if (normalized) {
    return normalized;
  }
  
  // Return original with proper title case (capitalize first letter of each word)
  return countryName
    .toLowerCase()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Helper function to check if IP is private/local
function isPrivateIP(ip) {
  if (!ip || ip === 'unknown' || ip === 'localhost') return true;
  
  // Remove IPv6 prefix if present
  let cleanIP = ip.replace('::ffff:', '');
  
  // Check for localhost
  if (cleanIP === '::1' || cleanIP === '127.0.0.1' || cleanIP === 'localhost') {
    return true;
  }
  
  // Check for private IP ranges
  if (cleanIP.startsWith('192.168.') || 
      cleanIP.startsWith('10.') || 
      cleanIP.startsWith('172.16.') || cleanIP.startsWith('172.17.') ||
      cleanIP.startsWith('172.18.') || cleanIP.startsWith('172.19.') ||
      cleanIP.startsWith('172.20.') || cleanIP.startsWith('172.21.') ||
      cleanIP.startsWith('172.22.') || cleanIP.startsWith('172.23.') ||
      cleanIP.startsWith('172.24.') || cleanIP.startsWith('172.25.') ||
      cleanIP.startsWith('172.26.') || cleanIP.startsWith('172.27.') ||
      cleanIP.startsWith('172.28.') || cleanIP.startsWith('172.29.') ||
      cleanIP.startsWith('172.30.') || cleanIP.startsWith('172.31.')) {
    return true;
  }
  
  return false;
}

// Country lookup uses the offline geoip-lite database (no external API calls,
// no rate limits). The bundled data works out of the box; to refresh it, get a
// free MaxMind license key and run:
//   node node_modules/geoip-lite/scripts/updatedb.js license_key=YOUR_KEY
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function getCountryFromIP(ip) {
  try {
    if (!ip || ip === 'unknown') {
      return { country: 'Unknown', countryCode: 'XX' };
    }

    let cleanIP = String(ip).trim();
    // Remove IPv6-mapped IPv4 prefix
    if (cleanIP.startsWith('::ffff:')) {
      cleanIP = cleanIP.slice(7);
    }
    // Strip port from IPv4 address (e.g. "1.2.3.4:8080")
    if (cleanIP.includes('.') && cleanIP.includes(':')) {
      cleanIP = cleanIP.split(':')[0];
    }

    if (cleanIP === '127.0.0.1' || cleanIP === '::1' || cleanIP === 'localhost' || isPrivateIP(cleanIP)) {
      return { country: 'Local', countryCode: 'LOC' };
    }

    const geo = geoip.lookup(cleanIP);
    if (geo && geo.country) {
      const code = geo.country.toUpperCase();
      let name = code;
      try {
        name = regionNames.of(code) || code;
      } catch (e) {
        // Invalid region code - keep the raw code as the name
      }
      return { country: name, countryCode: code };
    }

    return { country: 'Unknown', countryCode: 'XX' };
  } catch (error) {
    console.error('Error looking up country from IP:', error.message);
    return { country: 'Unknown', countryCode: 'XX' };
  }
}

// Track visitor (no auth required - public endpoint)
router.post('/track-visitor', async (req, res) => {
  console.log('=== TRACK VISITOR ENDPOINT CALLED ===');
  console.log('Request received at:', new Date().toISOString());
  console.log('Request body:', req.body);
  
  try {
    // Get today's date in UTC and set to start of day
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    
    console.log('Looking for analytics entry for date:', today.toISOString());

    // Try to find analytics entry for today
    // Use $gte and $lt to handle date range properly
    const startOfDay = new Date(today);
    const endOfDay = new Date(today);
    endOfDay.setUTCHours(23, 59, 59, 999);

    let analytics = await Analytics.findOne({
      date: {
        $gte: startOfDay,
        $lt: endOfDay
      }
    });
    
    if (!analytics) {
      analytics = new Analytics({ date: today });
      console.log('Created new analytics entry for today:', today.toISOString());
    } else {
      console.log('Found existing analytics entry, current visitors:', analytics.totalVisitors);
      console.log('Analytics date:', analytics.date);
    }

    // Get IP address from various sources (prioritize proxy headers)
    // When behind a proxy (like Render/Netlify), the real IP is in x-forwarded-for
    // x-forwarded-for can contain multiple IPs: "client, proxy1, proxy2"
    // The first IP is usually the real client IP
    let ip = null;
    
    // Try x-forwarded-for first (most reliable when behind proxy)
    if (req.headers['x-forwarded-for']) {
      const forwardedIPs = req.headers['x-forwarded-for'].split(',').map(ip => ip.trim());
      // Get the first IP that's not private
      for (const forwardedIP of forwardedIPs) {
        if (!isPrivateIP(forwardedIP)) {
          ip = forwardedIP;
          break;
        }
      }
      // If all are private, use the first one anyway
      if (!ip && forwardedIPs.length > 0) {
        ip = forwardedIPs[0];
      }
    }
    
    // If still no valid IP, try other headers
    if (!ip || isPrivateIP(ip)) {
      ip = req.headers['x-real-ip'] || 
           req.headers['cf-connecting-ip'] || // Cloudflare
           req.headers['x-client-ip'] ||
           req.headers['true-client-ip'] || // Some proxies use this
           null;
    }
    
    // Fallback to Express req.ip (works with trust proxy)
    if (!ip || isPrivateIP(ip)) {
      ip = req.ip;
    }
    
    // Last resort fallbacks
    if (!ip || isPrivateIP(ip)) {
      ip = req.connection?.remoteAddress || 
           req.socket?.remoteAddress ||
           'unknown';
    }
    
    // Clean up IPv6 mapped IPv4 addresses
    if (ip && ip.startsWith('::ffff:')) {
      ip = ip.replace('::ffff:', '');
    }
    
    // Remove port if present
    if (ip && ip.includes(':') && !ip.includes('::')) {
      const parts = ip.split(':');
      ip = parts[0];
    }
    
    console.log('=== IP Detection ===');
    console.log('Final IP:', ip);
    console.log('Is Private:', isPrivateIP(ip));
    console.log('Request headers:', {
      'x-forwarded-for': req.headers['x-forwarded-for'],
      'x-real-ip': req.headers['x-real-ip'],
      'cf-connecting-ip': req.headers['cf-connecting-ip'],
      'x-client-ip': req.headers['x-client-ip'],
      'true-client-ip': req.headers['true-client-ip'],
      'req.ip': req.ip,
      'connection.remoteAddress': req.connection?.remoteAddress
    });
    
    // Get country data (non-blocking - don't wait if it takes too long)
    let countryData = { country: 'Unknown', countryCode: 'XX' };
    try {
      console.log('Starting country lookup for IP:', ip);
      // Reduced timeout to 4 seconds total
      countryData = await Promise.race([
        getCountryFromIP(ip),
        new Promise((resolve) => setTimeout(() => {
          console.log('⚠️ Country lookup timeout after 4 seconds - using Unknown');
          resolve({ country: 'Unknown', countryCode: 'XX' });
        }, 4000))
      ]);
      console.log('✅ Country detection result:', countryData);
    } catch (countryError) {
      console.error('❌ Country detection error:', countryError.message);
      console.error('Country detection error stack:', countryError.stack);
      countryData = { country: 'Unknown', countryCode: 'XX' };
    }

    // If we got a client country code hint and IP lookup failed, try to use it
    console.log('Checking for client country code. Current countryData:', countryData);
    console.log('Request body clientCountryCode:', req.body.clientCountryCode);
    
    if ((countryData.country === 'Unknown' || countryData.country === 'Local') && req.body.clientCountryCode) {
      console.log('🔄 Using client-provided country code as fallback:', req.body.clientCountryCode);
      // Map country code to country name (expanded mapping)
      const countryCodeMap = {
        'US': 'United States', 'IN': 'India', 'GB': 'United Kingdom', 'CA': 'Canada',
        'AU': 'Australia', 'DE': 'Germany', 'FR': 'France', 'IT': 'Italy', 'ES': 'Spain',
        'BR': 'Brazil', 'MX': 'Mexico', 'JP': 'Japan', 'CN': 'China', 'KR': 'South Korea',
        'RU': 'Russia', 'NL': 'Netherlands', 'SE': 'Sweden', 'NO': 'Norway', 'DK': 'Denmark',
        'FI': 'Finland', 'PL': 'Poland', 'TR': 'Turkey', 'SA': 'Saudi Arabia', 'AE': 'United Arab Emirates',
        'SG': 'Singapore', 'MY': 'Malaysia', 'TH': 'Thailand', 'ID': 'Indonesia', 'PH': 'Philippines',
        'VN': 'Vietnam', 'NZ': 'New Zealand', 'ZA': 'South Africa', 'EG': 'Egypt', 'NG': 'Nigeria',
        'KE': 'Kenya', 'AR': 'Argentina', 'CL': 'Chile', 'CO': 'Colombia', 'PE': 'Peru',
        'PT': 'Portugal', 'GR': 'Greece', 'IE': 'Ireland', 'CH': 'Switzerland', 'AT': 'Austria',
        'BE': 'Belgium', 'CZ': 'Czech Republic', 'HU': 'Hungary', 'RO': 'Romania', 'BG': 'Bulgaria'
      };
      
      const clientCode = req.body.clientCountryCode.toUpperCase();
      console.log('Looking up country for code:', clientCode);
      
      if (countryCodeMap[clientCode]) {
        countryData = {
          country: countryCodeMap[clientCode],
          countryCode: clientCode
        };
        console.log('✅ Successfully using client country code:', countryData);
      } else {
        console.log('⚠️ Country code not found in map:', clientCode);
        // Still use the code even if we don't have the name
        countryData = {
          country: clientCode, // Use code as country name if not in map
          countryCode: clientCode
        };
        console.log('Using country code directly:', countryData);
      }
    } else {
      console.log('❌ Not using client country code. Reason:', {
        countryDataIsUnknown: countryData.country === 'Unknown',
        countryDataIsLocal: countryData.country === 'Local',
        hasClientCode: !!req.body.clientCountryCode
      });
    }

    // State / city from the same offline lookup (only when it agrees with the chosen country)
    const geoDetail = lookupGeo(ip);
    const sameCountry = geoDetail.countryCode === countryData.countryCode;

    // Optional: identify logged-in visitors (token is sent but never required)
    let visitorUser = null;
    try {
      const token = req.header('Authorization')?.replace('Bearer ', '');
      if (token) {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret_key_here');
        visitorUser = await User.findById(decoded.userId).select('email');
      }
    } catch (e) {
      // invalid / expired token -> treat as guest
    }

    const visitorData = {
      ip: ip,
      userAgent: req.get('user-agent') || 'Unknown',
      page: req.body.page || 'home',
      country: countryData.country,
      countryCode: countryData.countryCode,
      region: sameCountry ? geoDetail.region : '',
      regionName: sameCountry ? geoDetail.regionName : '',
      city: sameCountry ? geoDetail.city : '',
      ...(visitorUser ? { user: visitorUser._id, email: visitorUser.email } : {})
    };

    analytics.visitors.push(visitorData);
    analytics.totalVisitors += 1;
    
    console.log('Saving analytics with', analytics.totalVisitors, 'total visitors');
    console.log('Visitor data:', visitorData);
    
    const savedAnalytics = await analytics.save();
    console.log('Analytics saved successfully. Total visitors:', savedAnalytics.totalVisitors);
    console.log('Saved analytics date:', savedAnalytics.date);

    res.json({ 
      success: true, 
      visitors: savedAnalytics.totalVisitors, 
      country: countryData.country,
      countryCode: countryData.countryCode,
      date: savedAnalytics.date
    });
  } catch (error) {
    console.error('Error tracking visitor:', error);
    console.error('Error stack:', error.stack);
    console.error('Error details:', {
      message: error.message,
      name: error.name,
      code: error.code
    });
    res.status(500).json({ 
      message: 'Server error', 
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Get analytics (Admin only)
router.get('/', auth, admin, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    let query = {};
    if (startDate && endDate) {
      query.date = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }

    const analytics = await Analytics.find(query).sort({ date: -1 });
    
    // Get order statistics
    let orderQuery = {};
    if (startDate && endDate) {
      orderQuery.createdAt = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }

    const orders = await Order.find(orderQuery);
    const totalOrders = orders.length;
    const totalRevenue = orders
      .filter(o => o.paymentStatus === 'completed')
      .reduce((sum, o) => sum + o.paidAmount, 0);
    const pendingOrders = orders.filter(o => o.orderStatus === 'pending').length;
    const completedOrders = orders.filter(o => o.orderStatus === 'delivered').length;

    // Calculate total visitors
    const totalVisitors = analytics.reduce((sum, a) => sum + a.totalVisitors, 0);

    res.json({
      analytics,
      statistics: {
        totalVisitors,
        totalOrders,
        totalRevenue,
        pendingOrders,
        completedOrders,
        averageOrderValue: totalOrders > 0 ? totalRevenue / totalOrders : 0
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get dashboard stats
router.get('/dashboard', auth, admin, async (req, res) => {
  try {
    // Use UTC for date calculations to avoid timezone issues
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const last7Days = new Date(today);
    last7Days.setUTCDate(last7Days.getUTCDate() - 7);
    const last30Days = new Date(today);
    last30Days.setUTCDate(last30Days.getUTCDate() - 30);

    // Today's stats - use date range query
    const startOfToday = new Date(today);
    const endOfToday = new Date(today);
    endOfToday.setUTCHours(23, 59, 59, 999);
    
    const todayAnalytics = await Analytics.findOne({
      date: {
        $gte: startOfToday,
        $lt: endOfToday
      }
    });
    const todayOrders = await Order.find({
      createdAt: { $gte: today }
    });
    
    // Calculate today's revenue breakdown
    const todayOnlineRevenue = todayOrders
      .filter(o => (o.paymentMethod === 'card' || o.paymentMethod === 'upi') && o.paymentStatus === 'completed')
      .reduce((sum, o) => sum + (o.paidAmount || o.totalAmount), 0);
    
    const todayCodRevenue = todayOrders
      .filter(o => o.paymentMethod === 'cod' && o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    
    const todayRevenue = todayOnlineRevenue + todayCodRevenue;

    // Last 7 days
    const last7DaysOrders = await Order.find({
      createdAt: { $gte: last7Days }
    });
    
    const last7DaysOnlineRevenue = last7DaysOrders
      .filter(o => (o.paymentMethod === 'card' || o.paymentMethod === 'upi') && o.paymentStatus === 'completed')
      .reduce((sum, o) => sum + (o.paidAmount || o.totalAmount), 0);
    
    const last7DaysCodRevenue = last7DaysOrders
      .filter(o => o.paymentMethod === 'cod' && o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    
    const last7DaysRevenue = last7DaysOnlineRevenue + last7DaysCodRevenue;

    // Last 30 days
    const last30DaysOrders = await Order.find({
      createdAt: { $gte: last30Days }
    });
    
    const last30DaysOnlineRevenue = last30DaysOrders
      .filter(o => (o.paymentMethod === 'card' || o.paymentMethod === 'upi') && o.paymentStatus === 'completed')
      .reduce((sum, o) => sum + (o.paidAmount || o.totalAmount), 0);
    
    const last30DaysCodRevenue = last30DaysOrders
      .filter(o => o.paymentMethod === 'cod' && o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    
    const last30DaysRevenue = last30DaysOnlineRevenue + last30DaysCodRevenue;

    // All time
    const allOrders = await Order.find();
    
    const allOnlineRevenue = allOrders
      .filter(o => (o.paymentMethod === 'card' || o.paymentMethod === 'upi') && o.paymentStatus === 'completed')
      .reduce((sum, o) => sum + (o.paidAmount || o.totalAmount), 0);
    
    const allCodRevenue = allOrders
      .filter(o => o.paymentMethod === 'cod' && o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    
    const allRevenue = allOnlineRevenue + allCodRevenue;

    // Get country statistics from all time (to show more data)
    const allAnalytics = await Analytics.find({});

    const countryStats = {};
    
    // Calculate country-wise views from analytics
    allAnalytics.forEach(analytics => {
      if (analytics.visitors && Array.isArray(analytics.visitors)) {
        analytics.visitors.forEach(visitor => {
          if (visitor && visitor.country) {
            const normalizedCountry = normalizeCountryName(visitor.country);
            if (!countryStats[normalizedCountry]) {
              countryStats[normalizedCountry] = {
                country: normalizedCountry,
                countryCode: visitor.countryCode || 'XX',
                views: 0,
                orders: 0,
                revenue: 0
              };
            }
            countryStats[normalizedCountry].views += 1;
            // Keep the best country code (prefer non-XX codes)
            if (visitor.countryCode && visitor.countryCode !== 'XX' && countryStats[normalizedCountry].countryCode === 'XX') {
              countryStats[normalizedCountry].countryCode = visitor.countryCode;
            }
          }
        });
      }
    });

    // Calculate country-wise sales from orders
    allOrders.forEach(order => {
      if (order.shippingAddress && order.shippingAddress.country) {
        const normalizedCountry = normalizeCountryName(order.shippingAddress.country);
        
        // Initialize if not exists
        if (!countryStats[normalizedCountry]) {
          countryStats[normalizedCountry] = {
            country: normalizedCountry,
            countryCode: 'XX', // We don't have country code in orders, will try to match from analytics
            views: 0,
            orders: 0,
            revenue: 0
          };
        }
        
        // Count orders (only completed or non-cancelled)
        if (order.paymentMethod === 'cod') {
          if (order.orderStatus !== 'cancelled') {
            countryStats[normalizedCountry].orders += 1;
            countryStats[normalizedCountry].revenue += order.totalAmount || 0;
          }
        } else {
          if (order.paymentStatus === 'completed') {
            countryStats[normalizedCountry].orders += 1;
            countryStats[normalizedCountry].revenue += order.paidAmount || order.totalAmount || 0;
          }
        }
      }
    });

    // Try to match country codes from analytics for orders-only countries
    Object.keys(countryStats).forEach(country => {
      if (countryStats[country].countryCode === 'XX') {
        // Try to find country code from analytics data (check both normalized and original names)
        allAnalytics.forEach(analytics => {
          if (analytics.visitors && Array.isArray(analytics.visitors)) {
            analytics.visitors.forEach(visitor => {
              if (visitor && visitor.countryCode && visitor.countryCode !== 'XX') {
                const normalizedVisitorCountry = normalizeCountryName(visitor.country);
                if (normalizedVisitorCountry === country) {
                  countryStats[country].countryCode = visitor.countryCode;
                }
              }
            });
          }
        });
      }
    });

    // Fetch country currencies to match with country stats
    let countryCurrencies = [];
    try {
      countryCurrencies = await CountryCurrency.find({ isActive: { $ne: false } });
    } catch (error) {
      console.error('Error fetching country currencies:', error);
    }

    // Create maps for quick lookup: country code, country name -> currency info
    const countryCurrencyMapByName = {};
    const countryCurrencyMapByCode = {};
    
    countryCurrencies.forEach(cc => {
      const currencyInfo = {
        currency: cc.currency,
        currencySymbol: cc.currencySymbol,
        countryCode: cc.countryCode
      };
      
      // Store by normalized country name
      const normalizedName = normalizeCountryName(cc.country);
      countryCurrencyMapByName[normalizedName] = currencyInfo;
      // Also store by original country name for exact matches
      countryCurrencyMapByName[cc.country] = currencyInfo;
      
      // Store by country code (most reliable)
      if (cc.countryCode && cc.countryCode !== 'XX') {
        countryCurrencyMapByCode[cc.countryCode.toUpperCase()] = currencyInfo;
      }
    });

    // Add currency information to country stats with improved matching
    Object.keys(countryStats).forEach(country => {
      const countryStat = countryStats[country];
      let currencyInfo = null;
      
      // Priority 1: Match by country code (most reliable)
      if (countryStat.countryCode && countryStat.countryCode !== 'XX') {
        currencyInfo = countryCurrencyMapByCode[countryStat.countryCode.toUpperCase()];
      }
      
      // Priority 2: Match by normalized country name
      if (!currencyInfo) {
        const normalizedName = normalizeCountryName(country);
        currencyInfo = countryCurrencyMapByName[normalizedName] || countryCurrencyMapByName[country];
      }
      
      if (currencyInfo) {
        // Use currency from database (admin configured)
        countryStat.currency = currencyInfo.currency;
        countryStat.currencySymbol = currencyInfo.currencySymbol;
        // Update country code if we have it from currency data
        if (countryStat.countryCode === 'XX' && currencyInfo.countryCode) {
          countryStat.countryCode = currencyInfo.countryCode;
        }
      } else {
        // Priority 3: Fallback to country-to-currency mapping if not in database
        const fallbackCurrency = getCurrencyForCountry(country, countryStat.countryCode);
        countryStat.currency = fallbackCurrency.currency;
        countryStat.currencySymbol = fallbackCurrency.currencySymbol;
        
        // If we got a country code from the fallback, update it
        if (countryStat.countryCode === 'XX' && fallbackCurrency.countryCode) {
          countryStat.countryCode = fallbackCurrency.countryCode;
        }
        
        // Debug log for currency assignment
        console.log(`[CURRENCY MATCH] Using fallback: ${country}, Code: ${countryStat.countryCode}, Currency: ${countryStat.currency}, Symbol: ${countryStat.currencySymbol}`);
      }
      
      // Safety check: Ensure currency is always set
      if (!countryStat.currency) {
        const fallback = getCurrencyForCountry(country, countryStat.countryCode);
        countryStat.currency = fallback.currency;
        countryStat.currencySymbol = fallback.currencySymbol;
        console.log(`[CURRENCY MATCH] Safety fallback applied: ${country} -> ${countryStat.currency}`);
      }
      
      // Additional debug for Singapore specifically
      if (country && (country.toUpperCase().includes('SINGAPORE') || countryStat.countryCode === 'SG')) {
        console.log(`[SINGAPORE DEBUG] Country: ${country}, Code: ${countryStat.countryCode}, Currency: ${countryStat.currency}, Symbol: ${countryStat.currencySymbol}`);
      }
    });

    // Convert to array and sort by views (primary) then revenue (secondary)
    const countryStatsArray = Object.values(countryStats)
      .map(country => {
        // Ensure currency and currencySymbol are always present
        if (!country.currency || !country.currencySymbol) {
          const fallback = getCurrencyForCountry(country.country, country.countryCode);
          country.currency = country.currency || fallback.currency;
          country.currencySymbol = country.currencySymbol || fallback.currencySymbol;
          console.log(`[CURRENCY FIX] ${country.country} (${country.countryCode}): ${country.currency} (${country.currencySymbol})`);
        }
        return country;
      })
      .sort((a, b) => {
        // Sort by total engagement: views + orders, then by revenue
        const aEngagement = a.views + a.orders;
        const bEngagement = b.views + b.orders;
        if (bEngagement !== aEngagement) {
          return bEngagement - aEngagement;
        }
        return b.revenue - a.revenue;
      });
    
    // Log final country stats with currency info
    console.log('Country stats with currency:', countryStatsArray.map(c => ({
      country: c.country,
      countryCode: c.countryCode,
      currency: c.currency,
      currencySymbol: c.currencySymbol,
      revenue: c.revenue
    })));

    // Visitors per period (sum of daily totals)
    const visitorsSince = (start) => allAnalytics
      .filter(a => !start || (a.date && new Date(a.date) >= start))
      .reduce((sum, a) => sum + (a.totalVisitors || 0), 0);

    res.json({
      today: {
        visitors: todayAnalytics?.totalVisitors || 0,
        orders: todayOrders.length,
        revenue: todayRevenue,
        onlineRevenue: todayOnlineRevenue,
        codRevenue: todayCodRevenue
      },
      last7Days: {
        visitors: visitorsSince(last7Days),
        orders: last7DaysOrders.length,
        revenue: last7DaysRevenue,
        onlineRevenue: last7DaysOnlineRevenue,
        codRevenue: last7DaysCodRevenue
      },
      last30Days: {
        visitors: visitorsSince(last30Days),
        orders: last30DaysOrders.length,
        revenue: last30DaysRevenue,
        onlineRevenue: last30DaysOnlineRevenue,
        codRevenue: last30DaysCodRevenue
      },
      allTime: {
        visitors: visitorsSince(null),
        orders: allOrders.length,
        revenue: allRevenue,
        onlineRevenue: allOnlineRevenue,
        codRevenue: allCodRevenue
      },
      countries: countryStatsArray || []
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Test endpoint to check IP detection (for debugging - no auth required)
// Record that a logged-in user opened the checkout page (with a cart snapshot)
const CheckoutVisit = require('../models/CheckoutVisit');
const Cart = require('../models/Cart');
const CHECKOUT_SESSION_MS = 30 * 60 * 1000;

router.post('/track-checkout', auth, async (req, res) => {
  try {
    const now = new Date();
    const cart = await Cart.findOne({ user: req.user._id }).populate('items.product', 'name').lean();
    const items = (cart && cart.items) || [];
    const snapshot = {
      itemsCount: items.reduce((n, i) => n + (Number(i.quantity) || 0), 0),
      cartTotal: Number(cart && cart.total) || items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0),
      productNames: [...new Set(items.map(i => i.product && i.product.name).filter(Boolean))].slice(0, 10)
    };

    // Same user within 30 minutes -> same checkout session
    const recent = await CheckoutVisit.findOne({
      user: req.user._id,
      lastAt: { $gte: new Date(now.getTime() - CHECKOUT_SESSION_MS) }
    }).sort({ lastAt: -1 });

    if (recent) {
      recent.lastAt = now;
      recent.views += 1;
      Object.assign(recent, snapshot);
      await recent.save();
      return res.json({ success: true, session: recent._id, new: false });
    }

    const ip = getClientIp(req);
    let geo = lookupGeo(ip);
    if (geo.countryCode === 'LOC' || geo.countryCode === 'XX') {
      // Local/unknown IP: fall back to the user's last located login, then the browser's country hint
      const last = req.user.lastLogin;
      const hint = String(req.body.clientCountryCode || '').toUpperCase();
      if (last && last.countryCode && !['LOC', 'XX'].includes(last.countryCode)) {
        geo = { country: last.country, countryCode: last.countryCode, region: last.region || '', regionName: last.regionName || '', city: last.city || '' };
      } else if (/^[A-Z]{2}$/.test(hint)) {
        let name = hint;
        try { name = regionNames.of(hint) || hint; } catch (e) { /* keep code */ }
        geo = { country: name, countryCode: hint, region: '', regionName: '', city: '' };
      }
    }
    const visit = await CheckoutVisit.create({
      user: req.user._id,
      email: req.user.email,
      name: req.user.name,
      firstAt: now,
      lastAt: now,
      ip,
      userAgent: req.get('user-agent') || '',
      country: geo.country,
      countryCode: geo.countryCode,
      region: geo.region,
      regionName: geo.regionName,
      city: geo.city,
      ...snapshot
    });
    res.json({ success: true, session: visit._id, new: true });
  } catch (error) {
    console.error('Track checkout error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Recent sign-ups and logins with IP location, for the dashboard (Admin only)
router.get('/user-activity', auth, admin, async (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const SIGNUP_METHODS = ['register', 'google_signup'];
    const realUsers = { role: { $ne: 'admin' }, email: { $not: /@demo\.com$/i } };

    const DAY = 86400000;
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const d7 = new Date(today.getTime() - 7 * DAY);
    const d30 = new Date(today.getTime() - 30 * DAY);

    const toEntry = (e) => (e ? {
      at: e.at,
      method: e.method,
      country: e.country || '',
      countryCode: e.countryCode || '',
      regionName: e.regionName || e.region || '',
      city: e.city || '',
      device: describeUserAgent(e.userAgent).label
    } : null);

    // Newest accounts + where they signed up
    const newest = await User.find(realUsers)
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('name email googleId createdAt loginHistory')
      .lean();
    const signups = newest.map(u => {
      const history = u.loginHistory || [];
      const signupEntry = history.find(l => SIGNUP_METHODS.includes(l.method));
      return {
        userId: String(u._id),
        name: u.name,
        email: u.email,
        joinedAt: u.createdAt,
        method: signupEntry ? (signupEntry.method === 'google_signup' ? 'google' : 'email') : (u.googleId ? 'google' : 'email'),
        location: toEntry(signupEntry),
        logins: history.filter(l => !SIGNUP_METHODS.includes(l.method)).length
      };
    });

    // Latest logins across all users
    const loginRows = await User.aggregate([
      { $match: { ...realUsers, 'loginHistory.0': { $exists: true } } },
      { $unwind: '$loginHistory' },
      { $match: { 'loginHistory.method': { $nin: SIGNUP_METHODS } } },
      { $sort: { 'loginHistory.at': -1 } },
      { $limit: limit },
      { $project: { name: 1, email: 1, entry: '$loginHistory' } }
    ]);
    const logins = loginRows.map(r => ({
      userId: String(r._id),
      name: r.name,
      email: r.email,
      ...toEntry(r.entry)
    }));

    // Counts
    const [signupsToday, signups7d, signups30d, totalUsers, usersWithoutLocation] = await Promise.all([
      User.countDocuments({ ...realUsers, createdAt: { $gte: today } }),
      User.countDocuments({ ...realUsers, createdAt: { $gte: d7 } }),
      User.countDocuments({ ...realUsers, createdAt: { $gte: d30 } }),
      User.countDocuments(realUsers),
      User.countDocuments({ ...realUsers, $or: [{ loginHistory: { $exists: false } }, { loginHistory: { $size: 0 } }] })
    ]);
    const loginCounts = await User.aggregate([
      { $match: { ...realUsers, 'loginHistory.0': { $exists: true } } },
      { $unwind: '$loginHistory' },
      { $match: { 'loginHistory.method': { $nin: SIGNUP_METHODS }, 'loginHistory.at': { $gte: d7 } } },
      {
        $group: {
          _id: null,
          logins7d: { $sum: 1 },
          loginsToday: { $sum: { $cond: [{ $gte: ['$loginHistory.at', today] }, 1, 0] } },
          users7d: { $addToSet: '$_id' }
        }
      }
    ]);
    const lc = loginCounts[0] || { logins7d: 0, loginsToday: 0, users7d: [] };

    // Combined feed of sign-up and login events, newest first
    const events = [
      ...signups.map(s => ({
        type: 'signup',
        at: s.joinedAt,
        userId: s.userId,
        name: s.name,
        email: s.email,
        method: s.method,
        city: s.location?.city || '',
        regionName: s.location?.regionName || '',
        country: s.location?.country || '',
        countryCode: s.location?.countryCode || '',
        device: s.location?.device || '',
        located: !!s.location
      })),
      ...logins.map(l => ({
        type: 'login',
        at: l.at,
        userId: l.userId,
        name: l.name,
        email: l.email,
        method: l.method === 'google' ? 'google' : 'email',
        city: l.city,
        regionName: l.regionName,
        country: l.country,
        countryCode: l.countryCode,
        device: l.device,
        located: true
      }))
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);

    res.json({
      signups,
      logins,
      events,
      counts: {
        signupsToday, signups7d, signups30d, totalUsers, usersWithoutLocation,
        loginsToday: lc.loginsToday,
        logins7d: lc.logins7d,
        uniqueLoggedIn7d: lc.users7d.length
      }
    });
  } catch (error) {
    console.error('User activity error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Country drill-down: visitors by state/city, signed-in visitors, logins, orders by state (Admin only)
router.get('/country/:code', auth, admin, async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase();
    const period = ['today', '7d', '30d', 'all'].includes(req.query.period) ? req.query.period : 'all';

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const days = { today: 0, '7d': 7, '30d': 30 }[period];
    const since = period === 'all' ? null : new Date(today.getTime() - days * 86400000);

    const analyticsDocs = await Analytics.find(since ? { date: { $gte: since } } : {})
      .select('visitors date')
      .lean();

    const countryName = regionNames.of(code.length === 2 ? code : 'ZZ') || code;
    const matchesCountry = (v) =>
      (v.countryCode || '').toUpperCase() === code ||
      (!v.countryCode && v.country && normalizeCountryName(v.country) === normalizeCountryName(countryName));

    // ---- Visits ----
    const visits = [];
    analyticsDocs.forEach(doc => (doc.visitors || []).forEach(v => {
      if (!matchesCountry(v)) return;
      const t = v.timestamp ? new Date(v.timestamp) : doc.date;
      if (since && t < since) return;
      visits.push({ ...v, timestamp: t });
    }));

    const regions = {};
    const ips = new Set();
    const signedIn = {};
    visits.forEach(v => {
      if (v.ip) ips.add(v.ip);
      const key = v.regionName || v.region || '';
      if (!regions[key]) regions[key] = { region: v.region || '', regionName: key || 'Unknown', visits: 0, ips: new Set(), cities: {} };
      const r = regions[key];
      r.visits++;
      if (v.ip) r.ips.add(v.ip);
      const city = v.city || 'Unknown';
      r.cities[city] = (r.cities[city] || 0) + 1;

      if (v.user) {
        const id = String(v.user);
        if (!signedIn[id]) signedIn[id] = { userId: id, email: v.email || '', visits: 0, lastSeen: null, regionName: '', city: '' };
        const s = signedIn[id];
        s.visits++;
        if (!s.lastSeen || v.timestamp > s.lastSeen) {
          s.lastSeen = v.timestamp;
          s.regionName = v.regionName || '';
          s.city = v.city || '';
          s.email = v.email || s.email;
        }
      }
    });

    const regionList = Object.values(regions)
      .map(r => ({
        region: r.region,
        regionName: r.regionName,
        visits: r.visits,
        uniqueVisitors: r.ips.size,
        cities: Object.entries(r.cities)
          .map(([city, count]) => ({ city, visits: count }))
          .sort((a, b) => b.visits - a.visits)
      }))
      .sort((a, b) => (a.regionName === 'Unknown') - (b.regionName === 'Unknown') || b.visits - a.visits);

    // Attach names to signed-in visitors
    const signedInIds = Object.keys(signedIn);
    if (signedInIds.length) {
      const users = await User.find({ _id: { $in: signedInIds } }).select('name email').lean();
      users.forEach(u => {
        const s = signedIn[String(u._id)];
        if (s) { s.name = u.name; s.email = u.email || s.email; }
      });
    }

    // ---- Logins from this country ----
    const loginUsers = await User.find({ 'loginHistory.countryCode': code })
      .select('name email loginHistory lastLogin')
      .lean();
    const logins = [];
    loginUsers.forEach(u => {
      const entries = (u.loginHistory || []).filter(l =>
        (l.countryCode || '').toUpperCase() === code && (!since || new Date(l.at) >= since));
      if (!entries.length) return;
      const latest = entries[0];
      logins.push({
        userId: String(u._id),
        name: u.name,
        email: u.email,
        count: entries.length,
        lastAt: latest.at,
        method: latest.method,
        regionName: latest.regionName || latest.region || '',
        city: latest.city || '',
        device: describeUserAgent(latest.userAgent).label
      });
    });
    logins.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));

    // ---- Orders by shipping state ----
    const orderQuery = since ? { createdAt: { $gte: since } } : {};
    const orders = await Order.find(orderQuery).select('shippingAddress totalAmount orderStatus').lean();
    const ordersByState = {};
    let orderCount = 0;
    orders.forEach(o => {
      const a = o.shippingAddress || {};
      const oc = a.country || (a.state && code === 'IN' ? 'India' : '');
      if (!oc || normalizeCountryName(oc) !== normalizeCountryName(countryName)) return;
      orderCount++;
      const st = (a.state || 'Unknown').trim();
      ordersByState[st] = ordersByState[st] || { state: st, orders: 0, cities: {} };
      ordersByState[st].orders++;
      const city = (a.townCity || a.city || '').trim();
      if (city) ordersByState[st].cities[city] = (ordersByState[st].cities[city] || 0) + 1;
    });
    const orderStates = Object.values(ordersByState)
      .map(s => ({
        state: s.state,
        orders: s.orders,
        topCities: Object.entries(s.cities).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([city, n]) => ({ city, orders: n }))
      }))
      .sort((a, b) => b.orders - a.orders);

    // ---- Members: who signed up / logged in from this country ----
    // A user belongs to this country if a login/sign-up was located here (IP),
    // otherwise if they have an order shipped here (for accounts created before location tracking).
    const SIGNUP_METHODS = ['register', 'google_signup'];
    const inPeriod = (d) => !since || (d && new Date(d) >= since);
    const placeOf = (e) => (e ? [e.city, e.regionName || e.region].filter(Boolean).join(', ') : '');

    const allOrdersForUsers = await Order.find({}).select('user shippingAddress createdAt').lean();
    const shippedHere = {}; // userId -> { orders, ordersInPeriod, lastOrderAt, place }
    allOrdersForUsers.forEach(o => {
      if (!o.user) return;
      const a = o.shippingAddress || {};
      const oc = a.country || (a.state && code === 'IN' ? 'India' : '');
      if (!oc || normalizeCountryName(oc) !== normalizeCountryName(countryName)) return;
      const id = String(o.user);
      const s = shippedHere[id] || (shippedHere[id] = { orders: 0, ordersInPeriod: 0, lastOrderAt: null, place: '' });
      s.orders++;
      if (inPeriod(o.createdAt)) s.ordersInPeriod++;
      if (!s.lastOrderAt || o.createdAt > s.lastOrderAt) {
        s.lastOrderAt = o.createdAt;
        s.city = (a.townCity || a.city || '').trim();
        s.state = (a.state || '').trim();
        s.place = [s.city, s.state].filter(Boolean).join(', ');
      }
    });

    // Also include anyone seen browsing here while logged in (covers accounts that
    // logged in before login tracking existed and have no orders)
    const candidateUsers = await User.find({
      $or: [
        { 'loginHistory.countryCode': code },
        { _id: { $in: Object.keys(shippedHere) } },
        { _id: { $in: signedInIds } }
      ]
    }).select('name email googleId createdAt loginHistory').lean();

    const members = [];
    candidateUsers.forEach(u => {
      const id = String(u._id);
      const history = u.loginHistory || [];               // newest first
      const here = history.filter(l => (l.countryCode || '').toUpperCase() === code);
      const signupEntry = history.find(l => SIGNUP_METHODS.includes(l.method));
      const signupHere = signupEntry && (signupEntry.countryCode || '').toUpperCase() === code ? signupEntry : null;
      const loginsHere = here.filter(l => !SIGNUP_METHODS.includes(l.method));
      const loginsInPeriod = loginsHere.filter(l => inPeriod(l.at));
      const lastLogin = loginsHere[0] || null;
      const ship = shippedHere[id];
      const seen = signedIn[id]; // signed-in visits from this country in the period
      const source = here.length ? 'ip' : ship ? 'shipping' : 'visit';

      // If they have IP locations but none here, they belong to another country
      if (!here.length && history.some(l => l.countryCode) && !ship && !seen) return;

      const joinedInPeriod = inPeriod(u.createdAt);
      const activeInPeriod = joinedInPeriod || loginsInPeriod.length > 0 || !!seen ||
        (ship && ship.ordersInPeriod > 0) || !since;
      if (!activeInPeriod) return;

      members.push({
        userId: id,
        name: u.name,
        email: u.email,
        joinedAt: u.createdAt,
        isNew: joinedInPeriod,
        signupMethod: signupEntry ? (signupEntry.method === 'google_signup' ? 'google' : 'email') : (u.googleId ? 'google' : 'email'),
        signupPlace: signupHere ? placeOf(signupHere) : '',
        signupDevice: signupHere ? describeUserAgent(signupHere.userAgent).label : '',
        lastLoginAt: lastLogin ? lastLogin.at : null,
        lastLoginMethod: lastLogin ? lastLogin.method : null,
        lastLoginPlace: lastLogin ? placeOf(lastLogin) : '',
        lastLoginDevice: lastLogin ? describeUserAgent(lastLogin.userAgent).label : '',
        loginsInPeriod: loginsInPeriod.length,
        signedInVisits: seen ? seen.visits : 0,
        lastSignedInVisitAt: seen ? seen.lastSeen : null,
        orders: ship ? ship.orders : 0,
        shippingPlace: ship ? ship.place : '',
        source
      });
    });
    members.sort((a, b) =>
      new Date(Math.max(new Date(b.lastLoginAt || 0), new Date(b.joinedAt || 0))) -
      new Date(Math.max(new Date(a.lastLoginAt || 0), new Date(a.joinedAt || 0))));

    // ---- Event log: every sign-up and login from this country, newest first ----
    const events = [];
    candidateUsers.forEach(u => {
      const history = u.loginHistory || [];
      let hasSignupEntry = false;
      history.forEach(l => {
        const isSignup = SIGNUP_METHODS.includes(l.method);
        if (isSignup) hasSignupEntry = true;
        if ((l.countryCode || '').toUpperCase() !== code || !inPeriod(l.at)) return;
        events.push({
          type: isSignup ? 'signup' : 'login',
          at: l.at,
          userId: String(u._id),
          name: u.name,
          email: u.email,
          method: l.method === 'google' || l.method === 'google_signup' ? 'google' : 'email',
          city: l.city || '',
          regionName: l.regionName || l.region || '',
          country: l.country || '',
          device: describeUserAgent(l.userAgent).label,
          source: 'ip'
        });
      });
      // Accounts created before tracking: still list the sign-up (location from shipping address, if any)
      const ship = shippedHere[String(u._id)];
      if (!hasSignupEntry && ship && inPeriod(u.createdAt)) {
        const shipCity = ship.city;
        const shipState = ship.state;
        events.push({
          type: 'signup',
          at: u.createdAt,
          userId: String(u._id),
          name: u.name,
          email: u.email,
          method: u.googleId ? 'google' : 'email',
          city: shipCity || '',
          regionName: shipState || '',
          country: countryName,
          device: '',
          source: 'shipping'
        });
      }
    });
    events.sort((a, b) => new Date(b.at) - new Date(a.at));

    // ---- Checkout: who reached the checkout page, and did they order? ----
    const ORDER_WINDOW_MS = 24 * 60 * 60 * 1000;
    const checkoutDocs = await CheckoutVisit.find({
      countryCode: code,
      ...(since ? { firstAt: { $gte: since } } : {})
    }).sort({ firstAt: -1 }).limit(500).lean();

    const checkoutUserIds = [...new Set(checkoutDocs.map(c => String(c.user)))];
    const earliest = checkoutDocs.length ? new Date(Math.min(...checkoutDocs.map(c => new Date(c.firstAt)))) : null;
    const userOrders = checkoutUserIds.length
      ? await Order.find({ user: { $in: checkoutUserIds }, createdAt: { $gte: new Date(earliest.getTime() - 60000) } })
        .select('user createdAt totalAmount paymentMethod paymentStatus orderStatus').sort({ createdAt: 1 }).lean()
      : [];
    const usedOrders = new Set();
    const nowMs = Date.now();

    // Oldest sessions first so each order is matched to the session that led to it
    const checkouts = [...checkoutDocs].reverse().map(c => {
      const start = new Date(c.firstAt).getTime() - 60000;
      const end = new Date(c.lastAt || c.firstAt).getTime() + ORDER_WINDOW_MS;
      const order = userOrders.find(o =>
        String(o.user) === String(c.user) && !usedOrders.has(String(o._id)) &&
        new Date(o.createdAt).getTime() >= start && new Date(o.createdAt).getTime() <= end);
      if (order) usedOrders.add(String(order._id));
      const inProgress = !order && nowMs - new Date(c.lastAt || c.firstAt).getTime() < CHECKOUT_SESSION_MS;
      return {
        id: String(c._id),
        at: c.firstAt,
        lastAt: c.lastAt,
        views: c.views || 1,
        userId: String(c.user),
        name: c.name,
        email: c.email,
        city: c.city || '',
        regionName: c.regionName || c.region || '',
        device: describeUserAgent(c.userAgent).label,
        itemsCount: c.itemsCount || 0,
        cartTotal: c.cartTotal || 0,
        productNames: c.productNames || [],
        status: order ? 'ordered' : inProgress ? 'in_progress' : 'abandoned',
        orderAt: order ? order.createdAt : null,
        orderAmount: order ? order.totalAmount : null,
        orderId: order ? String(order._id) : null,
        paymentMethod: order ? order.paymentMethod : null
      };
    }).reverse();

    const checkoutStats = {
      sessions: checkouts.length,
      users: checkoutUserIds.length,
      ordered: checkouts.filter(c => c.status === 'ordered').length,
      abandoned: checkouts.filter(c => c.status === 'abandoned').length,
      inProgress: checkouts.filter(c => c.status === 'in_progress').length,
      abandonedValue: checkouts.filter(c => c.status === 'abandoned').reduce((s, c) => s + (c.cartTotal || 0), 0)
    };

    const usersWithoutLocation = await User.countDocuments({
      role: { $ne: 'admin' },
      $or: [{ loginHistory: { $exists: false } }, { loginHistory: { $size: 0 } }]
    });

    // ---- Recent visits ----
    const recentVisits = visits
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 500)
      .map(v => ({
        at: v.timestamp,
        page: v.page || '',
        regionName: v.regionName || v.region || '',
        city: v.city || '',
        email: v.email || '',
        device: describeUserAgent(v.userAgent).label
      }));

    res.json({
      country: countryName,
      countryCode: code,
      period,
      totals: {
        visits: visits.length,
        uniqueVisitors: ips.size,
        signedInVisitors: signedInIds.length,
        logins: logins.length,
        orders: orderCount,
        withRegion: visits.filter(v => v.regionName || v.region).length,
        newSignups: members.filter(m => m.isNew).length,
        loggedIn: members.filter(m => m.loginsInPeriod > 0 || m.signedInVisits > 0).length,
        members: members.length,
        usersWithoutLocation,
        signupEvents: events.filter(e => e.type === 'signup').length,
        loginEvents: events.filter(e => e.type === 'login').length
      },
      members,
      events: events.slice(0, 500),
      checkoutStats,
      checkouts,
      regions: regionList,
      signedInVisitors: Object.values(signedIn).sort((a, b) => new Date(b.lastSeen) - new Date(a.lastSeen)),
      logins,
      orderStates,
      recentVisits
    });
  } catch (error) {
    console.error('Country drill-down error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/test-ip', async (req, res) => {
  try {
    // Get IP using same logic as track-visitor
    let ip = null;
    
    if (req.headers['x-forwarded-for']) {
      const forwardedIPs = req.headers['x-forwarded-for'].split(',').map(ip => ip.trim());
      for (const forwardedIP of forwardedIPs) {
        if (!isPrivateIP(forwardedIP)) {
          ip = forwardedIP;
          break;
        }
      }
      if (!ip && forwardedIPs.length > 0) {
        ip = forwardedIPs[0];
      }
    }
    
    if (!ip || isPrivateIP(ip)) {
      ip = req.headers['x-real-ip'] || 
           req.headers['cf-connecting-ip'] ||
           req.headers['x-client-ip'] ||
           req.headers['true-client-ip'] ||
           null;
    }
    
    if (!ip || isPrivateIP(ip)) {
      ip = req.ip;
    }
    
    if (!ip || isPrivateIP(ip)) {
      ip = req.connection?.remoteAddress || 
           req.socket?.remoteAddress ||
           'unknown';
    }
    
    if (ip && ip.startsWith('::ffff:')) {
      ip = ip.replace('::ffff:', '');
    }
    
    if (ip && ip.includes(':') && !ip.includes('::')) {
      const parts = ip.split(':');
      ip = parts[0];
    }
    
    // Try to get country
    const countryData = await getCountryFromIP(ip);
    
    res.json({
      ip: ip,
      isPrivate: isPrivateIP(ip),
      country: countryData,
      headers: {
        'x-forwarded-for': req.headers['x-forwarded-for'],
        'x-real-ip': req.headers['x-real-ip'],
        'cf-connecting-ip': req.headers['cf-connecting-ip'],
        'x-client-ip': req.headers['x-client-ip'],
        'true-client-ip': req.headers['true-client-ip'],
        'req.ip': req.ip,
        'connection.remoteAddress': req.connection?.remoteAddress
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message, stack: error.stack });
  }
});

module.exports = router;


