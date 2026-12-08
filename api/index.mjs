// Vercel function: forwards every /api/* request to the bundled Express app (built by `npm run build`)
import bundle from '../dist-server/app.cjs';

export default bundle.default ?? bundle;
