import {defineConfig, loadEnv} from 'vite';
import react from '@vitejs/plugin-react';

// Only the Vite server reads this URL. Never embed RPC credentials in the bundle.
export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (env.VITE_SOLANA_RPC_URL) throw new Error('Move VITE_SOLANA_RPC_URL to server-only SOLANA_RPC_URL.');
  const target = env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
  const rpcProxy = {'/solana-rpc': {target, changeOrigin: true, ws: true,
    rewrite: () => '',
  }};
  return {plugins: [react()], server: {proxy: rpcProxy}, preview: {proxy: rpcProxy}};
});
