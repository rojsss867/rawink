const jwt    = require('jsonwebtoken');
const config = require('../config/env');

/**
 * Signs a login token. The token only identifies the user; role and
 * active-status are always re-read from the database on every request
 * (see middleware/auth.js), so a role change or deactivation takes effect
 * immediately instead of when the token expires.
 */
function signToken(user) {
  return jwt.sign({ id: user.id }, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
}
function verifyToken(token) { return jwt.verify(token, config.jwt.secret); }

module.exports = { signToken, verifyToken };
