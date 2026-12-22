import type { MatchConnections } from '../phase29Contracts';

// WP3 supplies the worker matcher.
export const matchConnections: MatchConnections = () => ({ cites: new Map(), citedBy: new Map(), builtAt: Date.now() });
