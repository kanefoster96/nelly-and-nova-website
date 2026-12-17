/**
 * One on/off switch for marketing + analytics cookies (e.g. a Meta Pixel or
 * analytics added later), shared by the banner and anything that tracks.
 * It's a real cookie rather than localStorage so server code can read it too.
 * Remembering the choice is strictly necessary, so this cookie itself needs
 * no consent. Same name and values as the Kanvas Academy site.
 *
 * Nothing on the site tracks yet. Anything added later must check this
 * cookie (server) or listen for CONSENT_GRANTED_EVENT (client) before it loads.
 */
/**
 * Whether anything on the site tracks (analytics, ads). While false, the
 * consent banner and the footer's Cookie Settings link stay hidden, because
 * the site only uses essential cookies (see the Cookie Policy). Turn it on in
 * the same change that adds tracking, and update the Cookie Policy with it.
 */
export const TRACKING_ENABLED = false;

export const CONSENT_COOKIE_NAME = "mc_consent";
export const CONSENT_GRANTED = "granted";
export const CONSENT_DENIED = "denied";
export const CONSENT_COOKIE_DAYS = 365;

/** Dispatched on `window` the moment a visitor accepts, so tracking can start without a reload. */
export const CONSENT_GRANTED_EVENT = "mc-consent-granted";
