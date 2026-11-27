/// <reference types="vite/client" />
import {clusterApiUrl, PublicKey} from '@solana/web3.js';
import idl from './gridsupport.json';

export type GridCluster = 'localnet' | 'devnet';

const runtimeEnv = (import.meta.env ?? {}) as ImportMetaEnv;
const requestedCluster = runtimeEnv.VITE_SOLANA_CLUSTER || 'localnet';
if (requestedCluster !== 'localnet' && requestedCluster !== 'devnet') {
  throw new Error('VITE_SOLANA_CLUSTER must be localnet or devnet.');
}

export const cluster: GridCluster = requestedCluster;
export const demoEnabled = runtimeEnv.VITE_ENABLE_DEMO === 'true';
const rpcOverride = runtimeEnv.VITE_SOLANA_RPC_URL?.trim();
const publicDevnet = clusterApiUrl('devnet');
// Explicit public-devnet fallback also needs the local relay for browser CORS.
// Custom RPC endpoints retain their existing override behavior.
const useLocalProxy = cluster === 'devnet' && typeof window !== 'undefined' &&
  (runtimeEnv.DEV || runtimeEnv.VITE_USE_RPC_PROXY === 'true') &&
  (!rpcOverride || rpcOverride.replace(/\/$/, '') === publicDevnet);
export const endpoint = useLocalProxy ? new URL('/solana-rpc', window.location.origin).href :
  rpcOverride || (cluster === 'localnet' ? 'http://127.0.0.1:8899' : publicDevnet);
export const programId = new PublicKey(idl.address);
