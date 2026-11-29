const { OAuth2Client } = require('google-auth-library');

let cachedClient = null;
let cachedClientId = '';

function getOAuthClient() {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
        const err = new Error('Google authentication is not configured on the server (missing GOOGLE_CLIENT_ID).');
        err.status = 503;
        throw err;
    }
    if (!cachedClient || cachedClientId !== clientId) {
        cachedClient = new OAuth2Client(clientId);
        cachedClientId = clientId;
    }
    return { client: cachedClient, clientId };
}

/**
 * Verify a Google Identity Services ID token on the backend.
 * Checks signature, audience, issuer, expiration, and verified email claim.
 */
async function verifyGoogleIdToken(idToken) {
    if (!idToken || typeof idToken !== 'string') {
        const err = new Error('Google ID token is required.');
        err.status = 400;
        throw err;
    }

    const { client, clientId } = getOAuthClient();

    let payload;
    try {
        const ticket = await client.verifyIdToken({
            idToken: idToken.trim(),
            audience: clientId,
        });
        payload = ticket.getPayload();
    } catch (verifyErr) {
        const err = new Error('Invalid or expired Google authentication token.');
        err.status = 401;
        throw err;
    }

    if (!payload || !payload.sub) {
        const err = new Error('Invalid Google token payload.');
        err.status = 401;
        throw err;
    }

    const validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
    if (!validIssuers.includes(payload.iss)) {
        const err = new Error('Invalid Google token issuer.');
        err.status = 401;
        throw err;
    }

    if (payload.aud !== clientId) {
        const err = new Error('Google token audience mismatch.');
        err.status = 401;
        throw err;
    }

    if (!payload.exp || payload.exp * 1000 <= Date.now()) {
        const err = new Error('Google authentication token has expired.');
        err.status = 401;
        throw err;
    }

    if (!payload.email || payload.email_verified !== true) {
        const err = new Error('Your Google account email must be verified before continuing.');
        err.status = 403;
        throw err;
    }

    const email = payload.email.toLowerCase().trim();
    const rawName = (payload.name || email.split('@')[0] || 'Student').trim();

    return {
        googleId: String(payload.sub),
        email,
        name: rawName.length >= 2 ? rawName.slice(0, 60) : `${rawName} User`,
        avatar: payload.picture ? String(payload.picture).trim() : '',
    };
}

module.exports = {
    verifyGoogleIdToken,
};
