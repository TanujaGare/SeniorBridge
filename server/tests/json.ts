/**
 * Raw HTTP response bodies in the integration tests. They are dynamic JSON
 * asserted field by field (including error bodies), so the body itself is
 * loose; array callbacks are annotated with the real contract types from
 * client/src/lib/types.ts.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- intentionally loose, see above
export type Json = any;
