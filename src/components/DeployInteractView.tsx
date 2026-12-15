import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Flame,
  Globe,
  Loader2,
  PlusCircle,
  Rocket,
  Search,
  Send,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { formatUnits, isAddress, parseUnits } from "ethers";
import {
  CompiledContract,
  DeployedContractRecord,
  NetworkConfig,
} from "../types/web3";
import { WalletState } from "../lib/useWeb3Wallet";
import {
  OWNER_FEE_WALLET,
  formatShortAddress,
  isOwnerWallet,
  resolveCreationFee,
} from "../lib/networks";
import { OwnerFeeEditor } from "./OwnerFeeEditor";

const STANDARD_ERC20_INTERACT_ABI: Record<string, unknown>[] = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "value", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "burn",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [{ type: "bool" }],
  },
];

interface AbiParam {
  name?: string;
  type: string;
}

interface AbiItem {
  type?: string;
  name?: string;
  stateMutability?: string;
  inputs?: AbiParam[];
  outputs?: AbiParam[];
}

function parseSolidityArg(raw: string, solidityType: string, label: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`Parameter "${label}" (${solidityType}) is required.`);
  }
  if (solidityType === "bool") {
    if (trimmed.toLowerCase() === "true" || trimmed === "1") return true;
    if (trimmed.toLowerCase() === "false" || trimmed === "0") return false;
    throw new Error(`Parameter "${label}" must be true or false.`);
  }
  if (solidityType.endsWith("]") || solidityType === "tuple") {
    try {
      return JSON.parse(trimmed);
    } catch {
      throw new Error(`Parameter "${label}" (${solidityType}) must be valid JSON.`);
    }
  }
  if (/^u?int(\d+)?$/.test(solidityType)) {
    try {
      return BigInt(trimmed);
    } catch {
      throw new Error(`Parameter "${label}" (${solidityType}) must be an integer.`);
    }
  }
  return trimmed;
}

interface DeployInteractViewProps {
  wallet: WalletState;
  activeNetwork: NetworkConfig;
  networks: NetworkConfig[];
  compiledContracts: CompiledContract[];
  selectedContractIndex: number;
  onSelectContractIndex: (idx: number) => void;
  deployedContracts: DeployedContractRecord[];
  selectedDeployedId: string | null;
  onSelectDeployedId: (id: string) => void;
  onAddLoadedContract: (record: DeployedContractRecord) => void;
  onDeploy: (contract: CompiledContract, constructorArgs?: unknown[]) => Promise<void>;
  onCancelDeploy?: () => void;
  deploying: boolean;
  onExecuteMethod: (params: {
    contract: DeployedContractRecord;
    methodName: string;
    args: unknown[];
    isWrite: boolean;
    valueSummary?: string;
    toAddress?: string;
    payableValueWei?: bigint;
  }) => Promise<unknown>;
  onOpenWalletModal: () => void;
  onSwitchNetwork: () => Promise<void>;
  onCompileCurrent: () => Promise<boolean>;
  onUpdateChainFee: (
    chainId: number,
    feeNative: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const DeployInteractView: React.FC<DeployInteractViewProps> = ({
  wallet,
  activeNetwork,
  networks,
  compiledContracts,
  selectedContractIndex,
  onSelectContractIndex,
  deployedContracts,
  selectedDeployedId,
  onSelectDeployedId,
  onAddLoadedContract,
  onDeploy,
  onCancelDeploy,
  deploying,
  onExecuteMethod,
  onOpenWalletModal,
  onSwitchNetwork,
  onCompileCurrent,
  onUpdateChainFee,
}) => {
  const [loadAddressInput, setLoadAddressInput] = useState("");
  const [loadNameInput, setLoadNameInput] = useState("ExternalERC20");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  // Interactive ERC-20 state
  const [unitMode, setUnitMode] = useState<"tokens" | "wei">("tokens");
  const [tokenDecimals, setTokenDecimals] = useState<number>(18);
  const [readOutput, setReadOutput] = useState<string | null>(null);
  const [writeFeedback, setWriteFeedback] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [balanceQueryAddr, setBalanceQueryAddr] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferAmount, setTransferAmount] = useState("100");
  const [approveSpender, setApproveSpender] = useState("");
  const [approveAmount, setApproveAmount] = useState("100");
  const [mintTo, setMintTo] = useState("");
  const [mintAmount, setMintAmount] = useState("500");
  const [burnAmount, setBurnAmount] = useState("50");

  const [constructorInputsState, setConstructorInputsState] = useState<Record<number, string>>({});
  const [deployInputError, setDeployInputError] = useState<string | null>(null);
  const [selectedCustomFn, setSelectedCustomFn] = useState<string>("");
  const [customFnInputs, setCustomFnInputs] = useState<Record<number, string>>({});
  const [customPayableValue, setCustomPayableValue] = useState<string>("");

  const activeCompiled = compiledContracts[selectedContractIndex] ?? null;
  const constructorParams = useMemo<AbiParam[]>(() => {
    if (!activeCompiled) return [];
    const ctor = activeCompiled.abi.find((item) => item.type === "constructor") as AbiItem | undefined;
    return Array.isArray(ctor?.inputs) ? ctor.inputs : [];
  }, [activeCompiled]);

  const activeDeployed =
    deployedContracts.find((c) => c.id === selectedDeployedId) ?? deployedContracts[0] ?? null;

  const availableFunctions = useMemo(() => {
    if (!activeDeployed) return new Set<string>();
    const names = new Set<string>();
    for (const item of activeDeployed.abi) {
      if (item.type === "function" && typeof item.name === "string") {
        names.add(item.name);
      }
    }
    return names;
  }, [activeDeployed]);

  const customAbiFunctions = useMemo<AbiItem[]>(() => {
    if (!activeDeployed) return [];
    return (activeDeployed.abi as AbiItem[]).filter(
      (item) => item.type === "function" && typeof item.name === "string"
    );
  }, [activeDeployed]);

  const activeCustomFnItem = useMemo<AbiItem | null>(() => {
    if (customAbiFunctions.length === 0) return null;
    return (
      customAbiFunctions.find((fn) => fn.name === selectedCustomFn) ?? customAbiFunctions[0]
    );
  }, [customAbiFunctions, selectedCustomFn]);

  const chainMismatch =
    wallet.connected && wallet.chainId !== null && wallet.chainId !== activeNetwork.chainId;

  const effectiveChainId = wallet.connected && wallet.chainId ? wallet.chainId : activeNetwork.chainId;
  const feeSummary = resolveCreationFee(effectiveChainId, wallet.address, networks);

  const parseTokenAmount = (raw: string): bigint => {
    const clean = raw.trim();
    if (!clean) throw new Error("Amount is required.");
    return unitMode === "tokens" ? parseUnits(clean, tokenDecimals) : BigInt(clean);
  };

  const handleCopyAddress = async (addr: string) => {
    await navigator.clipboard.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1500);
  };

  const handleLoadContract = () => {
    setLoadError(null);
    const addr = loadAddressInput.trim();
    if (!isAddress(addr)) {
      setLoadError("Enter a valid 0x EVM contract address.");
      return;
    }
    const record: DeployedContractRecord = {
      id: `${addr.toLowerCase()}-${Date.now()}`,
      contractName: loadNameInput.trim() || "LoadedERC20",
      address: addr,
      txHash: "loaded-by-address",
      chainId: wallet.chainId ?? activeNetwork.chainId,
      networkName: activeNetwork.name,
      deployer: wallet.address ?? "external",
      abi: activeCompiled?.abi ?? STANDARD_ERC20_INTERACT_ABI,
      deployedAt: new Date().toISOString(),
    };
    onAddLoadedContract(record);
    setLoadAddressInput("");
  };

  const handleRead = async (methodName: string, args: unknown[] = []) => {
    if (!activeDeployed) return;
    setBusyAction(methodName);
    setReadOutput(null);
    setWriteFeedback(null);
    try {
      const res = await onExecuteMethod({
        contract: activeDeployed,
        methodName,
        args,
        isWrite: false,
      });
      if (methodName === "decimals" && res !== undefined) {
        const dec = Number(res);
        if (!Number.isNaN(dec)) setTokenDecimals(dec);
        setReadOutput(`decimals() -> ${dec}`);
      } else if ((methodName === "totalSupply" || methodName === "balanceOf") && typeof res === "bigint") {
        setReadOutput(
          `${methodName}() -> ${formatUnits(res, tokenDecimals)} tokens (${res.toString()} base units)`
        );
      } else {
        setReadOutput(`${methodName}() -> ${String(res)}`);
      }
    } catch (err) {
      setWriteFeedback(err instanceof Error ? err.message : `Failed to call ${methodName}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleWrite = async (
    methodName: string,
    args: unknown[],
    summary: string,
    toAddress?: string
  ) => {
    if (!activeDeployed) return;
    setBusyAction(methodName);
    setWriteFeedback(null);
    try {
      await onExecuteMethod({
        contract: activeDeployed,
        methodName,
        args,
        isWrite: true,
        valueSummary: summary,
        toAddress,
      });
      setWriteFeedback(`${methodName} transaction submitted and recorded in Transaction History.`);
    } catch (err) {
      setWriteFeedback(err instanceof Error ? err.message : `${methodName} transaction failed.`);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Network Banner */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Deploy &amp; Run Contracts
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{activeNetwork.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Chain ID {activeNetwork.chainId}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{activeNetwork.rpcUrl}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {chainMismatch && (
            <button
              type="button"
              onClick={() => void onSwitchNetwork()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Switch Wallet to {activeNetwork.name}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenWalletModal}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="h-3.5 w-3.5 text-blue-400" />
            Network &amp; Wallet Settings
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Deployment Controls */}
        <div className="xl:col-span-5 space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">Deploy Compiled Contract</h2>
              <span className="font-mono text-xs text-slate-400">
                {wallet.connected && wallet.address
                  ? formatShortAddress(wallet.address)
                  : "No wallet"}
              </span>
            </div>

            {!wallet.connected ? (
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
                <p className="text-xs text-slate-300 leading-relaxed">
                  Connect MetaMask or WalletConnect to deploy compiled ERC-20 bytecode to{" "}
                  <span className="font-semibold text-slate-100">{activeNetwork.name}</span>.
                </p>
                <button
                  type="button"
                  onClick={onOpenWalletModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Connect Wallet
                </button>
              </div>
            ) : null}

            {compiledContracts.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
                <p className="text-xs text-slate-400">
                  No compiled contract artifacts loaded yet. Compile your active Solidity file first.
                </p>
                <button
                  type="button"
                  onClick={() => void onCompileCurrent()}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                >
                  Compile Active File
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label htmlFor="compiled-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Compiled Contract
                  </label>
                  <select
                    id="compiled-select"
                    value={selectedContractIndex}
                    onChange={(e) => onSelectContractIndex(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {compiledContracts.map((c, idx) => (
                      <option key={`${c.fileName}-${c.contractName}`} value={idx}>
                        {c.contractName} ({c.fileName})
                      </option>
                    ))}
                  </select>
                </div>

                {activeCompiled && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3 text-xs">
                      <div>
                        <div className="text-slate-400">Bytecode Size</div>
                        <div className="mt-0.5 font-mono font-semibold text-slate-100 tabular-nums">
                          {(activeCompiled.bytecode.length / 2 - 1).toLocaleString()} bytes
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Deploy Chain</div>
                        <div className="mt-0.5 font-mono font-semibold text-slate-100 tabular-nums">
                          {feeSummary.symbol} · ID {effectiveChainId}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Token Creation Fee</span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            feeSummary.isOwnerExempt ? "text-emerald-400" : "text-slate-100"
                          }`}
                        >
                          {feeSummary.isOwnerExempt
                            ? `0 ${feeSummary.symbol} (Owner Exempt)`
                            : `${feeSummary.feeNative} ${feeSummary.symbol}`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>Treasury Wallet</span>
                        <span className="font-mono text-slate-300">
                          {formatShortAddress(OWNER_FEE_WALLET)}
                        </span>
                      </div>
                      {isOwnerWallet(wallet.address) && (
                        <div className="pt-1 border-t border-slate-800/80">
                          <OwnerFeeEditor
                            walletAddress={wallet.address}
                            networks={networks}
                            defaultChainId={effectiveChainId}
                            onSaveFee={onUpdateChainFee}
                          />
                        </div>
                      )}
                    </div>
                    {constructorParams.length > 0 && (
                      <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 space-y-2.5">
                        <div className="text-xs font-semibold text-slate-200">
                          Constructor Arguments ({constructorParams.length})
                        </div>
                        {constructorParams.map((param, idx) => {
                          const label = param.name || `arg${idx}`;
                          return (
                            <div key={`${label}-${idx}`}>
                              <label
                                htmlFor={`ctor-arg-${idx}`}
                                className="block font-mono text-[11px] text-slate-400 mb-1"
                              >
                                {label} ({param.type})
                              </label>
                              <input
                                id={`ctor-arg-${idx}`}
                                type="text"
                                value={constructorInputsState[idx] ?? ""}
                                onChange={(e) => {
                                  setDeployInputError(null);
                                  setConstructorInputsState((prev) => ({
                                    ...prev,
                                    [idx]: e.target.value,
                                  }));
                                }}
                                placeholder={
                                  param.type === "address"
                                    ? "0x..."
                                    : param.type === "bool"
                                      ? "true / false"
                                      : `Enter ${param.type}`
                                }
                                className="w-full rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {deployInputError && (
                      <div className="rounded-lg border border-red-900/50 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                        {deployInputError}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!wallet.connected || !activeCompiled || deploying}
                  onClick={() => {
                    if (!activeCompiled) return;
                    setDeployInputError(null);
                    try {
                      const parsedArgs = constructorParams.map((param, idx) =>
                        parseSolidityArg(
                          constructorInputsState[idx] ?? "",
                          param.type,
                          param.name || `arg${idx}`
                        )
                      );
                      void onDeploy(activeCompiled, parsedArgs);
                    } catch (err) {
                      setDeployInputError(
                        err instanceof Error ? err.message : "Invalid constructor arguments."
                      );
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {deploying ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Rocket className="h-4 w-4" />
                  )}
                  {deploying ? "Deploying via Wallet..." : `Deploy ${activeCompiled?.contractName ?? "Contract"}`}
                </button>

                {deploying && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-3 text-xs text-amber-200 space-y-2">
                    <div className="font-medium">
                      {wallet.walletKind === "walletconnect"
                        ? "Confirm in your mobile Wallet app (MetaMask / Trust Wallet) — open your wallet app to approve."
                        : "Waiting for wallet confirmation & block receipt..."}
                    </div>
                    {onCancelDeploy && (
                      <button
                        type="button"
                        onClick={onCancelDeploy}
                        className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-900/30 transition-colors"
                      >
                        Cancel Pending Request
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Load Existing Contract Address */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-100">At Address (Load Deployed ERC-20)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={loadNameInput}
                onChange={(e) => setLoadNameInput(e.target.value)}
                placeholder="Label"
                className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                value={loadAddressInput}
                onChange={(e) => setLoadAddressInput(e.target.value)}
                placeholder="0x... contract address"
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
            {loadError && <div className="text-xs text-red-400">{loadError}</div>}
            <button
              type="button"
              onClick={handleLoadContract}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              Attach Contract
            </button>
          </div>
        </div>

        {/* Right: Deployed Contract Interaction */}
        <div className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Deployed Contracts</h2>
              <p className="text-xs text-slate-400">
                Execute read queries, transfer, mint, and burn functions on-chain
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#0B0F17] p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setUnitMode("tokens")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  unitMode === "tokens" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Token Units
              </button>
              <button
                type="button"
                onClick={() => setUnitMode("wei")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  unitMode === "wei" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Base Units (Wei)
              </button>
            </div>
          </div>

          {!activeDeployed ? (
            <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-8 text-center space-y-2">
              <div className="text-sm font-medium text-slate-200">No deployed contracts yet</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Deploy a compiled ERC-20 token on the left or attach an existing contract address to inspect balances, mint, or burn tokens.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Contract Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
                <div className="flex-1 min-w-[200px]">
                  <select
                    value={activeDeployed.id}
                    onChange={(e) => onSelectDeployedId(e.target.value)}
                    className="w-full bg-transparent font-mono text-xs font-semibold text-slate-100 focus:outline-none"
                  >
                    {deployedContracts.map((item) => (
                      <option key={item.id} value={item.id} className="bg-[#111827]">
                        {item.contractName} · {formatShortAddress(item.address)} (Chain {item.chainId})
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 font-mono text-[11px] text-slate-400 truncate">
                    {activeDeployed.address}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyAddress(activeDeployed.address)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 shrink-0"
                >
                  {copiedAddr === activeDeployed.address ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy Address
                </button>
              </div>

              {/* Read Functions */}
              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-300">Read Contract State</div>
                <div className="flex flex-wrap gap-2">
                  {["name", "symbol", "decimals", "totalSupply", "owner"].map((fn) =>
                    availableFunctions.has(fn) ? (
                      <button
                        key={fn}
                        type="button"
                        disabled={!wallet.connected || busyAction === fn}
                        onClick={() => void handleRead(fn)}
                        className="rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-200 hover:border-blue-500/60 disabled:opacity-50 transition-colors"
                      >
                        {fn}()
                      </button>
                    ) : null
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={balanceQueryAddr}
                    onChange={(e) => setBalanceQueryAddr(e.target.value)}
                    placeholder={wallet.address || "0x... address for balanceOf"}
                    className="flex-1 min-w-[220px] rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!wallet.connected || busyAction === "balanceOf"}
                    onClick={() =>
                      void handleRead("balanceOf", [balanceQueryAddr.trim() || wallet.address])
                    }
                    className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3.5 py-1.5 font-mono text-xs text-slate-200 hover:border-blue-500/60 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    balanceOf(addr)
                  </button>
                </div>

                {readOutput && (
                  <div className="rounded-lg border border-emerald-900/50 bg-emerald-950/25 px-3.5 py-2 font-mono text-xs text-emerald-200">
                    {readOutput}
                  </div>
                )}
              </div>

              {/* Write Functions */}
              <div className="border-t border-slate-800/80 pt-5 space-y-4">
                <div className="text-xs font-semibold text-slate-300">Execute Token Transactions</div>

                {/* Transfer */}
                {availableFunctions.has("transfer") && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={transferTo}
                      onChange={(e) => setTransferTo(e.target.value)}
                      placeholder="Recipient 0x..."
                      className="sm:col-span-6 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(e.target.value)}
                      placeholder="Amount"
                      className="sm:col-span-3 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!wallet.connected || busyAction === "transfer"}
                      onClick={() => {
                        try {
                          const amt = parseTokenAmount(transferAmount);
                          void handleWrite(
                            "transfer",
                            [transferTo.trim(), amt],
                            `${transferAmount} ${unitMode}`,
                            transferTo.trim()
                          );
                        } catch (err) {
                          setWriteFeedback(err instanceof Error ? err.message : "Invalid input");
                        }
                      }}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Transfer
                    </button>
                  </div>
                )}

                {/* Mint (only if Mintable contract) */}
                {availableFunctions.has("mint") && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={mintTo}
                      onChange={(e) => setMintTo(e.target.value)}
                      placeholder={wallet.address || "Mint recipient 0x..."}
                      className="sm:col-span-6 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={mintAmount}
                      onChange={(e) => setMintAmount(e.target.value)}
                      placeholder="Mint amount"
                      className="sm:col-span-3 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!wallet.connected || busyAction === "mint"}
                      onClick={() => {
                        try {
                          const recipient = mintTo.trim() || wallet.address || "";
                          const amt = parseTokenAmount(mintAmount);
                          void handleWrite("mint", [recipient, amt], `+${mintAmount} ${unitMode}`, recipient);
                        } catch (err) {
                          setWriteFeedback(err instanceof Error ? err.message : "Invalid input");
                        }
                      }}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/25 disabled:opacity-50"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Mint
                    </button>
                  </div>
                )}

                {/* Burn (only if Burnable contract) */}
                {availableFunctions.has("burn") && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-6 text-xs text-slate-400 px-1">
                      Burn tokens from connected wallet supply
                    </div>
                    <input
                      type="text"
                      value={burnAmount}
                      onChange={(e) => setBurnAmount(e.target.value)}
                      placeholder="Burn amount"
                      className="sm:col-span-3 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!wallet.connected || busyAction === "burn"}
                      onClick={() => {
                        try {
                          const amt = parseTokenAmount(burnAmount);
                          void handleWrite("burn", [amt], `-${burnAmount} ${unitMode}`);
                        } catch (err) {
                          setWriteFeedback(err instanceof Error ? err.message : "Invalid input");
                        }
                      }}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-600/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-600/25 disabled:opacity-50"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      Burn
                    </button>
                  </div>
                )}

                {/* Approve */}
                {availableFunctions.has("approve") && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={approveSpender}
                      onChange={(e) => setApproveSpender(e.target.value)}
                      placeholder="Spender 0x..."
                      className="sm:col-span-6 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={approveAmount}
                      onChange={(e) => setApproveAmount(e.target.value)}
                      placeholder="Allowance"
                      className="sm:col-span-3 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!wallet.connected || busyAction === "approve"}
                      onClick={() => {
                        try {
                          const amt = parseTokenAmount(approveAmount);
                          void handleWrite(
                            "approve",
                            [approveSpender.trim(), amt],
                            `${approveAmount} ${unitMode}`,
                            approveSpender.trim()
                          );
                        } catch (err) {
                          setWriteFeedback(err instanceof Error ? err.message : "Invalid input");
                        }
                      }}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                      Approve
                    </button>
                  </div>
                )}

                {customAbiFunctions.length > 0 && activeCustomFnItem && (
                  <div className="border-t border-slate-800/80 pt-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-300">
                        All Contract ABI Methods ({customAbiFunctions.length})
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {activeCustomFnItem.stateMutability === "view" ||
                        activeCustomFnItem.stateMutability === "pure"
                          ? "Read Call"
                          : activeCustomFnItem.stateMutability === "payable"
                            ? "Payable Write Tx"
                            : "Write Tx"}
                      </span>
                    </div>

                    <select
                      value={activeCustomFnItem.name}
                      onChange={(e) => {
                        setSelectedCustomFn(e.target.value);
                        setCustomFnInputs({});
                        setCustomPayableValue("");
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      {customAbiFunctions.map((fn, idx) => (
                        <option key={`${fn.name}-${idx}`} value={fn.name}>
                          {fn.name}({(fn.inputs ?? []).map((p) => `${p.type} ${p.name || ""}`.trim()).join(", ")}) ·{" "}
                          {fn.stateMutability || "nonpayable"}
                        </option>
                      ))}
                    </select>

                    {(activeCustomFnItem.inputs ?? []).map((param, idx) => {
                      const label = param.name || `arg${idx}`;
                      return (
                        <input
                          key={`${activeCustomFnItem.name}-${label}-${idx}`}
                          type="text"
                          value={customFnInputs[idx] ?? ""}
                          onChange={(e) =>
                            setCustomFnInputs((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          placeholder={`${label} (${param.type})`}
                          className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                        />
                      );
                    })}

                    {activeCustomFnItem.stateMutability === "payable" && (
                      <input
                        type="text"
                        value={customPayableValue}
                        onChange={(e) => setCustomPayableValue(e.target.value)}
                        placeholder={`Native value in ${activeNetwork.currencySymbol} (optional, e.g. 0.1)`}
                        className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                    )}

                    <button
                      type="button"
                      disabled={!wallet.connected || busyAction === `abi-${activeCustomFnItem.name}`}
                      onClick={async () => {
                        const fnName = activeCustomFnItem.name!;
                        const isReadOnly =
                          activeCustomFnItem.stateMutability === "view" ||
                          activeCustomFnItem.stateMutability === "pure";
                        setBusyAction(`abi-${fnName}`);
                        if (isReadOnly) setReadOutput(null);
                        else setWriteFeedback(null);

                        try {
                          const parsedArgs = (activeCustomFnItem.inputs ?? []).map((p, idx) =>
                            parseSolidityArg(
                              customFnInputs[idx] ?? "",
                              p.type,
                              p.name || `arg${idx}`
                            )
                          );
                          const payableWei =
                            !isReadOnly &&
                            activeCustomFnItem.stateMutability === "payable" &&
                            customPayableValue.trim()
                              ? parseUnits(customPayableValue.trim(), activeNetwork.decimals || 18)
                              : undefined;

                          const res = await onExecuteMethod({
                            contract: activeDeployed,
                            methodName: fnName,
                            args: parsedArgs,
                            isWrite: !isReadOnly,
                            valueSummary: customPayableValue.trim()
                              ? `${customPayableValue.trim()} ${activeNetwork.currencySymbol}`
                              : undefined,
                            payableValueWei: payableWei,
                          });

                          if (isReadOnly) {
                            const formatted =
                              typeof res === "bigint"
                                ? res.toString()
                                : Array.isArray(res)
                                  ? JSON.stringify(res, (_k, v) =>
                                      typeof v === "bigint" ? v.toString() : v
                                    )
                                  : String(res);
                            setReadOutput(`${fnName}() -> ${formatted}`);
                          } else {
                            setWriteFeedback(`${fnName}() transaction submitted.`);
                          }
                        } catch (err) {
                          setWriteFeedback(
                            err instanceof Error ? err.message : `Failed calling ${fnName}()`
                          );
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="rounded-lg border border-blue-500/40 bg-blue-600/15 px-4 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/25 disabled:opacity-50 transition-colors"
                    >
                      {activeCustomFnItem.stateMutability === "view" ||
                      activeCustomFnItem.stateMutability === "pure"
                        ? `Call ${activeCustomFnItem.name}()`
                        : `Transact ${activeCustomFnItem.name}()`}
                    </button>
                  </div>
                )}

                {writeFeedback && (
                  <div className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3.5 py-2.5 text-xs text-slate-200">
                    {writeFeedback}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
