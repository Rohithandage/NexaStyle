const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true
  },
  password: {
    type: String,
    select: false
  },
  googleId: {
    type: String
  },
  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user'
  },
  avatar: {
    type: String
  },
  // Where the user last logged in from (IP geolocation), newest first in loginHistory
  lastLogin: {
    at: Date,
    method: String,
    ip: String,
    country: String,
    countryCode: String,
    region: String,
    regionName: String,
    city: String,
    userAgent: String
  },
  loginHistory: [{
    _id: false,
    at: Date,
    method: String,
    ip: String,
    country: String,
    countryCode: String,
    region: String,
    regionName: String,
    city: String,
    userAgent: String
  }],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);


