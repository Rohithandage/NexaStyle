const User = require('../models/User');
const { getClientIp, lookupGeo } = require('./geo');

const MAX_LOGIN_HISTORY = 20;

// Save where a user logged in from. Never throws - login must not fail because of this.
async function recordLogin(userId, req, method) {
  try {
    const ip = getClientIp(req);
    const geo = lookupGeo(ip);
    const entry = {
      at: new Date(),
      method,
      ip,
      country: geo.country,
      countryCode: geo.countryCode,
      region: geo.region,
      regionName: geo.regionName,
      city: geo.city,
      userAgent: (req.get && req.get('user-agent')) || ''
    };
    await User.updateOne(
      { _id: userId },
      {
        $set: { lastLogin: entry },
        $push: { loginHistory: { $each: [entry], $position: 0, $slice: MAX_LOGIN_HISTORY } }
      }
    );
  } catch (err) {
    console.error('recordLogin failed:', err.message);
  }
}

module.exports = recordLogin;
