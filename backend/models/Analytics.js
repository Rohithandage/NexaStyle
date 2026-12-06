const mongoose = require('mongoose');

const visitorSchema = new mongoose.Schema({
  ip: String,
  userAgent: String,
  page: String,
  country: String,
  countryCode: String,
  region: String,       // subdivision code, e.g. "MH"
  regionName: String,   // e.g. "Maharashtra"
  city: String,
  user: {               // set when the visitor was logged in
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  email: String,
  timestamp: {
    type: Date,
    default: Date.now
  }
});

const analyticsSchema = new mongoose.Schema({
  date: {
    type: Date,
    default: Date.now,
    unique: true
  },
  visitors: [visitorSchema],
  totalVisitors: {
    type: Number,
    default: 0
  },
  totalOrders: {
    type: Number,
    default: 0
  },
  totalRevenue: {
    type: Number,
    default: 0
  }
});

module.exports = mongoose.model('Analytics', analyticsSchema);


