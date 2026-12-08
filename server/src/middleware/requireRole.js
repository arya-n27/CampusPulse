/**
 * Express middleware enforcing that req.user.role matches one of the permitted roles.
 * Never trusts role information supplied by the client.
 *
 * @param {...(string|string[])} allowedRoles
 */
export default function requireRole(...allowedRoles) {
  const roles = allowedRoles.flat().filter(Boolean);

  return function roleGuard(req, res, next) {
    if (!req.user || !req.user.role) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Verified user profile is required.',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You do not have permission to access this resource.',
        requiredRoles: roles,
        currentRole: req.user.role,
      });
    }

    return next();
  };
}
