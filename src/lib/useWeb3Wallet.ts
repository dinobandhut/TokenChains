import { useCallback, useEffect, useRef, useState } from "react";
import {
  BrowserProvider,
  Contract,
  ContractFactory,
  Eip1193Provider,
  JsonRpcProvider,
  formatEther,
  toQuantity,
} from "ethers";
import QRCode from "qrcode";
import { NetworkConfig, WalletKind } from "../types/web3";
import { OWNER_FEE_WALLET, PRESET_NETWORKS, isOwnerWallet, toChainIdHex } from "./networks";

type InjectedEthereumProvider = Eip1193Provider & {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  disconnect?: () => Promise<void>;
  isMetaMask?: boolean;
  isBraveWallet?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isBinance?: boolean;
  isOkxWallet?: boolean;
  isOKExWallet?: boolean;
  isBitKeep?: boolean;
  isBitgetWallet?: boolean;
  isPhantom?: boolean;
  providers?: InjectedEthereumProvider[];
};

interface Eip6963ProviderDetail {
  info: {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
  };
  provider: InjectedEthereumProvider;
}

declare global {
  interface Window {
    ethereum?: InjectedEthereumProvider;
    okxwallet?: InjectedEthereumProvider;
    bitkeep?: { ethereum?: InjectedEthereumProvider };
    phantom?: { ethereum?: InjectedEthereumProvider };
    BinanceChain?: InjectedEthereumProvider;
  }
}

export interface WalletState {
  connected: boolean;
  walletKind: WalletKind | null;
  walletName: string | null;
  address: string | null;
  chainId: number | null;
  balanceFormatted: string | null;
  connecting: boolean;
  error: string | null;
  hasMetaMaskExtension: boolean;
  detectedKinds: WalletKind[];
  wcUri: string | null;
  wcQrDataUrl: string | null;
}

const WALLET_LABELS: Record<WalletKind, string> = {
  metamask: "MetaMask",
  walletconnect: "WalletConnect",
  trust: "Trust Wallet",
  coinbase: "Coinbase Wallet",
  binance: "Binance Wallet",
  okx: "OKX Wallet",
  bitget: "Bitget Wallet",
  phantom: "Phantom",
  injected: "Browser Wallet",
};

const WC_PROJECT_ID_STORAGE_KEY = "tokenchains_wc_project_id";
const DEFAULT_WC_PROJECT_ID = "b975525d04c279d5214e35c6fbb85b4a";

function matchProviderKind(detail: Eip6963ProviderDetail): WalletKind | null {
  const rdns = detail.info.rdns.toLowerCase();
  const name = detail.info.name.toLowerCase();
  if (rdns.includes("metamask") || name.includes("metamask")) return "metamask";
  if (rdns.includes("trust") || name.includes("trust")) return "trust";
  if (rdns.includes("coinbase") || name.includes("coinbase")) return "coinbase";
  if (rdns.includes("binance") || name.includes("binance")) return "binance";
  if (rdns.includes("okex") || rdns.includes("okx") || name.includes("okx")) return "okx";
  if (rdns.includes("bitget") || rdns.includes("bitkeep") || name.includes("bitget")) return "bitget";
  if (rdns.includes("phantom") || name.includes("phantom")) return "phantom";
  return null;
}

export function useWeb3Wallet(activeNetwork: NetworkConfig) {
  const [state, setState] = useState<WalletState>({
    connected: false,
    walletKind: null,
    walletName: null,
    address: null,
    chainId: null,
    balanceFormatted: null,
    connecting: false,
    error: null,
    hasMetaMaskExtension: false,
    detectedKinds: [],
    wcUri: null,
    wcQrDataUrl: null,
  });

  const [wcProjectId, setWcProjectIdState] = useState<string>(() => {
    const envId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined;
    if (envId && envId.trim()) return envId.trim();
    try {
      return localStorage.getItem(WC_PROJECT_ID_STORAGE_KEY) || DEFAULT_WC_PROJECT_ID;
    } catch {
      return DEFAULT_WC_PROJECT_ID;
    }
  });

  const rawProviderRef = useRef<InjectedEthereumProvider | null>(null);
  const eip6963ProvidersRef = useRef<Eip6963ProviderDetail[]>([]);
  const pendingTxAbortRef = useRef<(() => void) | null>(null);

  const saveWcProjectId = useCallback((id: string) => {
    const trimmed = id.trim() || DEFAULT_WC_PROJECT_ID;
    setWcProjectIdState(trimmed);
    try {
      localStorage.setItem(WC_PROJECT_ID_STORAGE_KEY, trimmed);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const getInjectedProvider = useCallback((kind: WalletKind): InjectedEthereumProvider | null => {
    const eip6963Match = eip6963ProvidersRef.current.find(
      (item) => matchProviderKind(item) === kind
    );
    if (eip6963Match) return eip6963Match.provider;

    if (typeof window === "undefined") return null;

    if (kind === "okx" && window.okxwallet) return window.okxwallet;
    if (kind === "bitget" && window.bitkeep?.ethereum) return window.bitkeep.ethereum;
    if (kind === "phantom" && window.phantom?.ethereum) return window.phantom.ethereum;
    if (kind === "binance" && window.BinanceChain) return window.BinanceChain;

    const eth = window.ethereum;
    if (!eth) return null;

    const candidates = Array.isArray(eth.providers) && eth.providers.length > 0 ? eth.providers : [eth];
    for (const p of candidates) {
      if (kind === "metamask" && p.isMetaMask && !p.isTrust && !p.isCoinbaseWallet && !p.isBraveWallet) {
        return p;
      }
      if (kind === "trust" && (p.isTrust || p.isTrustWallet)) return p;
      if (kind === "coinbase" && p.isCoinbaseWallet) return p;
      if (kind === "binance" && p.isBinance) return p;
      if (kind === "okx" && (p.isOkxWallet || p.isOKExWallet)) return p;
      if (kind === "bitget" && (p.isBitKeep || p.isBitgetWallet)) return p;
      if (kind === "phantom" && p.isPhantom) return p;
    }

    if (kind === "metamask" && eth.isMetaMask) return eth;
    if (kind === "injected") return eth;
    return null;
  }, []);

  const computeDetectedKinds = useCallback((): WalletKind[] => {
    const kinds: WalletKind[] = [
      "metamask",
      "trust",
      "coinbase",
      "binance",
      "okx",
      "bitget",
      "phantom",
    ];
    return kinds.filter((k) => Boolean(getInjectedProvider(k)));
  }, [getInjectedProvider]);

  useEffect(() => {
    const syncDetected = () => {
      const detected = computeDetectedKinds();
      setState((prev) => ({
        ...prev,
        detectedKinds: detected,
        hasMetaMaskExtension: detected.includes("metamask"),
      }));
    };

    const onAnnounce = (event: Event) => {
      const customEvent = event as CustomEvent<Eip6963ProviderDetail>;
      if (!customEvent.detail?.info?.uuid) return;
      const exists = eip6963ProvidersRef.current.some(
        (p) => p.info.uuid === customEvent.detail.info.uuid
      );
      if (!exists) {
        eip6963ProvidersRef.current.push(customEvent.detail);
      }
      syncDetected();
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    syncDetected();

    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
    };
  }, [computeDetectedKinds]);

  const refreshAccountMetrics = useCallback(async (provider: Eip1193Provider, address: string) => {
    try {
      const browserProvider = new BrowserProvider(provider);
      const [network, balance] = await Promise.all([
        browserProvider.getNetwork(),
        browserProvider.getBalance(address),
      ]);
      setState((prev) => ({
        ...prev,
        chainId: Number(network.chainId),
        balanceFormatted: Number(formatEther(balance)).toFixed(4),
      }));
    } catch {
      // Keep existing state if balance RPC fails temporarily
    }
  }, []);

  const attachProviderListeners = useCallback(
    (provider: InjectedEthereumProvider) => {
      if (!provider.on) return;

      const handleAccountsChanged = (...args: unknown[]) => {
        const accounts = (args[0] as string[]) ?? [];
        if (!accounts.length) {
          rawProviderRef.current = null;
          setState((prev) => ({
            ...prev,
            connected: false,
            walletKind: null,
            walletName: null,
            address: null,
            chainId: null,
            balanceFormatted: null,
          }));
          return;
        }
        const nextAddress = accounts[0];
        setState((prev) => ({ ...prev, address: nextAddress }));
        void refreshAccountMetrics(provider, nextAddress);
      };

      const handleChainChanged = (...args: unknown[]) => {
        const hex = args[0] as string;
        const parsed = typeof hex === "string" ? Number.parseInt(hex, 16) : Number(hex);
        setState((prev) => ({ ...prev, chainId: Number.isNaN(parsed) ? prev.chainId : parsed }));
        setState((prev) => {
          if (prev.address) {
            void refreshAccountMetrics(provider, prev.address);
          }
          return prev;
        });
      };

      const handleDisconnect = () => {
        rawProviderRef.current = null;
        setState((prev) => ({
          ...prev,
          connected: false,
          walletKind: null,
          walletName: null,
          address: null,
          chainId: null,
          balanceFormatted: null,
          wcUri: null,
          wcQrDataUrl: null,
        }));
      };

      provider.on("accountsChanged", handleAccountsChanged);
      provider.on("chainChanged", handleChainChanged);
      provider.on("disconnect", handleDisconnect);
    },
    [refreshAccountMetrics]
  );

  const connectInjectedWallet = useCallback(
    async (kind: WalletKind) => {
      const provider = getInjectedProvider(kind) ?? (kind === "metamask" ? window.ethereum ?? null : null);
      const label = WALLET_LABELS[kind] || "Browser Wallet";

      if (!provider) {
        const msg = `${label} extension was not detected in this browser. Open via its mobile DApp browser or connect with WalletConnect.`;
        setState((prev) => ({ ...prev, error: msg }));
        return { ok: false as const, error: msg };
      }

      setState((prev) => ({ ...prev, connecting: true, error: null }));
      try {
        const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
        if (!accounts || accounts.length === 0) {
          throw new Error(`No account authorized in ${label}.`);
        }

        rawProviderRef.current = provider;
        attachProviderListeners(provider);

        const browserProvider = new BrowserProvider(provider);
        const [network, balance] = await Promise.all([
          browserProvider.getNetwork(),
          browserProvider.getBalance(accounts[0]),
        ]);

        setState((prev) => ({
          ...prev,
          connected: true,
          walletKind: kind,
          walletName: label,
          address: accounts[0],
          chainId: Number(network.chainId),
          balanceFormatted: Number(formatEther(balance)).toFixed(4),
          connecting: false,
          error: null,
        }));
        return { ok: true as const, address: accounts[0], chainId: Number(network.chainId), walletName: label };
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Failed to connect ${label}.`;
        setState((prev) => ({ ...prev, connecting: false, error: msg }));
        return { ok: false as const, error: msg };
      }
    },
    [attachProviderListeners, getInjectedProvider]
  );

  const connectMetaMask = useCallback(async () => {
    return connectInjectedWallet("metamask");
  }, [connectInjectedWallet]);

  const connectWalletConnect = useCallback(
    async (overrideProjectId?: string, useOfficialModal = true) => {
      const effectiveProjectId = (overrideProjectId ?? wcProjectId).trim() || DEFAULT_WC_PROJECT_ID;

      if (overrideProjectId && overrideProjectId.trim()) {
        saveWcProjectId(overrideProjectId);
      }

      setState((prev) => ({
        ...prev,
        connecting: true,
        error: null,
        wcUri: null,
        wcQrDataUrl: null,
      }));

      try {
        const { default: EthereumProvider } = await import("@walletconnect/ethereum-provider");
        const rpcMap: Record<number, string> = {};
        for (const preset of PRESET_NETWORKS) {
          rpcMap[preset.chainId] = preset.rpcUrl;
        }
        rpcMap[activeNetwork.chainId] = activeNetwork.rpcUrl;

        const optionalChains = Array.from(
          new Set([810161, 1, 56, 137, 42161, 8453, 10, 43114, 250, 59144, 534352, 11155111, 97, 80002])
        );

        const wcProvider = await EthereumProvider.init({
          projectId: effectiveProjectId,
          chains: [activeNetwork.chainId],
          optionalChains,
          rpcMap,
          showQrModal: useOfficialModal,
          qrModalOptions: {
            themeMode: "dark",
            enableExplorer: true,
            themeVariables: {
              "--wcm-z-index": "99999",
            },
          },
          metadata: {
            name: "TokenChains Studio",
            description: "ERC-20 Token Creator & Solidity IDE for HIMEX Smart Chain",
            url: typeof window !== "undefined" ? window.location.origin : "https://rpchimex.duckdns.org/rpc",
            icons: activeNetwork.iconUrl ? [activeNetwork.iconUrl] : [],
          },
        });

        if (!useOfficialModal) {
          wcProvider.on("display_uri", async (uri: string) => {
            try {
              const qrUrl = await QRCode.toDataURL(uri, {
                width: 240,
                margin: 2,
                color: { dark: "#0f172a", light: "#ffffff" },
              });
              setState((prev) => ({ ...prev, wcUri: uri, wcQrDataUrl: qrUrl }));
            } catch {
              setState((prev) => ({ ...prev, wcUri: uri, wcQrDataUrl: null }));
            }
          });
        }

        await wcProvider.connect();

        const accounts = (await wcProvider.request({ method: "eth_accounts" })) as string[];
        if (!accounts || accounts.length === 0) {
          throw new Error("WalletConnect connected without an active account.");
        }

        const typedProvider = wcProvider as unknown as InjectedEthereumProvider;
        rawProviderRef.current = typedProvider;
        attachProviderListeners(typedProvider);

        const browserProvider = new BrowserProvider(typedProvider);
        const [network, balance] = await Promise.all([
          browserProvider.getNetwork(),
          browserProvider.getBalance(accounts[0]),
        ]);

        setState((prev) => ({
          ...prev,
          connected: true,
          walletKind: "walletconnect",
          walletName: "WalletConnect",
          address: accounts[0],
          chainId: Number(network.chainId),
          balanceFormatted: Number(formatEther(balance)).toFixed(4),
          connecting: false,
          wcUri: null,
          wcQrDataUrl: null,
          error: null,
        }));

        return { ok: true as const, address: accounts[0], chainId: Number(network.chainId) };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "WalletConnect pairing failed or was cancelled.";
        setState((prev) => ({
          ...prev,
          connecting: false,
          wcUri: null,
          wcQrDataUrl: null,
          error: msg,
        }));
        return { ok: false as const, error: msg };
      }
    },
    [activeNetwork.chainId, activeNetwork.rpcUrl, attachProviderListeners, saveWcProjectId, wcProjectId]
  );

  const cancelWalletConnect = useCallback(() => {
    setState((prev) => ({
      ...prev,
      connecting: false,
      wcUri: null,
      wcQrDataUrl: null,
    }));
  }, []);

  const disconnect = useCallback(async () => {
    try {
      if (rawProviderRef.current?.disconnect) {
        await rawProviderRef.current.disconnect();
      }
    } catch {
      // Ignore provider disconnect cleanup errors
    }
    rawProviderRef.current = null;
    setState((prev) => ({
      ...prev,
      connected: false,
      walletKind: null,
      walletName: null,
      address: null,
      chainId: null,
      balanceFormatted: null,
      wcUri: null,
      wcQrDataUrl: null,
      error: null,
    }));
  }, []);

  const switchOrAddNetwork = useCallback(async (network: NetworkConfig) => {
    const provider = rawProviderRef.current ?? getInjectedProvider("metamask") ?? getInjectedProvider("injected");
    if (!provider) {
      return { ok: false as const, error: "Connect a wallet first to switch networks." };
    }

    const chainIdHex = toChainIdHex(network.chainId);
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainIdHex }],
      });
      if (state.address) {
        void refreshAccountMetrics(provider, state.address);
      }
      return { ok: true as const };
    } catch (switchErr) {
      const code = (switchErr as { code?: number })?.code;
      if (code === 4902 || (switchErr instanceof Error && switchErr.message.includes("Unrecognized chain"))) {
        try {
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: chainIdHex,
                chainName: network.name,
                nativeCurrency: {
                  name: network.currencyName,
                  symbol: network.currencySymbol,
                  decimals: network.decimals,
                },
                rpcUrls: [network.rpcUrl],
                blockExplorerUrls: network.explorerUrl ? [network.explorerUrl] : undefined,
                iconUrls: network.iconUrl ? [network.iconUrl] : undefined,
              },
            ],
          });
          if (state.address) {
            void refreshAccountMetrics(provider, state.address);
          }
          return { ok: true as const };
        } catch (addErr) {
          const msg = addErr instanceof Error ? addErr.message : "Could not add network to wallet.";
          return { ok: false as const, error: msg };
        }
      }
      const msg = switchErr instanceof Error ? switchErr.message : "Network switch rejected.";
      return { ok: false as const, error: msg };
    }
  }, [getInjectedProvider, refreshAccountMetrics, state.address]);

  const cancelPendingTx = useCallback(() => {
    if (pendingTxAbortRef.current) {
      pendingTxAbortRef.current();
      pendingTxAbortRef.current = null;
    }
  }, []);

  const requestWalletWithTimeout = useCallback(
    async <T,>(
      provider: Eip1193Provider,
      method: string,
      params: unknown[],
      timeoutMs = 90_000
    ): Promise<T> => {
      return new Promise<T>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          pendingTxAbortRef.current = null;
          reject(
            new Error(
              "Wallet confirmation timed out (90s). Open your wallet app to approve or tap Deploy again."
            )
          );
        }, timeoutMs);

        pendingTxAbortRef.current = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error("Transaction request cancelled by user."));
        };

        provider
          .request({ method, params })
          .then((res) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            pendingTxAbortRef.current = null;
            resolve(res as T);
          })
          .catch((err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            pendingTxAbortRef.current = null;
            reject(err);
          });
      });
    },
    []
  );

  const deployContract = useCallback(
    async (
      abi: Record<string, unknown>[],
      bytecode: string,
      feeWei: bigint = 0n,
      constructorArgs: unknown[] = []
    ) => {
      const provider = rawProviderRef.current;
      if (!provider || !state.connected || !state.address) {
        throw new Error("Wallet is not connected. Connect a wallet before deploying.");
      }

      // Ensure wallet is on the selected active network before requesting signature
      try {
        const currentChainHex = (await provider.request({ method: "eth_chainId" })) as string;
        const currentChainNum =
          typeof currentChainHex === "string"
            ? Number.parseInt(currentChainHex, 16)
            : Number(currentChainHex);
        if (!Number.isNaN(currentChainNum) && currentChainNum !== activeNetwork.chainId) {
          const switched = await switchOrAddNetwork(activeNetwork);
          if (!switched.ok) {
            throw new Error(
              `Wallet is on Chain ID ${currentChainNum}, but ${activeNetwork.name} (${activeNetwork.chainId}) is required. Please switch network in your wallet app.`
            );
          }
        }
      } catch (chainErr) {
        if (chainErr instanceof Error && chainErr.message.includes("Chain ID")) {
          throw chainErr;
        }
      }

      const rpcProvider = activeNetwork.rpcUrl
        ? new JsonRpcProvider(activeNetwork.rpcUrl)
        : new BrowserProvider(provider);

      const effectiveFeeWei = isOwnerWallet(state.address) ? 0n : feeWei;
      const ctor = abi.find((item) => item.type === "constructor");
      const isPayableCtor = ctor?.stateMutability === "payable";

      let feeTxHash: string | undefined;
      if (effectiveFeeWei > 0n && !isPayableCtor) {
        const feePayload: Record<string, string> = {
          from: state.address,
          to: OWNER_FEE_WALLET,
          value: toQuantity(effectiveFeeWei),
        };
        try {
          const feeGas = await rpcProvider.estimateGas({
            from: state.address,
            to: OWNER_FEE_WALLET,
            value: effectiveFeeWei,
          });
          feePayload.gas = toQuantity((feeGas * 120n) / 100n);
        } catch {
          feePayload.gas = toQuantity(21_000n);
        }
        feeTxHash = await requestWalletWithTimeout<string>(provider, "eth_sendTransaction", [
          feePayload,
        ]);
        await rpcProvider.waitForTransaction(feeTxHash, 1, 90_000);
      }

      const factory = new ContractFactory(abi, bytecode);
      const deployTxReq =
        effectiveFeeWei > 0n && isPayableCtor
          ? await factory.getDeployTransaction(...constructorArgs, { value: effectiveFeeWei })
          : await factory.getDeployTransaction(...constructorArgs);

      if (!deployTxReq.data) {
        throw new Error("Compiled contract bytecode is missing.");
      }

      const txPayload: Record<string, string> = {
        from: state.address,
        data: deployTxReq.data,
      };

      if (effectiveFeeWei > 0n && isPayableCtor) {
        txPayload.value = toQuantity(effectiveFeeWei);
      }

      try {
        const [estimatedGas, feeData] = await Promise.all([
          rpcProvider.estimateGas({
            from: state.address,
            data: deployTxReq.data,
            value: effectiveFeeWei > 0n && isPayableCtor ? effectiveFeeWei : undefined,
          }),
          rpcProvider.getFeeData(),
        ]);
        txPayload.gas = toQuantity((estimatedGas * 125n) / 100n);
        if (feeData.gasPrice) {
          txPayload.gasPrice = toQuantity(feeData.gasPrice);
        }
      } catch (estErr) {
        const msg = estErr instanceof Error ? estErr.message : String(estErr);
        if (msg.toLowerCase().includes("insufficient funds")) {
          throw new Error(
            `Insufficient ${activeNetwork.currencySymbol} balance for gas on ${activeNetwork.name}.`
          );
        }
        // Fallback gas limit if RPC estimate fails temporarily
        txPayload.gas = toQuantity(3_500_000n);
      }

      const txHash = await requestWalletWithTimeout<string>(provider, "eth_sendTransaction", [
        txPayload,
      ]);

      return {
        txHash,
        feeTxHash,
        waitForReceipt: async () => {
          const receipt = await rpcProvider.waitForTransaction(txHash, 1, 120_000);
          if (!receipt) {
            throw new Error(
              `Transaction ${txHash} was broadcast, but receipt confirmation timed out. Check Explorer.`
            );
          }
          if (receipt.status === 0) {
            throw new Error(`Deployment transaction reverted on-chain (${txHash}).`);
          }
          const deployedAddress = receipt.contractAddress;
          if (!deployedAddress) {
            throw new Error(`No contractAddress returned in receipt for ${txHash}.`);
          }
          void refreshAccountMetrics(provider, state.address!);
          return {
            address: deployedAddress,
            blockNumber: receipt.blockNumber,
            gasUsed: receipt.gasUsed?.toString(),
          };
        },
      };
    },
    [
      activeNetwork,
      refreshAccountMetrics,
      requestWalletWithTimeout,
      state.address,
      state.connected,
      switchOrAddNetwork,
    ]
  );

  const callContractMethod = useCallback(
    async (
      contractAddress: string,
      abi: Record<string, unknown>[],
      methodName: string,
      args: unknown[],
      isWrite: boolean,
      payableValueWei?: bigint
    ) => {
      const provider = rawProviderRef.current;
      if (!provider || !state.connected || !state.address) {
        throw new Error("Connect your wallet to interact with deployed contracts.");
      }

      const rpcProvider = activeNetwork.rpcUrl
        ? new JsonRpcProvider(activeNetwork.rpcUrl)
        : new BrowserProvider(provider);

      if (isWrite) {
        const contract = new Contract(contractAddress, abi, rpcProvider);
        const populated =
          payableValueWei && payableValueWei > 0n
            ? await contract[methodName].populateTransaction(...args, { value: payableValueWei })
            : await contract[methodName].populateTransaction(...args);

        const txPayload: Record<string, string> = {
          from: state.address,
          to: contractAddress,
          data: populated.data,
        };
        if (payableValueWei && payableValueWei > 0n) {
          txPayload.value = toQuantity(payableValueWei);
        }
        try {
          const [estimatedGas, feeData] = await Promise.all([
            rpcProvider.estimateGas({
              from: state.address,
              to: contractAddress,
              data: populated.data,
              value: payableValueWei && payableValueWei > 0n ? payableValueWei : undefined,
            }),
            rpcProvider.getFeeData(),
          ]);
          txPayload.gas = toQuantity((estimatedGas * 125n) / 100n);
          if (feeData.gasPrice) {
            txPayload.gasPrice = toQuantity(feeData.gasPrice);
          }
        } catch {
          // Let wallet estimate if pre-estimation failed
        }

        const txHash = await requestWalletWithTimeout<string>(provider, "eth_sendTransaction", [
          txPayload,
        ]);

        return {
          isWrite: true as const,
          txHash,
          waitForReceipt: async () => {
            const receipt = await rpcProvider.waitForTransaction(txHash, 1, 120_000);
            if (state.address && rawProviderRef.current) {
              void refreshAccountMetrics(rawProviderRef.current, state.address);
            }
            return {
              blockNumber: receipt?.blockNumber as number | undefined,
              gasUsed: receipt?.gasUsed?.toString() as string | undefined,
            };
          },
        };
      } else {
        const contract = new Contract(contractAddress, abi, rpcProvider);
        const result = await contract[methodName](...args);
        return {
          isWrite: false as const,
          result,
        };
      }
    },
    [activeNetwork.rpcUrl, refreshAccountMetrics, requestWalletWithTimeout, state.address, state.connected]
  );

  const signMessage = useCallback(async (message: string): Promise<string> => {
    const provider = rawProviderRef.current;
    if (!provider) {
      throw new Error("Connect your wallet first to sign this action.");
    }
    const browserProvider = new BrowserProvider(provider);
    const signer = await browserProvider.getSigner();
    return signer.signMessage(message);
  }, []);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  return {
    wallet: state,
    wcProjectId,
    saveWcProjectId,
    connectMetaMask,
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
  };
}
