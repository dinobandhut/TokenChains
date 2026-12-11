import { parseEther } from "ethers";
import { NetworkConfig } from "../types/web3";

export const OWNER_FEE_WALLET = "0x3f48248FFE235a5205d1D781fB6c852c71fc1556";

export function isOwnerWallet(address?: string | null): boolean {
  if (!address) return false;
  return address.trim().toLowerCase() === OWNER_FEE_WALLET.toLowerCase();
}

export const HIMEX_DEFAULT_NETWORK: NetworkConfig = {
  id: "himex-810161",
  name: "HIMEX Smart Chain",
  chainId: 810161,
  domain: "rpchimex.duckdns.org",
  port: 443,
  protocol: "https",
  rpcUrl: "https://rpchimex.duckdns.org/rpc",
  currencyName: "HIMEX",
  currencySymbol: "HMX",
  decimals: 18,
  explorerUrl: "https://explorerhimex.duckdns.org",
  infoUrl: "https://himex.duckdns.org",
  explorerApiUrl: "https://explorerhimex.duckdns.org/api/v1",
  iconUrl:
    "https://gateway.pinata.cloud/ipfs/bafkreibo2rh25mov53dumr4ddpwdseal3sov3gq7f6t7zdojmxv266nhgy",
  creationFeeNative: "5",
  isTataService: true,
};

export const TATASERVICE_DEFAULT_NETWORK = HIMEX_DEFAULT_NETWORK;

export const PRESET_NETWORKS: NetworkConfig[] = [
  HIMEX_DEFAULT_NETWORK,
  {
    id: "ethereum-1",
    name: "Ethereum Mainnet",
    chainId: 1,
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://etherscan.io",
    creationFeeNative: "0.002",
  },
  {
    id: "bsc-56",
    name: "BNB Smart Chain",
    chainId: 56,
    rpcUrl: "https://bsc-rpc.publicnode.com",
    currencyName: "BNB",
    currencySymbol: "BNB",
    decimals: 18,
    explorerUrl: "https://bscscan.com",
    creationFeeNative: "0.01",
  },
  {
    id: "polygon-137",
    name: "Polygon PoS",
    chainId: 137,
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    currencyName: "POL",
    currencySymbol: "POL",
    decimals: 18,
    explorerUrl: "https://polygonscan.com",
    creationFeeNative: "5",
  },
  {
    id: "arbitrum-42161",
    name: "Arbitrum One",
    chainId: 42161,
    rpcUrl: "https://arbitrum-one-rpc.publicnode.com",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://arbiscan.io",
    creationFeeNative: "0.002",
  },
  {
    id: "base-8453",
    name: "Base",
    chainId: 8453,
    rpcUrl: "https://base-rpc.publicnode.com",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://basescan.org",
    creationFeeNative: "0.002",
  },
  {
    id: "optimism-10",
    name: "OP Mainnet",
    chainId: 10,
    rpcUrl: "https://optimism-rpc.publicnode.com",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://optimistic.etherscan.io",
    creationFeeNative: "0.002",
  },
  {
    id: "avalanche-43114",
    name: "Avalanche C-Chain",
    chainId: 43114,
    rpcUrl: "https://avalanche-c-chain-rpc.publicnode.com",
    currencyName: "AVAX",
    currencySymbol: "AVAX",
    decimals: 18,
    explorerUrl: "https://snowtrace.io",
    creationFeeNative: "0.1",
  },
  {
    id: "fantom-250",
    name: "Fantom Opera",
    chainId: 250,
    rpcUrl: "https://fantom-rpc.publicnode.com",
    currencyName: "FTM",
    currencySymbol: "FTM",
    decimals: 18,
    explorerUrl: "https://ftmscan.com",
    creationFeeNative: "5",
  },
  {
    id: "linea-59144",
    name: "Linea",
    chainId: 59144,
    rpcUrl: "https://rpc.linea.build",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://lineascan.build",
    creationFeeNative: "0.002",
  },
  {
    id: "scroll-534352",
    name: "Scroll",
    chainId: 534352,
    rpcUrl: "https://rpc.scroll.io",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://scrollscan.com",
    creationFeeNative: "0.002",
  },
  {
    id: "sepolia-11155111",
    name: "Ethereum Sepolia",
    chainId: 11155111,
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    currencyName: "Sepolia Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://sepolia.etherscan.io",
    creationFeeNative: "0.002",
  },
  {
    id: "bsc-testnet-97",
    name: "BNB Testnet",
    chainId: 97,
    rpcUrl: "https://bsc-testnet-rpc.publicnode.com",
    currencyName: "tBNB",
    currencySymbol: "tBNB",
    decimals: 18,
    explorerUrl: "https://testnet.bscscan.com",
    creationFeeNative: "0.01",
  },
  {
    id: "polygon-amoy-80002",
    name: "Polygon Amoy",
    chainId: 80002,
    rpcUrl: "https://rpc-amoy.polygon.technology",
    currencyName: "POL",
    currencySymbol: "POL",
    decimals: 18,
    explorerUrl: "https://amoy.polygonscan.com",
    creationFeeNative: "0.5",
  },
];

export function resolveCreationFee(
  chainId: number | null | undefined,
  walletAddress: string | null | undefined,
  networks: NetworkConfig[]
): {
  isOwnerExempt: boolean;
  feeNative: string;
  feeWei: bigint;
  symbol: string;
  networkName: string;
} {
  const matched = networks.find((n) => n.chainId === chainId);
  const symbol = matched?.currencySymbol ?? "ETH";
  const networkName = matched?.name ?? (chainId ? `EVM Chain ${chainId}` : "HIMEX Smart Chain");

  if (isOwnerWallet(walletAddress)) {
    return {
      isOwnerExempt: true,
      feeNative: "0",
      feeWei: 0n,
      symbol,
      networkName,
    };
  }

  const feeNative = matched?.creationFeeNative ?? (chainId === 810161 ? "5" : "0");
  let feeWei = 0n;
  try {
    feeWei = Number(feeNative) > 0 ? parseEther(feeNative) : 0n;
  } catch {
    feeWei = 0n;
  }

  return {
    isOwnerExempt: false,
    feeNative,
    feeWei,
    symbol,
    networkName,
  };
}

export function toChainIdHex(chainId: number): string {
  return `0x${chainId.toString(16)}`;
}

export function formatShortAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
