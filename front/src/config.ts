import { sepolia, mainnet, foundry, type Chain } from 'viem/chains';
import type { Address } from 'viem';

export const SUPPORTED_CHAINS: Record<number, Chain> = {
  11155111: sepolia,
  31337: foundry,
  1: mainnet,
};

export const CHAIN_NAMES: Record<number, string> = {
  11155111: 'Sepolia',
  31337: 'Anvil Local',
  1: 'Ethereum',
};

export const TARGET_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 11155111);

// 部署地址（OS3Token / TokenBank）
export const CONTRACT_ADDRESSES: Record<number, { token: Address; bank: Address }> = {
  11155111: {
    token: '0x4808aC048cC4181c91f259384BF482CA3aA5566b',
    bank: '0x9fCDc04Aa7c162289437609b1887bEe904347858',
  },
  31337: {
    token: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
    bank: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
  },
};

export const SEPOLIA_HEX_CHAIN_ID = '0xaa36a7';
