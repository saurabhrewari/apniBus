const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { sendError, sendSuccess } = require('../utils/apiResponse');
const { signToken } = require('../utils/token');
const { recordAudit } = require('../utils/audit');

const router = express.Router();
const MAX_FAILED_LOGINS = 5;
const LOCK_TIME_MS = 1000 * 60 * 15;

function publicUser(user) {
    return {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        driverId: user.driverId,
        isActive: user.isActive
    };
}

function validatePassword(password) {
    const value = String(password || '');
    const errors = [];

    if (value.length < 8) {
        errors.push('Password must be at least 8 characters');
    }
    if (!/[A-Za-z]/.test(value)) {
        errors.push('Password must include a letter');
    }
    if (!/[0-9]/.test(value)) {
        errors.push('Password must include a number');
    }

    return errors;
}

router.post('/register', optionalAuth, async (req, res) => {
    try {
        const { name, email, password, role = 'passenger', driverId } = req.body;

        if (!name || !email || !password) {
            return sendError(res, 'name, email, and password are required', 400);
        }

        const passwordErrors = validatePassword(password);
        if (passwordErrors.length > 0) {
            return sendError(res, 'Password policy failed', 400, passwordErrors);
        }

        if (!['passenger', 'driver', 'authority'].includes(role)) {
            return sendError(res, 'Invalid user role', 400);
        }

        if (role !== 'passenger') {
            const hasAuthority = await User.exists({ role: 'authority' });
            const isFirstAuthority = role === 'authority' && !hasAuthority;
            const isAuthorizedAuthority = req.user?.role === 'authority';

            if (!isFirstAuthority && !isAuthorizedAuthority) {
                return sendError(
                    res,
                    'Only an authority account can create driver or authority users',
                    403
                );
            }
        }

        const existingUser = await User.findOne({ email: String(email).toLowerCase() });
        if (existingUser) {
            return sendError(res, 'User with this email already exists', 400);
        }

        const salt = await bcrypt.genSalt(12);
        const user = await User.create({
            name,
            email: String(email).toLowerCase(),
            password: await bcrypt.hash(password, salt),
            role,
            driverId
        });

        await recordAudit({
            req,
            actorId: user._id,
            actorRole: user.role,
            action: 'user.register',
            entityType: 'User',
            entityId: user._id,
            entityLabel: user.email,
            metadata: { role: user.role, driverId: user.driverId || null }
        });

        const token = signToken({
            id: user._id,
            email: user.email,
            role: user.role,
            driverId: user.driverId
        });

        return sendSuccess(res, { user: publicUser(user), token }, 'User registered successfully', 201);
    } catch (err) {
        console.error('Register error:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return sendError(res, 'email and password are required', 400);
        }

        const rawIdentifier = String(email).trim();
        const lowerEmail = rawIdentifier.toLowerCase();
        const localId = lowerEmail.endsWith('@apnibus.local')
            ? rawIdentifier.slice(0, -'@apnibus.local'.length)
            : rawIdentifier;

        const user = await User.findOne({
            $or: [
                { email: lowerEmail },
                { driverId: localId },
                { driverId: localId.toUpperCase() }
            ]
        });
        if (!user || !user.isActive) {
            return sendError(res, 'Invalid Credentials', 400);
        }

        if (user.lockedUntil && user.lockedUntil > new Date()) {
            return sendError(res, 'Account is temporarily locked. Try again later.', 423);
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            user.failedLoginAttempts = Number(user.failedLoginAttempts || 0) + 1;
            if (user.failedLoginAttempts >= MAX_FAILED_LOGINS) {
                user.lockedUntil = new Date(Date.now() + LOCK_TIME_MS);
            }
            await user.save();
            return sendError(res, 'Invalid Credentials', 400);
        }

        user.failedLoginAttempts = 0;
        user.lockedUntil = null;
        user.lastLoginAt = new Date();
        await user.save();

        await recordAudit({
            req,
            actorId: user._id,
            actorRole: user.role,
            action: 'user.login',
            entityType: 'User',
            entityId: user._id,
            entityLabel: user.email
        });

        const token = signToken({
            id: user._id,
            email: user.email,
            role: user.role,
            driverId: user.driverId
        });

        return sendSuccess(res, { user: publicUser(user), token }, 'Login Successful');
    } catch (err) {
        console.error('Login error:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.get('/bootstrap-status', async (_req, res) => {
    try {
        const hasAuthority = Boolean(await User.exists({ role: 'authority' }));
        return sendSuccess(
            res,
            {
                hasAuthority,
                canSelfBootstrapAuthority: !hasAuthority
            },
            'Bootstrap status loaded'
        );
    } catch (err) {
        console.error('Bootstrap status error:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.get('/', requireAuth(['authority']), async (_req, res) => {
    try {
        const users = await User.find()
            .select('_id name email role driverId isActive lastLoginAt createdAt')
            .sort({ role: 1, createdAt: -1 });
        return sendSuccess(
            res,
            { users: users.map(publicUser) },
            'Users loaded'
        );
    } catch (err) {
        console.error('List users error:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.post('/reset-password', optionalAuth, async (req, res) => {
    try {
        const rawIdentifier = String(req.body.email || req.body.driverId || '').trim();
        const currentPassword = String(req.body.currentPassword || '');
        const newPassword = String(req.body.newPassword || '');

        if (!rawIdentifier || !newPassword) {
            return sendError(res, 'Account identifier and newPassword are required', 400);
        }

        const passwordErrors = validatePassword(newPassword);
        if (passwordErrors.length > 0) {
            return sendError(res, 'Password policy failed', 400, passwordErrors);
        }

        const normalizedEmail = rawIdentifier.includes('@')
            ? rawIdentifier.toLowerCase()
            : `${rawIdentifier.toLowerCase()}@apnibus.local`;

        const user = await User.findOne({
            $or: [
                { email: normalizedEmail },
                { email: rawIdentifier.toLowerCase() },
                { driverId: rawIdentifier }
            ]
        });

        if (!user) {
            return sendError(res, 'Account not found', 404);
        }

        const isAuthorityAdmin = req.user?.role === 'authority';
        if (!isAuthorityAdmin) {
            if (!currentPassword) {
                return sendError(
                    res,
                    'Current password is required (or ask an Authority administrator to reset your PIN)',
                    403
                );
            }
            const matchesCurrent = await bcrypt.compare(currentPassword, user.password);
            if (!matchesCurrent) {
                return sendError(res, 'Current password is incorrect', 400);
            }
        }

        const salt = await bcrypt.genSalt(12);
        user.password = await bcrypt.hash(newPassword, salt);
        user.failedLoginAttempts = 0;
        user.lockedUntil = null;
        await user.save();

        await recordAudit({
            req,
            actorId: req.user?.id || user._id,
            actorRole: req.user?.role || user.role,
            action: 'user.passwordReset',
            entityType: 'User',
            entityId: user._id,
            entityLabel: user.email
        });

        return sendSuccess(res, { user: publicUser(user) }, 'Password updated successfully');
    } catch (err) {
        console.error('Password reset error:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.get('/me', requireAuth(), async (req, res) => {
    if (!req.user) {
        return sendSuccess(res, { user: null }, 'No active session');
    }

    const user = await User.findById(req.user.id).select('-password');
    return sendSuccess(res, { user: user ? publicUser(user) : null }, 'Current user loaded');
});

module.exports = router;
