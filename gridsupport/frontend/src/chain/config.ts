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
// Authenticated RPC URLs belong in server-only SOLANA_RPC_URL, never VITE_*.
export const endpoint = cluster === 'devnet' && typeof window !== 'undefined'
  ? new URL('/solana-rpc', window.location.origin).href
  : cluster === 'devnet' ? clusterApiUrl('devnet') : 'http://127.0.0.1:8899';
export const programId = new PublicKey(idl.address);
