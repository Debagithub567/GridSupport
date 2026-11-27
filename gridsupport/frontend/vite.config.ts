import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// The public devnet RPC rejects browser preflights from some local origins.
// Local dev/preview can relay to this fixed endpoint; links never supply an RPC URL.
const rpcProxy = {'/solana-rpc': {target: 'https://api.devnet.solana.com', changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/solana-rpc/, '') || '/'}};
export default defineConfig({plugins:[react()], server:{proxy:rpcProxy}, preview:{proxy:rpcProxy}});
