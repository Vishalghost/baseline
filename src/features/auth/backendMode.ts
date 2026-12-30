/** True when the build talks to the real backend (docs/backend.md, "Switch-over plan"). Anything else is the demo mock. */
export const isGen3 = () => import.meta.env.VITE_BACKEND === 'gen3';

/** Loaded on demand, so a demo build never runs the backend SDK. */
export const loadGen3 = () => import('../../lib/gen3Api');
