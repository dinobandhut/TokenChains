import { NetworkConfig } from "../types/web3";

export const TATASERVICE_DEFAULT_NETWORK: NetworkConfig = {
  id: "tataservice-810161",
  name: "TataService Blockchain",
  chainId: 810161,
  domain: "rpctata.duckdns.org",
  port: 443,
  protocol: "https",
  rpcUrl: "https://rpctata.duckdns.org/rpc",
  currencyName: "TataService Coin",
  currencySymbol: "TATA",
  decimals: 18,
  explorerUrl: "https://exploretata.duckdns.org",
  isTataService: true,
};

export const PRESET_NETWORKS: NetworkConfig[] = [
  TATASERVICE_DEFAULT_NETWORK,
  {
    id: "sepolia-11155111",
    name: "Ethereum Sepolia",
    chainId: 11155111,
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    currencyName: "Sepolia Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://sepolia.etherscan.io",
  },
  {
    id: "ethereum-1",
    name: "Ethereum Mainnet",
    chainId: 1,
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    currencyName: "Ether",
    currencySymbol: "ETH",
    decimals: 18,
    explorerUrl: "https://etherscan.io",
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
  },
];

export function toChainIdHex(chainId: number): string {
  return `0x${chainId.toString(16)}`;
}

export function formatShortAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
