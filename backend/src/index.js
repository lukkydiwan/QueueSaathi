// Vercel entry point. Vercel's Node.js runtime expects the HTTP server as the default export
// and handles listening itself. To run the server on your own machine, see local.js.
import { createServer } from './server.js';

const { server } = createServer();

export default server;
