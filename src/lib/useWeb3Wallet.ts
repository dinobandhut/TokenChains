import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserProvider, Contract, ContractFactory, Eip1193Provider, formatEther } from "ethers";
import QRCode from "qrcode";
import { NetworkConfig, WalletKind } from "../types/web3";
import { toChainIdHex } from "./networks";

interface Eip6963ProviderDetail {
  info: {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
  };
  provider: Eip1193Provider & {
    on?: (event: string, listener: (...args: unknown[]) => void) => void;
    removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
    isMetaMask?: boolean;
  };
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider & {
      isMetaMask?: boolean;
      providers?: Array<Eip1193Provider & { isMetaMask?: boolean }>;
      on?: (event: string, listener: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
    };
  }
}

export interface WalletState {
  connected: boolean;
  walletKind: WalletKind | null;
  address: string | null;
  chainId: number | null;
  balanceFormatted: string | null;
  connecting: boolean;
  error: string | null;
  hasMetaMaskExtension: boolean;
  wcUri: string | null;
  wcQrDataUrl: string | null;
}

const WC_PROJECT_ID_STORAGE_KEY = "tokenchains_wc_project_id";
const DEFAULT_WC_PROJECT_ID = "b975525d04c279d5214e35c6fbb85b4a";

export function useWeb3Wallet(activeNetwork: NetworkConfig) {
  const [state, setState] = useState<WalletState>({
    connected: false,
    walletKind: null,
    address: null,
    chainId: null,
    balanceFormatted: null,
    connecting: false,
    error: null,
    hasMetaMaskExtension: false,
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

  const rawProviderRef = useRef<
    (Eip1193Provider & {
      on?: (event: string, listener: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
      disconnect?: () => Promise<void>;
    }) | null
  >(null);

  const eip6963ProvidersRef = useRef<Eip6963ProviderDetail[]>([]);

  const saveWcProjectId = useCallback((id: string) => {
    const trimmed = id.trim();
    setWcProjectIdState(trimmed);
    try {
      localStorage.setItem(WC_PROJECT_ID_STORAGE_KEY, trimmed);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const getMetaMaskProvider = useCallback(() => {
    const eip6963Match = eip6963ProvidersRef.current.find(
      (item) =>
        item.info.rdns === "io.metamask" ||
        item.info.name.toLowerCase().includes("metamask") ||
        item.provider.isMetaMask
    );
    if (eip6963Match) return eip6963Match.provider;

    if (typeof window === "undefined" || !window.ethereum) return null;
    if (Array.isArray(window.ethereum.providers)) {
      const mm = window.ethereum.providers.find((p) => p.isMetaMask);
      if (mm) return mm;
    }
    return window.ethereum;
  }, []);

  useEffect(() => {
    const onAnnounce = (event: Event) => {
      const customEvent = event as CustomEvent<Eip6963ProviderDetail>;
      if (!customEvent.detail?.info?.uuid) return;
      const exists = eip6963ProvidersRef.current.some(
        (p) => p.info.uuid === customEvent.detail.info.uuid
      );
      if (!exists) {
        eip6963ProvidersRef.current.push(customEvent.detail);
      }
      setState((prev) => ({ ...prev, hasMetaMaskExtension: Boolean(getMetaMaskProvider()) }));
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    setState((prev) => ({
      ...prev,
      hasMetaMaskExtension: Boolean(getMetaMaskProvider()),
    }));

    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
    };
  }, [getMetaMaskProvider]);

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
    (
      provider: Eip1193Provider & {
        on?: (event: string, listener: (...args: unknown[]) => void) => void;
        removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
      }
    ) => {
      if (!provider.on) return;

      const handleAccountsChanged = (...args: unknown[]) => {
        const accounts = (args[0] as string[]) ?? [];
        if (!accounts.length) {
          rawProviderRef.current = null;
          setState((prev) => ({
            ...prev,
            connected: false,
            walletKind: null,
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

  const connectMetaMask = useCallback(async () => {
    const mm = getMetaMaskProvider();
    if (!mm) {
      setState((prev) => ({
        ...prev,
        error:
          "MetaMask browser extension was not detected in this window. Install MetaMask or connect via WalletConnect.",
      }));
      return { ok: false as const, error: "MetaMask not detected" };
    }

    setState((prev) => ({ ...prev, connecting: true, error: null }));
    try {
      const accounts = (await mm.request({ method: "eth_requestAccounts" })) as string[];
      if (!accounts || accounts.length === 0) {
        throw new Error("No account authorized in MetaMask.");
      }

      rawProviderRef.current = mm;
      attachProviderListeners(mm);

      const browserProvider = new BrowserProvider(mm);
      const [network, balance] = await Promise.all([
        browserProvider.getNetwork(),
        browserProvider.getBalance(accounts[0]),
      ]);

      setState((prev) => ({
        ...prev,
        connected: true,
        walletKind: "metamask",
        address: accounts[0],
        chainId: Number(network.chainId),
        balanceFormatted: Number(formatEther(balance)).toFixed(4),
        connecting: false,
        error: null,
      }));
      return { ok: true as const, address: accounts[0], chainId: Number(network.chainId) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect MetaMask.";
      setState((prev) => ({ ...prev, connecting: false, error: msg }));
      return { ok: false as const, error: msg };
    }
  }, [attachProviderListeners, getMetaMaskProvider]);

  const connectWalletConnect = useCallback(
    async (overrideProjectId?: string) => {
      const effectiveProjectId = (overrideProjectId ?? wcProjectId).trim();
      if (!effectiveProjectId) {
        const msg = "Enter a WalletConnect Project ID from cloud.walletconnect.com to initialize QR pairing.";
        setState((prev) => ({ ...prev, error: msg }));
        return { ok: false as const, error: msg };
      }

      if (overrideProjectId) {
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
        const rpcMap: Record<number, string> = {
          [activeNetwork.chainId]: activeNetwork.rpcUrl,
          1: "https://ethereum-rpc.publicnode.com",
          11155111: "https://ethereum-sepolia-rpc.publicnode.com",
          137: "https://polygon-bor-rpc.publicnode.com",
          56: "https://bsc-rpc.publicnode.com",
        };

        const wcProvider = await EthereumProvider.init({
          projectId: effectiveProjectId,
          chains: [activeNetwork.chainId],
          optionalChains: [1, 11155111, 137, 56, 810161],
          rpcMap,
          showQrModal: false,
          metadata: {
            name: "TokenChains Studio",
            description: "ERC-20 Token Creator & Solidity IDE for TataService Blockchain",
            url: typeof window !== "undefined" ? window.location.origin : "https://rpctata.duckdns.org/rpc",
            icons: [],
          },
        });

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

        await wcProvider.connect();

        const accounts = (await wcProvider.request({ method: "eth_accounts" })) as string[];
        if (!accounts || accounts.length === 0) {
          throw new Error("WalletConnect connected without an active account.");
        }

        const typedProvider = wcProvider as unknown as Eip1193Provider & {
          on?: (event: string, listener: (...args: unknown[]) => void) => void;
          removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
          disconnect?: () => Promise<void>;
        };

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
      address: null,
      chainId: null,
      balanceFormatted: null,
      wcUri: null,
      wcQrDataUrl: null,
      error: null,
    }));
  }, []);

  const switchOrAddNetwork = useCallback(async (network: NetworkConfig) => {
    const provider = rawProviderRef.current ?? getMetaMaskProvider();
    if (!provider) {
      return { ok: false as const, error: "Connect MetaMask or WalletConnect first to switch networks." };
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
  }, [getMetaMaskProvider, refreshAccountMetrics, state.address]);

  const deployContract = useCallback(
    async (abi: Record<string, unknown>[], bytecode: string) => {
      if (!rawProviderRef.current || !state.connected || !state.address) {
        throw new Error("Wallet is not connected. Connect MetaMask or WalletConnect before deploying.");
      }

      const browserProvider = new BrowserProvider(rawProviderRef.current);
      const signer = await browserProvider.getSigner();
      const factory = new ContractFactory(abi, bytecode, signer);
      const contract = await factory.deploy();
      const tx = contract.deploymentTransaction();
      if (!tx) {
        throw new Error("Deployment transaction was not returned by the wallet provider.");
      }
      return {
        txHash: tx.hash,
        waitForReceipt: async () => {
          await contract.waitForDeployment();
          const deployedAddress = await contract.getAddress();
          const receipt = await tx.wait();
          void refreshAccountMetrics(rawProviderRef.current!, state.address!);
          return {
            address: deployedAddress,
            blockNumber: receipt?.blockNumber,
            gasUsed: receipt?.gasUsed?.toString(),
          };
        },
      };
    },
    [refreshAccountMetrics, state.address, state.connected]
  );

  const callContractMethod = useCallback(
    async (
      contractAddress: string,
      abi: Record<string, unknown>[],
      methodName: string,
      args: unknown[],
      isWrite: boolean
    ) => {
      if (!rawProviderRef.current || !state.connected) {
        throw new Error("Connect your wallet to interact with deployed contracts.");
      }
      const browserProvider = new BrowserProvider(rawProviderRef.current);
      if (isWrite) {
        const signer = await browserProvider.getSigner();
        const contract = new Contract(contractAddress, abi, signer);
        const tx = await contract[methodName](...args);
        return {
          isWrite: true as const,
          txHash: tx.hash as string,
          waitForReceipt: async () => {
            const receipt = await tx.wait();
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
        const contract = new Contract(contractAddress, abi, browserProvider);
        const result = await contract[methodName](...args);
        return {
          isWrite: false as const,
          result,
        };
      }
    },
    [refreshAccountMetrics, state.address, state.connected]
  );

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  return {
    wallet: state,
    wcProjectId,
    saveWcProjectId,
    connectMetaMask,
    connectWalletConnect,
    cancelWalletConnect,
    disconnect,
    switchOrAddNetwork,
    deployContract,
    callContractMethod,
    clearError,
  };
}
