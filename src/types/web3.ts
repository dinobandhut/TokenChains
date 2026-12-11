export type WalletKind =
  | "metamask"
  | "walletconnect"
  | "trust"
  | "coinbase"
  | "binance"
  | "okx"
  | "bitget"
  | "phantom"
  | "injected";

export interface NetworkConfig {
  id: string;
  name: string;
  chainId: number;
  rpcUrl: string;
  protocol?: "https" | "http";
  domain?: string;
  port?: number;
  currencyName: string;
  currencySymbol: string;
  decimals: number;
  explorerUrl: string;
  infoUrl?: string;
  explorerApiUrl?: string;
  iconUrl?: string;
  creationFeeNative?: string;
  isTataService?: boolean;
  isCustom?: boolean;
}

export interface RpcProbeStatus {
  checking: boolean;
  reachable: boolean | null;
  chainId: number | null;
  blockNumber: number | null;
  latencyMs: number | null;
  error: string | null;
  checkedAt: string | null;
}

export interface CompiledDiagnostic {
  severity?: string;
  formattedMessage?: string;
  message?: string;
  type?: string;
}

export interface CompiledContract {
  contractName: string;
  fileName: string;
  abi: Record<string, unknown>[];
  bytecode: string;
  deployedBytecode: string;
  metadata: string;
  gasEstimates: unknown;
}

export interface CompileResult {
  success: boolean;
  solcVersion?: string;
  errors: CompiledDiagnostic[];
  warnings: CompiledDiagnostic[];
  contracts: CompiledContract[];
}

export interface DeployedContractRecord {
  id: string;
  contractName: string;
  tokenName?: string;
  tokenSymbol?: string;
  address: string;
  txHash: string;
  chainId: number;
  networkName: string;
  deployer: string;
  abi: Record<string, unknown>[];
  deployedAt: string;
}

export type TransactionType = "deploy" | "fee" | "mint" | "burn" | "transfer" | "approve" | "contract_call";
export type TransactionStatus = "pending" | "confirmed" | "failed";

export interface TransactionRecord {
  id: string;
  hash: string;
  type: TransactionType;
  methodName: string;
  contractAddress: string;
  contractName: string;
  from: string;
  to?: string;
  valueSummary?: string;
  chainId: number;
  networkName: string;
  status: TransactionStatus;
  blockNumber?: number;
  gasUsed?: string;
  timestamp: string;
  errorMessage?: string;
}

export interface ConsoleLogEntry {
  id: string;
  level: "info" | "success" | "warning" | "error";
  timestamp: string;
  title: string;
  detail?: string;
}
