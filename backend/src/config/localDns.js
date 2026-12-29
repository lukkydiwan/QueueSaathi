import { setServers, setDefaultResultOrder } from 'node:dns';
import { isProduction } from './env.js';

// Some home networks block the SRV lookups that mongodb+srv:// needs, so local runs use
// Google DNS. Production always uses the platform's own resolver.
if (!isProduction() && process.env.MONGO_URI?.startsWith('mongodb+srv://')) {
  setServers(['8.8.8.8', '8.8.4.4']);
  setDefaultResultOrder('ipv4first');
}
