import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderGit2,
  Terminal,
  Wallet,
} from "lucide-react";
import {
  TokenConfig,
  WorkspaceFile,
  generateERC20Solidity,
  getStarterWorkspaceFiles,
  sanitizeContractIdentifier,
} from "./lib/erc20Generator";
import {
  HIMEX_DEFAULT_NETWORK,
  OWNER_FEE_WALLET,
  PRESET_NETWORKS,
  formatShortAddress,
  isOwnerWallet,
  resolveCreationFee,
} from "./lib/networks";
import { useWeb3Wallet } from "./lib/useWeb3Wallet";
import {
  CompileResult,
  CompiledContract,
  ConsoleLogEntry,
  DeployedContractRecord,
  NetworkConfig,
  RpcProbeStatus,
  TransactionRecord,
  TransactionType,
} from "./types/web3";
import { RemixSidebar, SidebarPanel } from "./components/RemixSidebar";
import { SolidityEditor } from "./components/SolidityEditor";
import { TokenCreatorView } from "./components/TokenCreatorView";
import { DeployInteractView } from "./components/DeployInteractView";
import { TransactionHistoryView } from "./components/TransactionHistoryView";
import { WalletNetworkModal } from "./components/WalletNetworkModal";
import { GitHubImportModal, ImportedGithubFile } from "./components/GitHubImportModal";

type WorkspaceTab = "creator" | "ide" | "deploy" | "transactions";

const TX_HISTORY_STORAGE_KEY = "tokenchains_tx_history_v1";
const DEPLOYED_STORAGE_KEY = "tokenchains_deployed_contracts_v1";
const HIMEX_CONFIG_KEY = "tokenchains_himex_cfg_v3";
const CUSTOM_NETWORKS_KEY = "tokenchains_custom_networks_v1";
const CUSTOM_FILES_KEY = "tokenchains_custom_files_v1";
const FEE_OVERRIDES_KEY = "tokenchains_fee_overrides_v1";

const DEFAULT_TOKEN_CONFIG: TokenConfig = {
  name: "HIMEX Token",
  symbol: "HMX",
  decimals: 18,
  initialSupply: "1000000",
  maxCap: "10000000",
  useMaxCap: true,
  supplyMode: "mintable_burnable",
  license: "MIT",
  contractName: "HimexToken",
};

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("creator");
  const [sidebarPanel, setSidebarPanel] = useState<SidebarPanel>("explorer");
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);

  // HIMEX Smart Chain & EVM Network List
  const [himexNetwork, setHimexNetwork] = useState<NetworkConfig>(() => {
    try {
      const saved = localStorage.getItem(HIMEX_CONFIG_KEY);
      if (saved) {
        return { ...HIMEX_DEFAULT_NETWORK, ...JSON.parse(saved) };
      }
    } catch {
      // fallback to default
    }
    return HIMEX_DEFAULT_NETWORK;
  });

  const [customNetworks, setCustomNetworks] = useState<NetworkConfig[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_NETWORKS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? (parsed as NetworkConfig[]) : [];
      }
    } catch {
      // ignore storage error
    }
    return [];
  });

  const [feeOverrides, setFeeOverrides] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem(FEE_OVERRIDES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, string>)
          : {};
      }
    } catch {
      // ignore storage error
    }
    return {};
  });

  const networks = useMemo<NetworkConfig[]>(() => {
    const base = [
      himexNetwork,
      ...PRESET_NETWORKS.filter((n) => !n.isTataService),
      ...customNetworks,
    ];
    return base.map((net) => {
      const override = feeOverrides[String(net.chainId)];
      return override !== undefined ? { ...net, creationFeeNative: override } : net;
    });
  }, [himexNetwork, customNetworks, feeOverrides]);

  const [selectedNetworkId, setSelectedNetworkId] = useState<string>(himexNetwork.id);
  const activeNetwork = useMemo(
    () => networks.find((n) => n.id === selectedNetworkId) ?? himexNetwork,
    [networks, selectedNetworkId, himexNetwork]
  );

  const updateHimexNetwork = useCallback((patch: Partial<NetworkConfig>) => {
    setHimexNetwork((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(HIMEX_CONFIG_KEY, JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  }, []);

  const handleAddCustomNetwork = useCallback((network: NetworkConfig) => {
    setCustomNetworks((prev) => {
      const filtered = prev.filter(
        (n) => n.id !== network.id && n.chainId !== network.chainId
      );
      const next = [...filtered, { ...network, isCustom: true }];
      try {
        localStorage.setItem(CUSTOM_NETWORKS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
    setSelectedNetworkId(network.id);
  }, []);

  const handleRemoveCustomNetwork = useCallback(
    (id: string) => {
      setCustomNetworks((prev) => {
        const next = prev.filter((n) => n.id !== id);
        try {
          localStorage.setItem(CUSTOM_NETWORKS_KEY, JSON.stringify(next));
        } catch {
          // ignore storage error
        }
        return next;
      });
      setSelectedNetworkId((prevId) => (prevId === id ? himexNetwork.id : prevId));
    },
    [himexNetwork.id]
  );

  // Wallet Hook (Multi-wallet + WalletConnect + ethers)
  const {
    wallet,
    wcProjectId,
    saveWcProjectId,
    connectInjectedWallet,
    connectWalletConnect,
    cancelWalletConnect,
    cancelPendingTx,
    disconnect,
    switchOrAddNetwork,
    deployContract,
    callContractMethod,
    signMessage,
    clearError,
  } = useWeb3Wallet(activeNetwork);

  // Token Creator & Workspace Files
  const [tokenConfig, setTokenConfig] = useState<TokenConfig>(DEFAULT_TOKEN_CONFIG);
  const generatedCode = useMemo(() => generateERC20Solidity(tokenConfig), [tokenConfig]);

  const [files, setFiles] = useState<WorkspaceFile[]>(() => {
    const starters = getStarterWorkspaceFiles(DEFAULT_TOKEN_CONFIG);
    try {
      const saved = localStorage.getItem(CUSTOM_FILES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WorkspaceFile[];
        if (Array.isArray(parsed)) {
          const starterIds = new Set(starters.map((s) => s.id));
          const customOnes = parsed
            .filter((f) => f && typeof f.id === "string" && typeof f.content === "string" && !starterIds.has(f.id))
            .map((f) => ({ ...f, isCustom: true }));
          return [...starters, ...customOnes];
        }
      }
    } catch {
      // ignore storage error
    }
    return starters;
  });
  const [activeFileId, setActiveFileId] = useState<string>("contracts/HimexToken.sol");

  useEffect(() => {
    try {
      const customOnes = files.filter((f) => f.isCustom);
      localStorage.setItem(CUSTOM_FILES_KEY, JSON.stringify(customOnes));
    } catch {
      // ignore storage error
    }
  }, [files]);

  // Keep the primary generated file synced when token config changes
  const handleTokenConfigChange = useCallback((patch: Partial<TokenConfig>) => {
    setTokenConfig((prev) => {
      const next = { ...prev, ...patch };
      const nextSource = generateERC20Solidity(next);
      setFiles((prevFiles) =>
        prevFiles.map((f) =>
          f.id === "contracts/HimexToken.sol" ? { ...f, content: nextSource } : f
        )
      );
      return next;
    });
  }, []);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? files[0],
    [files, activeFileId]
  );

  // Compiler State
  const [optimizerEnabled, setOptimizerEnabled] = useState(true);
  const [compiling, setCompiling] = useState(false);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [selectedContractIndex, setSelectedContractIndex] = useState(0);
  const [copiedArtifact, setCopiedArtifact] = useState<"abi" | "bytecode" | null>(null);

  // Deployment & Transaction History State
  const [deploying, setDeploying] = useState(false);
  const [deployedContracts, setDeployedContracts] = useState<DeployedContractRecord[]>(() => {
    try {
      const raw = localStorage.getItem(DEPLOYED_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as DeployedContractRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [selectedDeployedId, setSelectedDeployedId] = useState<string | null>(null);

  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => {
    try {
      const raw = localStorage.getItem(TX_HISTORY_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as TransactionRecord[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(DEPLOYED_STORAGE_KEY, JSON.stringify(deployedContracts));
    } catch {
      // ignore storage errors
    }
  }, [deployedContracts]);

  useEffect(() => {
    try {
      localStorage.setItem(TX_HISTORY_STORAGE_KEY, JSON.stringify(transactions));
    } catch {
      // ignore storage errors
    }
  }, [transactions]);

  // Console Drawer & RPC Probe State
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([
    {
      id: "init",
      level: "info",
      timestamp: new Date().toLocaleTimeString(),
      title: "TokenChains Studio initialized",
      detail: `HIMEX Smart Chain configured at ${HIMEX_DEFAULT_NETWORK.rpcUrl} (Chain ID ${HIMEX_DEFAULT_NETWORK.chainId}).`,
    },
  ]);

  const appendLog = useCallback(
    (level: ConsoleLogEntry["level"], title: string, detail?: string) => {
      setConsoleLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          level,
          timestamp: new Date().toLocaleTimeString(),
          title,
          detail,
        },
        ...prev.slice(0, 49),
      ]);
    },
    []
  );

  const [rpcProbe, setRpcProbe] = useState<RpcProbeStatus>({
    checking: false,
    reachable: null,
    chainId: null,
    blockNumber: null,
    latencyMs: null,
    error: null,
    checkedAt: null,
  });

  const handleProbeRpc = useCallback(
    async (rpcUrl: string) => {
      setRpcProbe((prev) => ({ ...prev, checking: true }));
      try {
        const res = await fetch("/api/network/probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rpcUrl }),
        });
        const data = (await res.json()) as {
          reachable?: boolean;
          chainId?: number;
          blockNumber?: number | null;
          latencyMs?: number;
          error?: string;
        };

        const nowStr = new Date().toLocaleTimeString();
        setRpcProbe({
          checking: false,
          reachable: Boolean(data.reachable),
          chainId: data.chainId ?? null,
          blockNumber: data.blockNumber ?? null,
          latencyMs: data.latencyMs ?? null,
          error: data.error ?? null,
          checkedAt: nowStr,
        });

        if (data.reachable) {
          appendLog(
            "success",
            `RPC reachable: ${rpcUrl}`,
            `Chain ID ${data.chainId} · Block #${data.blockNumber ?? 0} · ${data.latencyMs}ms`
          );
        } else {
          appendLog("warning", `RPC unreachable: ${rpcUrl}`, data.error || "No response");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Probe request failed";
        setRpcProbe({
          checking: false,
          reachable: false,
          chainId: null,
          blockNumber: null,
          latencyMs: null,
          error: msg,
          checkedAt: new Date().toLocaleTimeString(),
        });
        appendLog("warning", `RPC probe error for ${rpcUrl}`, msg);
      }
    },
    [appendLog]
  );

  // Sync Owner-configured fee overrides from backend on startup
  useEffect(() => {
    let active = true;
    fetch("/api/fees")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; fees?: Record<string, string> } | null) => {
        if (!active || !data?.ok || !data.fees) return;
        setFeeOverrides(data.fees);
        try {
          localStorage.setItem(FEE_OVERRIDES_KEY, JSON.stringify(data.fees));
        } catch {
          // ignore storage error
        }
      })
      .catch(() => {
        // fallback cleanly to local defaults
      });
    return () => {
      active = false;
    };
  }, []);

  // Owner-only fee update handler (requires signature from OWNER_FEE_WALLET)
  const handleUpdateChainFee = useCallback(
    async (chainId: number, rawFee: string): Promise<{ ok: boolean; error?: string }> => {
      if (!wallet.connected || !isOwnerWallet(wallet.address)) {
        return { ok: false, error: "Only the Owner wallet can edit creation fees." };
      }

      const cleanedFee = rawFee.trim();
      if (!/^\d+(\.\d{1,18})?$/.test(cleanedFee)) {
        return { ok: false, error: "Enter a valid non-negative numeric fee." };
      }

      try {
        const message = `TokenChains Studio Fee Update\nChain ID: ${chainId}\nFee: ${cleanedFee}\nTimestamp: ${Date.now()}`;
        const signature = await signMessage(message);

        const res = await fetch("/api/fees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chainId,
            feeNative: cleanedFee,
            message,
            signature,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          fees?: Record<string, string>;
          error?: string;
        };

        if (!res.ok || !data.ok || !data.fees) {
          return { ok: false, error: data.error || "Failed to update creation fee." };
        }

        setFeeOverrides(data.fees);
        try {
          localStorage.setItem(FEE_OVERRIDES_KEY, JSON.stringify(data.fees));
        } catch {
          // ignore storage error
        }

        const matched = networks.find((n) => n.chainId === chainId);
        appendLog(
          "success",
          `Updated creation fee on ${matched?.name ?? `Chain ${chainId}`}`,
          `Normal user fee set to ${cleanedFee} ${matched?.currencySymbol ?? ""}`
        );
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Fee update signature rejected.";
        return { ok: false, error: msg };
      }
    },
    [appendLog, networks, signMessage, wallet.address, wallet.connected]
  );

  // Real Solidity Compile Handler (passes all workspace files for import resolution)
  const compileSource = useCallback(
    async (fileName: string, sourceCode: string): Promise<boolean> => {
      setCompiling(true);
      try {
        const sourcesMap: Record<string, string> = {};
        for (const f of files) {
          sourcesMap[f.name] = f.content;
        }
        const res = await fetch("/api/compile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName,
            sourceCode,
            sources: sourcesMap,
            optimizerEnabled,
            optimizerRuns: 200,
          }),
        });
        const data = (await res.json()) as CompileResult;
        setCompileResult(data);
        setSelectedContractIndex(0);

        if (data.success) {
          const names = data.contracts.map((c) => c.contractName).join(", ");
          appendLog(
            "success",
            `Compiled ${fileName}`,
            `Contracts: ${names} (solc ${data.solcVersion?.split("+")[0] ?? "0.8"})`
          );
          return true;
        } else {
          const errText = data.errors[0]?.formattedMessage || "Solidity compilation error";
          appendLog("error", `Compilation failed for ${fileName}`, errText);
          return false;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Compiler server request failed";
        setCompileResult({
          success: false,
          errors: [{ severity: "error", formattedMessage: msg }],
          warnings: [],
          contracts: [],
        });
        appendLog("error", "Compiler request failed", msg);
        return false;
      } finally {
        setCompiling(false);
      }
    },
    [appendLog, files, optimizerEnabled]
  );

  const handleCompileFromCreator = useCallback(async () => {
    const id = sanitizeContractIdentifier(tokenConfig.contractName || tokenConfig.name);
    return compileSource(`contracts/${id}.sol`, generatedCode);
  }, [compileSource, generatedCode, tokenConfig.contractName, tokenConfig.name]);

  const handleCompileAndDeploy = useCallback(async () => {
    const ok = await handleCompileFromCreator();
    if (ok) {
      setActiveTab("deploy");
    }
  }, [handleCompileFromCreator]);

  const handleCompileActiveFile = useCallback(async () => {
    return compileSource(activeFile.name, activeFile.content);
  }, [activeFile.content, activeFile.name, compileSource]);

  // Deploy Contract Handler
  const handleDeploy = useCallback(
    async (compiled: CompiledContract, constructorArgs: unknown[] = []) => {
      if (!wallet.connected || !wallet.address) {
        setWalletModalOpen(true);
        return;
      }
      setDeploying(true);
      let pendingTxId = "";

      const targetChainId = wallet.chainId ?? activeNetwork.chainId;
      const feeInfo = resolveCreationFee(targetChainId, wallet.address, networks);

      try {
        const feeText = feeInfo.isOwnerExempt
          ? "0 (Owner Wallet Exempt)"
          : feeInfo.feeWei > 0n
            ? `${feeInfo.feeNative} ${feeInfo.symbol} → ${OWNER_FEE_WALLET}`
            : `0 ${feeInfo.symbol}`;

        appendLog(
          "info",
          `Submitting deployment for ${compiled.contractName}`,
          `Network: ${feeInfo.networkName} (Chain ID ${targetChainId}) · Creation Fee: ${feeText}`
        );

        const deployment = await deployContract(
          compiled.abi,
          compiled.bytecode,
          feeInfo.feeWei,
          constructorArgs
        );

        if (deployment.feeTxHash) {
          const feeTxRecord: TransactionRecord = {
            id: `fee-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            hash: deployment.feeTxHash,
            type: "fee",
            methodName: "creationFee()",
            contractAddress: "",
            contractName: compiled.contractName,
            from: wallet.address,
            to: OWNER_FEE_WALLET,
            valueSummary: `${feeInfo.feeNative} ${feeInfo.symbol}`,
            chainId: targetChainId,
            networkName: feeInfo.networkName,
            status: "confirmed",
            timestamp: new Date().toISOString(),
          };
          setTransactions((prev) => [feeTxRecord, ...prev]);
          appendLog(
            "success",
            `Creation fee sent (${feeInfo.feeNative} ${feeInfo.symbol})`,
            `Tx Hash: ${deployment.feeTxHash}`
          );
        }

        const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        pendingTxId = txId;

        const pendingTx: TransactionRecord = {
          id: txId,
          hash: deployment.txHash,
          type: "deploy",
          methodName: "constructor()",
          contractAddress: "",
          contractName: compiled.contractName,
          from: wallet.address,
          to: feeInfo.feeWei > 0n ? OWNER_FEE_WALLET : undefined,
          valueSummary:
            feeInfo.feeWei > 0n ? `${feeInfo.feeNative} ${feeInfo.symbol}` : undefined,
          chainId: targetChainId,
          networkName: feeInfo.networkName,
          status: "pending",
          timestamp: new Date().toISOString(),
        };
        setTransactions((prev) => [pendingTx, ...prev]);
        appendLog("info", "Deployment transaction broadcast", `Tx Hash: ${deployment.txHash}`);

        const receipt = await deployment.waitForReceipt();

        const deployedRecord: DeployedContractRecord = {
          id: `${receipt.address.toLowerCase()}-${Date.now()}`,
          contractName: compiled.contractName,
          address: receipt.address,
          txHash: deployment.txHash,
          chainId: targetChainId,
          networkName: feeInfo.networkName,
          deployer: wallet.address,
          abi: compiled.abi,
          deployedAt: new Date().toISOString(),
        };

        setDeployedContracts((prev) => [deployedRecord, ...prev]);
        setSelectedDeployedId(deployedRecord.id);

        setTransactions((prev) =>
          prev.map((item) =>
            item.id === txId
              ? {
                  ...item,
                  status: "confirmed",
                  contractAddress: receipt.address,
                  blockNumber: receipt.blockNumber,
                  gasUsed: receipt.gasUsed,
                }
              : item
          )
        );

        appendLog(
          "success",
          `Deployed ${compiled.contractName} at ${receipt.address}`,
          `Block #${receipt.blockNumber ?? "—"} · Gas Used: ${receipt.gasUsed ?? "—"}`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Contract deployment rejected or failed";
        if (pendingTxId) {
          setTransactions((prev) =>
            prev.map((item) =>
              item.id === pendingTxId
                ? { ...item, status: "failed", errorMessage: msg }
                : item
            )
          );
        }
        appendLog("error", `Deployment failed for ${compiled.contractName}`, msg);
      } finally {
        setDeploying(false);
      }
    },
    [activeNetwork.chainId, appendLog, deployContract, networks, wallet.address, wallet.chainId, wallet.connected]
  );

  // Contract Read/Write Execution Handler
  const handleExecuteMethod = useCallback(
    async ({
      contract,
      methodName,
      args,
      isWrite,
      valueSummary,
      toAddress,
      payableValueWei,
    }: {
      contract: DeployedContractRecord;
      methodName: string;
      args: unknown[];
      isWrite: boolean;
      valueSummary?: string;
      toAddress?: string;
      payableValueWei?: bigint;
    }) => {
      const res = await callContractMethod(
        contract.address,
        contract.abi,
        methodName,
        args,
        isWrite,
        payableValueWei
      );
      if (!res.isWrite) {
        appendLog("info", `Read ${contract.contractName}.${methodName}()`, String(res.result));
        return res.result;
      }

      const txType: TransactionType =
        methodName === "mint"
          ? "mint"
          : methodName === "burn" || methodName === "burnFrom"
            ? "burn"
            : methodName === "transfer" || methodName === "transferFrom"
              ? "transfer"
              : methodName === "approve"
                ? "approve"
                : "contract_call";

      const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const pendingTx: TransactionRecord = {
        id: txId,
        hash: res.txHash,
        type: txType,
        methodName: `${methodName}()`,
        contractAddress: contract.address,
        contractName: contract.contractName,
        from: wallet.address ?? "unknown",
        to: toAddress,
        valueSummary,
        chainId: wallet.chainId ?? activeNetwork.chainId,
        networkName: activeNetwork.name,
        status: "pending",
        timestamp: new Date().toISOString(),
      };
      setTransactions((prev) => [pendingTx, ...prev]);
      appendLog("info", `Submitted ${methodName}()`, `Tx Hash: ${res.txHash}`);

      try {
        const receipt = await res.waitForReceipt();
        setTransactions((prev) =>
          prev.map((item) =>
            item.id === txId
              ? {
                  ...item,
                  status: "confirmed",
                  blockNumber: receipt.blockNumber,
                  gasUsed: receipt.gasUsed,
                }
              : item
          )
        );
        appendLog(
          "success",
          `Confirmed ${methodName}()`,
          `Block #${receipt.blockNumber ?? "—"} · Gas: ${receipt.gasUsed ?? "—"}`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Transaction reverted";
        setTransactions((prev) =>
          prev.map((item) =>
            item.id === txId ? { ...item, status: "failed", errorMessage: msg } : item
          )
        );
        appendLog("error", `Failed ${methodName}()`, msg);
      }

      return res.txHash;
    },
    [activeNetwork.chainId, activeNetwork.name, appendLog, callContractMethod, wallet.address, wallet.chainId]
  );

  // Workspace File Operations
  const handleCreateFile = useCallback((path: string) => {
    const baseName = path.split("/").pop()?.replace(/\.sol$/, "") || "CustomToken";
    const contractIdent = sanitizeContractIdentifier(baseName);
    const starter = `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n\ncontract ${contractIdent} {\n    string public name = "${contractIdent}";\n}\n`;
    setFiles((prev) => {
      if (prev.some((f) => f.id === path)) return prev;
      return [...prev, { id: path, name: path, content: starter, isCustom: true }];
    });
    setActiveFileId(path);
    setActiveTab("ide");
  }, []);

  const handleDuplicateFile = useCallback(
    (id: string) => {
      const source = files.find((f) => f.id === id);
      if (!source) return;
      const base = source.name.replace(/\.sol$/, "");
      let candidate = `${base}Copy.sol`;
      let counter = 2;
      while (files.some((f) => f.id === candidate)) {
        candidate = `${base}Copy${counter}.sol`;
        counter += 1;
      }
      setFiles((prev) => [
        ...prev,
        { id: candidate, name: candidate, content: source.content, isCustom: true },
      ]);
      setActiveFileId(candidate);
      setActiveTab("ide");
      appendLog("info", `Copied ${source.name} to ${candidate}`);
    },
    [appendLog, files]
  );

  const handleImportGithubFiles = useCallback(
    (importedFiles: ImportedGithubFile[], repoLabel: string) => {
      if (importedFiles.length === 0) return;
      setFiles((prev) => {
        const next = [...prev];
        for (const item of importedFiles) {
          const targetPath = item.path.includes("/") ? item.path : `contracts/${item.path}`;
          const existingIdx = next.findIndex((f) => f.id === targetPath);
          const fileRecord: WorkspaceFile = {
            id: targetPath,
            name: targetPath,
            content: item.content,
            isCustom: true,
          };
          if (existingIdx >= 0) {
            next[existingIdx] = fileRecord;
          } else {
            next.push(fileRecord);
          }
        }
        return next;
      });
      const firstPath = importedFiles[0].path.includes("/")
        ? importedFiles[0].path
        : `contracts/${importedFiles[0].path}`;
      setActiveFileId(firstPath);
      setActiveTab("ide");
      setSidebarPanel("explorer");
      appendLog(
        "success",
        `Imported ${importedFiles.length} file(s) from ${repoLabel}`,
        importedFiles.map((f) => f.path).join(", ")
      );
    },
    [appendLog]
  );

  const handleDeleteFile = useCallback(
    (id: string) => {
      setFiles((prev) => prev.filter((f) => f.id !== id));
      if (activeFileId === id) {
        setActiveFileId("contracts/HimexToken.sol");
      }
    },
    [activeFileId]
  );

  const handleCopyArtifact = async (kind: "abi" | "bytecode", content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedArtifact(kind);
    setTimeout(() => setCopiedArtifact(null), 1500);
  };

  const activeCompiledContract = compileResult?.contracts[selectedContractIndex] ?? null;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F17] text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-800 bg-[#0B0F17]/95 backdrop-blur px-6 py-3.5">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab("creator")}
          className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 text-left"
        >
          TokenChains Studio
        </button>

        {/* Zone 2: 4 single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: "creator", label: "Token Creator" },
              { id: "ide", label: "Solidity IDE" },
              { id: "deploy", label: "Deploy & Run" },
              { id: "transactions", label: "Transactions" },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "border-blue-500 text-slate-100"
                    : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary CTA button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              wallet.connected && wallet.address
                ? "border border-slate-700 bg-[#111827] text-slate-100 hover:border-blue-500/60"
                : "bg-blue-600 text-white hover:bg-blue-500"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            {wallet.connected && wallet.address
              ? `${wallet.walletName || "Wallet"} · ${formatShortAddress(wallet.address)}`
              : "Connect Wallet"}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip (below header, hidden on md+) */}
      <div className="flex md:hidden items-center gap-1 overflow-x-auto border-b border-slate-800 bg-[#0E131E] px-4 py-2">
        {(
          [
            { id: "creator", label: "Creator" },
            { id: "ide", label: "IDE" },
            { id: "deploy", label: "Deploy" },
            { id: "transactions", label: "Transactions" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Remix Workbench */}
      <div className="flex flex-1 min-h-0">
        <div className="hidden lg:flex">
          <RemixSidebar
            activePanel={sidebarPanel}
            onSelectPanel={setSidebarPanel}
            files={files}
            activeFileId={activeFile.id}
            onSelectFile={(id) => {
              setActiveFileId(id);
              setActiveTab("ide");
            }}
            onCreateFile={handleCreateFile}
            onDuplicateFile={handleDuplicateFile}
            onDeleteFile={handleDeleteFile}
            onOpenGithubImport={() => setGithubModalOpen(true)}
            compileResult={compileResult}
            compiling={compiling}
            optimizerEnabled={optimizerEnabled}
            onToggleOptimizer={setOptimizerEnabled}
            onCompile={() => void handleCompileActiveFile()}
            activeNetwork={activeNetwork}
            rpcProbe={rpcProbe}
            onProbeRpc={handleProbeRpc}
            onOpenWalletModal={() => setWalletModalOpen(true)}
            onJumpToDeploy={() => setActiveTab("deploy")}
          />
        </div>

        <main className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
            {activeTab === "creator" && (
              <TokenCreatorView
                config={tokenConfig}
                generatedCode={generatedCode}
                onChangeConfig={handleTokenConfigChange}
                onCompile={handleCompileFromCreator}
                onCompileAndDeploy={handleCompileAndDeploy}
                onOpenInIde={() => {
                  setActiveFileId("contracts/HimexToken.sol");
                  setActiveTab("ide");
                }}
                compiling={compiling}
                compileResult={compileResult}
                activeNetwork={activeNetwork}
                networks={networks}
                walletAddress={wallet.address}
                walletChainId={wallet.chainId}
                onUpdateChainFee={handleUpdateChainFee}
              />
            )}

            {activeTab === "ide" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-100">
                      Solidity IDE
                    </h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>{activeFile.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>Optimizer {optimizerEnabled ? "On (200 runs)" : "Off"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeNetwork.name}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGithubModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-blue-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 text-blue-400" />
                      Import from GitHub
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateFile(activeFile.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy File
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("deploy")}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                    >
                      Go to Deploy &amp; Run
                    </button>
                  </div>
                </div>

                {/* File Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto pb-1">
                  {files.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => setActiveFileId(file.id)}
                      className={`rounded-lg px-3 py-1.5 font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                        file.id === activeFile.id
                          ? "bg-[#111827] border border-slate-700 text-slate-100"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {file.name.split("/").pop()}
                    </button>
                  ))}
                </div>

                <SolidityEditor
                  fileName={activeFile.name}
                  code={activeFile.content}
                  onChange={(nextCode) => {
                    setFiles((prev) =>
                      prev.map((f) => (f.id === activeFile.id ? { ...f, content: nextCode } : f))
                    );
                  }}
                  onCompile={() => void handleCompileActiveFile()}
                  compiling={compiling}
                />

                {/* ABI & Bytecode Output */}
                {activeCompiledContract && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-200">
                          Contract ABI ({activeCompiledContract.contractName})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyArtifact(
                              "abi",
                              JSON.stringify(activeCompiledContract.abi, null, 2)
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
                        >
                          {copiedArtifact === "abi" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy ABI
                        </button>
                      </div>
                      <pre className="max-h-48 overflow-auto rounded-lg bg-[#0B0F17] p-3 font-mono text-[11px] text-slate-300">
                        {JSON.stringify(activeCompiledContract.abi, null, 2)}
                      </pre>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-200">
                          EVM Bytecode ({(activeCompiledContract.bytecode.length / 2 - 1).toLocaleString()} bytes)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyArtifact("bytecode", activeCompiledContract.bytecode)
                          }
                          className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
                        >
                          {copiedArtifact === "bytecode" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy Bytecode
                        </button>
                      </div>
                      <pre className="max-h-48 overflow-auto rounded-lg bg-[#0B0F17] p-3 font-mono text-[11px] text-slate-400 break-all whitespace-pre-wrap">
                        {activeCompiledContract.bytecode}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === "deploy" && (
              <DeployInteractView
                wallet={wallet}
                activeNetwork={activeNetwork}
                networks={networks}
                compiledContracts={compileResult?.contracts ?? []}
                selectedContractIndex={selectedContractIndex}
                onSelectContractIndex={setSelectedContractIndex}
                deployedContracts={deployedContracts}
                selectedDeployedId={selectedDeployedId}
                onSelectDeployedId={setSelectedDeployedId}
                onAddLoadedContract={(record) => {
                  setDeployedContracts((prev) => [record, ...prev]);
                  setSelectedDeployedId(record.id);
                  appendLog(
                    "info",
                    `Attached contract ${record.contractName}`,
                    `Address: ${record.address}`
                  );
                }}
                onDeploy={handleDeploy}
                onCancelDeploy={cancelPendingTx}
                deploying={deploying}
                onExecuteMethod={handleExecuteMethod}
                onOpenWalletModal={() => setWalletModalOpen(true)}
                onSwitchNetwork={async () => {
                  const res = await switchOrAddNetwork(activeNetwork);
                  if (res.ok) {
                    appendLog("success", `Switched wallet to ${activeNetwork.name}`);
                  } else {
                    appendLog("error", "Network switch failed", res.error);
                  }
                }}
                onCompileCurrent={handleCompileFromCreator}
                onUpdateChainFee={handleUpdateChainFee}
              />
            )}

            {activeTab === "transactions" && (
              <TransactionHistoryView
                transactions={transactions}
                networks={networks}
                onClearHistory={() => {
                  setTransactions([]);
                  appendLog("info", "Cleared local transaction history");
                }}
                onGoToDeploy={() => setActiveTab("deploy")}
              />
            )}
          </div>

          {/* IDE Console Output Drawer */}
          <section className="border-t border-slate-800 bg-[#0E131E]">
            <button
              type="button"
              onClick={() => setConsoleOpen((v) => !v)}
              className="flex w-full items-center justify-between px-6 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800/40 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-slate-400" />
                Console Output
                <span className="text-slate-500 tabular-nums">({consoleLogs.length})</span>
              </span>
              {consoleOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>

            {consoleOpen && (
              <div className="max-h-44 overflow-y-auto border-t border-slate-800/80 px-6 py-2.5 space-y-1.5 font-mono text-xs">
                {consoleLogs.map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-baseline gap-2 leading-relaxed">
                    <span className="text-slate-500 tabular-nums shrink-0">{entry.timestamp}</span>
                    <span
                      className={
                        entry.level === "success"
                          ? "text-emerald-400 font-medium"
                          : entry.level === "error"
                            ? "text-red-400 font-medium"
                            : entry.level === "warning"
                              ? "text-amber-400 font-medium"
                              : "text-blue-400 font-medium"
                      }
                    >
                      {entry.title}
                    </span>
                    {entry.detail && (
                      <span className="text-slate-400 break-all">{entry.detail}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Multi-Wallet, WalletConnect & HIMEX Smart Chain Modal */}
      <WalletNetworkModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        wallet={wallet}
        wcProjectId={wcProjectId}
        onSaveWcProjectId={saveWcProjectId}
        onConnectInjected={async (kind) => {
          const res = await connectInjectedWallet(kind);
          if (res.ok) {
            appendLog("success", `${res.walletName} connected`, `Account ${res.address}`);
          }
          return res;
        }}
        onConnectWalletConnect={async (id, useOfficialModal = true) => {
          const res = await connectWalletConnect(id, useOfficialModal);
          if (res.ok) {
            appendLog("success", "WalletConnect paired", `Account ${res.address}`);
          } else if (res.error) {
            appendLog("warning", "WalletConnect pairing ended", res.error);
          }
          return res;
        }}
        onCancelWalletConnect={cancelWalletConnect}
        onDisconnect={async () => {
          await disconnect();
          appendLog("info", "Wallet disconnected");
        }}
        networks={networks}
        activeNetwork={activeNetwork}
        onSelectNetwork={(net) => setSelectedNetworkId(net.id)}
        onUpdateTataServiceNetwork={updateHimexNetwork}
        onAddCustomNetwork={handleAddCustomNetwork}
        onRemoveCustomNetwork={handleRemoveCustomNetwork}
        onSwitchOrAddNetwork={switchOrAddNetwork}
        rpcProbe={rpcProbe}
        onProbeRpc={handleProbeRpc}
        onUpdateChainFee={handleUpdateChainFee}
        onClearError={clearError}
      />

      <GitHubImportModal
        open={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        onImportFiles={handleImportGithubFiles}
      />
    </div>
  );
}
