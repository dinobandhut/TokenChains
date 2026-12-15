import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import { NetworkConfig, RpcProbeStatus, WalletKind } from "../types/web3";
import { WalletState } from "../lib/useWeb3Wallet";
import { OWNER_FEE_WALLET, formatShortAddress, isOwnerWallet } from "../lib/networks";
import { OwnerFeeEditor } from "./OwnerFeeEditor";

interface WalletNetworkModalProps {
  open: boolean;
  onClose: () => void;
  wallet: WalletState;
  wcProjectId: string;
  onSaveWcProjectId: (id: string) => void;
  onConnectInjected: (kind: WalletKind) => Promise<{ ok: boolean; error?: string }>;
  onConnectWalletConnect: (
    overrideProjectId?: string,
    useOfficialModal?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onCancelWalletConnect: () => void;
  onDisconnect: () => Promise<void>;
  networks: NetworkConfig[];
  activeNetwork: NetworkConfig;
  onSelectNetwork: (network: NetworkConfig) => void;
  onUpdateTataServiceNetwork: (patch: Partial<NetworkConfig>) => void;
  onAddCustomNetwork: (network: NetworkConfig) => void;
  onRemoveCustomNetwork: (id: string) => void;
  onSwitchOrAddNetwork: (network: NetworkConfig) => Promise<{ ok: boolean; error?: string }>;
  rpcProbe: RpcProbeStatus;
  onProbeRpc: (rpcUrl: string) => Promise<void>;
  onUpdateChainFee: (
    chainId: number,
    feeNative: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onClearError: () => void;
}

interface WalletEntry {
  kind: WalletKind;
  name: string;
  subtitle: string;
  accentBg: string;
  accentText: string;
  badgeText: string;
  getDeepLink?: (currentUrl: string) => string;
  fallbackToWalletConnect?: boolean;
}

const WALLET_DIRECTORY: WalletEntry[] = [
  {
    kind: "metamask",
    name: "MetaMask",
    subtitle: "Browser extension or MetaMask Mobile DApp Browser",
    accentBg: "bg-amber-500/15",
    accentText: "text-amber-400",
    badgeText: "MM",
    getDeepLink: (url) => {
      const stripped = url.replace(/^https?:\/\//, "");
      return `https://metamask.app.link/dapp/${stripped}`;
    },
  },
  {
    kind: "trust",
    name: "Trust Wallet Mobile & Extension",
    subtitle: "Tap to open in Trust Wallet DApp Browser",
    accentBg: "bg-blue-500/15",
    accentText: "text-blue-400",
    badgeText: "TW",
    getDeepLink: (url) =>
      `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(url)}`,
  },
  {
    kind: "coinbase",
    name: "Coinbase Wallet",
    subtitle: "Tap to open in Coinbase Wallet App",
    accentBg: "bg-sky-500/15",
    accentText: "text-sky-400",
    badgeText: "CB",
    getDeepLink: (url) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(url)}`,
  },
  {
    kind: "binance",
    name: "Binance Wallet",
    subtitle: "Browser extension or WalletConnect pairing",
    accentBg: "bg-yellow-500/15",
    accentText: "text-yellow-400",
    badgeText: "BN",
    fallbackToWalletConnect: true,
  },
  {
    kind: "okx",
    name: "OKX Wallet",
    subtitle: "Tap to open in OKX Web3 DApp Browser",
    accentBg: "bg-slate-500/20",
    accentText: "text-slate-100",
    badgeText: "OK",
    getDeepLink: (url) =>
      `https://www.okx.com/download?appendQuery=true&deeplink=${encodeURIComponent(
        `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(url)}`
      )}`,
  },
  {
    kind: "bitget",
    name: "Bitget Wallet",
    subtitle: "Tap to open in Bitget DApp Browser",
    accentBg: "bg-cyan-500/15",
    accentText: "text-cyan-400",
    badgeText: "BG",
    getDeepLink: (url) => `https://bkcode.vip?action=dapp&url=${encodeURIComponent(url)}`,
  },
  {
    kind: "phantom",
    name: "Phantom",
    subtitle: "Browser extension or Phantom Mobile Browser",
    accentBg: "bg-indigo-500/15",
    accentText: "text-indigo-300",
    badgeText: "PH",
    getDeepLink: (url) =>
      `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(
        new URL(url).origin
      )}`,
  },
];

export const WalletNetworkModal: React.FC<WalletNetworkModalProps> = ({
  open,
  onClose,
  wallet,
  wcProjectId,
  onSaveWcProjectId,
  onConnectInjected,
  onConnectWalletConnect,
  onCancelWalletConnect,
  onDisconnect,
  networks,
  activeNetwork,
  onSelectNetwork,
  onUpdateTataServiceNetwork,
  onAddCustomNetwork,
  onRemoveCustomNetwork,
  onSwitchOrAddNetwork,
  rpcProbe,
  onProbeRpc,
  onUpdateChainFee,
  onClearError,
}) => {
  const [projectIdInput, setProjectIdInput] = useState(wcProjectId);
  const [showWcSettings, setShowWcSettings] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [networkActionMsg, setNetworkActionMsg] = useState<string | null>(null);
  const [switchingNetwork, setSwitchingNetwork] = useState(false);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customRpcUrl, setCustomRpcUrl] = useState("");
  const [customChainId, setCustomChainId] = useState("");
  const [customSymbol, setCustomSymbol] = useState("ETH");
  const [customExplorer, setCustomExplorer] = useState("");
  const [customFee, setCustomFee] = useState("0");
  const [customError, setCustomError] = useState<string | null>(null);

  if (!open) return null;

  const ownerExempt = isOwnerWallet(wallet.address);

  const handleSaveCustomNetwork = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    const name = customName.trim();
    const rpc = customRpcUrl.trim();
    const cid = Number(customChainId.trim());
    if (!name || !rpc.startsWith("http") || !Number.isInteger(cid) || cid <= 0) {
      setCustomError("Provide a valid network name, http(s) RPC URL, and numeric Chain ID.");
      return;
    }
    const nextNet: NetworkConfig = {
      id: `custom-${cid}-${Date.now()}`,
      name,
      chainId: cid,
      rpcUrl: rpc,
      currencyName: customSymbol.trim().toUpperCase() || "ETH",
      currencySymbol: customSymbol.trim().toUpperCase() || "ETH",
      decimals: 18,
      explorerUrl: customExplorer.trim(),
      creationFeeNative: customFee.trim() || "0",
      isCustom: true,
    };
    onAddCustomNetwork(nextNet);
    void handleSwitchWalletNetwork(nextNet);
    setCustomName("");
    setCustomRpcUrl("");
    setCustomChainId("");
    setCustomExplorer("");
    setShowAddCustom(false);
  };

  const currentUrl =
    typeof window !== "undefined" ? window.location.href : "https://rpchimex.duckdns.org";

  const himexDomain = activeNetwork.domain || "rpchimex.duckdns.org";
  const tataPort = activeNetwork.port || 443;
  const tataProtocol = activeNetwork.protocol || "https";

  const buildTataRpcUrl = (protocol: "https" | "http", domain: string, port: number) => {
    const isDefaultPort =
      (protocol === "https" && port === 443) || (protocol === "http" && port === 80);
    return isDefaultPort
      ? `${protocol}://${domain}/rpc`
      : `${protocol}://${domain}:${port}/rpc`;
  };

  const handleCopyUri = async () => {
    if (!wallet.wcUri) return;
    await navigator.clipboard.writeText(wallet.wcUri);
    setCopiedUri(true);
    setTimeout(() => setCopiedUri(false), 1800);
  };

  const handleSwitchWalletNetwork = async (net: NetworkConfig) => {
    onSelectNetwork(net);
    setNetworkActionMsg(null);
    if (!wallet.connected) return;
    setSwitchingNetwork(true);
    const res = await onSwitchOrAddNetwork(net);
    setSwitchingNetwork(false);
    if (res.ok) {
      setNetworkActionMsg(`Wallet switched to ${net.name} (Chain ID ${net.chainId}).`);
    } else {
      setNetworkActionMsg(res.error || "Could not switch wallet network.");
    }
  };

  const handleProtocolChange = (protocol: "https" | "http") => {
    const nextPort =
      protocol === "https" && tataPort === 80
        ? 443
        : protocol === "http" && tataPort === 443
          ? 80
          : tataPort;
    const nextUrl = buildTataRpcUrl(protocol, himexDomain, nextPort);
    onUpdateTataServiceNetwork({ protocol, port: nextPort, rpcUrl: nextUrl });
  };

  const handleLaunchWalletConnectModal = () => {
    onClose();
    void onConnectWalletConnect(projectIdInput, true);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-[#111827] text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 id="wallet-modal-title" className="text-lg font-semibold text-slate-100">
              Connect a Wallet
            </h2>
            <p className="text-xs text-slate-400">
              Multi-wallet connection &amp; {activeNetwork.name} (Chain {activeNetwork.chainId})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
            aria-label="Close wallet dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-800/80">
          {/* Wallet Connection Section */}
          <div className="p-6 space-y-4">
            {wallet.error && (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-xs text-red-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                  <span>{wallet.error}</span>
                </div>
                <button
                  type="button"
                  onClick={onClearError}
                  className="text-red-300 hover:text-white shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {wallet.connected && wallet.address ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-200">Active Session</h3>
                  <button
                    type="button"
                    onClick={() => void onDisconnect()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-slate-800 bg-[#0B0F17] p-4">
                  <div>
                    <div className="text-xs text-slate-400">Connected Account</div>
                    <div className="mt-1 font-mono text-sm font-medium text-slate-100">
                      {formatShortAddress(wallet.address)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {wallet.walletName || "Connected Wallet"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Wallet Chain ID</div>
                    <div className="mt-1 font-mono text-sm font-medium text-slate-100 tabular-nums">
                      {wallet.chainId ?? "—"}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {wallet.chainId === activeNetwork.chainId
                        ? `Synced to ${activeNetwork.name}`
                        : `Target: ${activeNetwork.chainId}`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Native Balance</div>
                    <div className="mt-1 font-mono text-sm font-medium text-slate-100 tabular-nums">
                      {wallet.balanceFormatted ?? "0.0000"} {activeNetwork.currencySymbol}
                    </div>
                    <div className="mt-0.5 text-xs text-emerald-400 flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Signer Ready
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Mobile Browser Notice */}
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 text-xs space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-slate-200">
                    <Smartphone className="h-4 w-4 text-emerald-400 shrink-0" />
                    Using Mobile Chrome / Safari? Tap your wallet below
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Standard mobile browsers do not inject MetaMask automatically. Use WalletConnect to pick any mobile wallet, or tap Open App to launch TokenChains Studio inside that wallet&apos;s DApp browser.
                  </p>
                </div>

                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-300">Choose a Wallet</h3>
                  <button
                    type="button"
                    onClick={() => setShowWcSettings((v) => !v)}
                    className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    {showWcSettings ? "Hide Project ID" : "WalletConnect Project ID"}
                  </button>
                </div>

                {showWcSettings && (
                  <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 space-y-2">
                    <label className="block text-[11px] font-medium text-slate-400">
                      WalletConnect v2 Project ID
                    </label>
                    <input
                      type="text"
                      value={projectIdInput}
                      onChange={(e) => {
                        setProjectIdInput(e.target.value);
                        onSaveWcProjectId(e.target.value);
                      }}
                      placeholder="Paste Project ID from cloud.walletconnect.com"
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}

                {/* Wallet List */}
                <div className="space-y-2">
                  {/* Featured: WalletConnect (All Wallets Modal) */}
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] px-4 py-3 hover:border-slate-700 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                        <QrCode className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          WalletConnect
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          All Wallets modal, Trust, MetaMask, SafePal, TokenPocket &amp; QR
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={wallet.connecting}
                        onClick={() => void onConnectWalletConnect(projectIdInput, false)}
                        className="rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Inline QR
                      </button>
                      <button
                        type="button"
                        disabled={wallet.connecting}
                        onClick={handleLaunchWalletConnectModal}
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {wallet.connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        Connect
                      </button>
                    </div>
                  </div>

                  {/* Individual Injected / Mobile Deep-Link Wallets */}
                  {WALLET_DIRECTORY.map((item) => {
                    const isDetected = wallet.detectedKinds.includes(item.kind);
                    const deepLink = item.getDeepLink ? item.getDeepLink(currentUrl) : null;

                    return (
                      <div
                        key={item.kind}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] px-4 py-3 hover:border-slate-700 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${item.accentBg} ${item.accentText}`}
                          >
                            {item.badgeText}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-slate-100 truncate">
                                {item.name}
                              </span>
                              {isDetected && (
                                <span className="text-[11px] font-medium text-emerald-400 shrink-0">
                                  · Detected
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isDetected ? (
                            <button
                              type="button"
                              disabled={wallet.connecting}
                              onClick={() => void onConnectInjected(item.kind)}
                              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              Connect
                            </button>
                          ) : item.fallbackToWalletConnect ? (
                            <button
                              type="button"
                              disabled={wallet.connecting}
                              onClick={handleLaunchWalletConnectModal}
                              className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              Connect
                            </button>
                          ) : deepLink ? (
                            <a
                              href={deepLink}
                              target="_top"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-emerald-400 hover:border-emerald-500/50 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                            >
                              Open App
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inline WalletConnect QR Display (when Inline QR clicked) */}
            {wallet.wcUri && (
              <div className="rounded-lg border border-blue-500/30 bg-[#0B0F17] p-4 flex flex-col sm:flex-row items-center gap-5">
                {wallet.wcQrDataUrl && (
                  <img
                    src={wallet.wcQrDataUrl}
                    alt="WalletConnect Pairing QR Code"
                    referrerPolicy="no-referrer"
                    className="h-44 w-44 rounded-lg bg-white p-2 shrink-0"
                  />
                )}
                <div className="flex-1 space-y-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      Scan with your Mobile Wallet
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Open MetaMask, Trust Wallet, OKX, or Bitget Mobile and scan this QR code or copy the pairing URI.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyUri()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedUri ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedUri ? "Copied URI" : "Copy Pairing URI"}
                    </button>
                    <button
                      type="button"
                      onClick={onCancelWalletConnect}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* HIMEX Smart Chain & EVM Networks Selector */}
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-200">
                  All EVM Blockchains ({networks.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Treasury: {formatShortAddress(OWNER_FEE_WALLET)} ·{" "}
                  {ownerExempt ? "Owner Wallet (0 Fee)" : "Normal User Fee Applies"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustom((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Custom Chain
                </button>
                <button
                  type="button"
                  disabled={rpcProbe.checking}
                  onClick={() => void onProbeRpc(activeNetwork.rpcUrl)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rpcProbe.checking ? "animate-spin" : ""}`} />
                  Test RPC
                </button>
              </div>
            </div>

            {ownerExempt && (
              <OwnerFeeEditor
                walletAddress={wallet.address}
                networks={networks}
                defaultChainId={activeNetwork.chainId}
                onSaveFee={onUpdateChainFee}
                compactButtonLabel="Edit Chain Fees (Owner Only)"
              />
            )}

            {showAddCustom && (
              <form
                onSubmit={handleSaveCustomNetwork}
                className="rounded-lg border border-blue-500/30 bg-[#0B0F17] p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-200">
                  Add Any EVM-Compatible Blockchain
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Network Name (e.g. Core Mainnet)"
                    className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customRpcUrl}
                    onChange={(e) => setCustomRpcUrl(e.target.value)}
                    placeholder="https://rpc.example.org"
                    className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="number"
                    value={customChainId}
                    onChange={(e) => setCustomChainId(e.target.value)}
                    placeholder="Chain ID (e.g. 1116)"
                    className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customSymbol}
                    onChange={(e) => setCustomSymbol(e.target.value)}
                    placeholder="Symbol (e.g. CORE)"
                    className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 uppercase focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customExplorer}
                    onChange={(e) => setCustomExplorer(e.target.value)}
                    placeholder="Explorer URL (optional)"
                    className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customFee}
                    onChange={(e) => setCustomFee(e.target.value)}
                    placeholder="Fee in native coin (e.g. 0 or 5)"
                    className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                  />
                </div>
                {customError && <div className="text-xs text-red-400">{customError}</div>}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    Save &amp; Switch
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddCustom(false)}
                    className="rounded-md px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {networks.map((net) => {
                const isSelected = net.id === activeNetwork.id;
                const displayFee = ownerExempt
                  ? "0"
                  : net.creationFeeNative ?? (net.chainId === 810161 ? "5" : "0");
                return (
                  <div
                    key={net.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 transition-colors ${
                      isSelected
                        ? "border-blue-500 bg-blue-600/10 text-slate-100"
                        : "border-slate-800 bg-[#0B0F17] text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleSwitchWalletNetwork(net)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-xs font-semibold truncate">{net.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate tabular-nums">
                        ID {net.chainId} · {net.currencySymbol} ·{" "}
                        {ownerExempt
                          ? `0 (User: ${net.creationFeeNative ?? (net.chainId === 810161 ? "5" : "0")} ${net.currencySymbol})`
                          : `Fee ${displayFee} ${net.currencySymbol}`}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {net.isCustom && (
                        <button
                          type="button"
                          onClick={() => onRemoveCustomNetwork(net.id)}
                          aria-label={`Remove ${net.name}`}
                          className="p-1 text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isSelected && <Check className="h-4 w-4 text-blue-400 shrink-0" />}
                    </div>
                  </div>
                );
              })}
            </div>

            {activeNetwork.isTataService && (
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    {activeNetwork.iconUrl ? (
                      <img
                        src={activeNetwork.iconUrl}
                        alt={activeNetwork.name}
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    ) : (
                      <Globe className="h-4 w-4 text-blue-400" />
                    )}
                    {activeNetwork.name} Node Parameters
                  </div>
                  <div className="flex items-center gap-1 rounded-md bg-[#111827] p-0.5 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleProtocolChange("https")}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                        tataProtocol === "https"
                          ? "bg-blue-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      HTTPS
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProtocolChange("http")}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                        tataProtocol === "http"
                          ? "bg-blue-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      HTTP
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">RPC Domain</label>
                    <input
                      type="text"
                      value={himexDomain}
                      onChange={(e) => {
                        const d = e.target.value;
                        onUpdateTataServiceNetwork({
                          domain: d,
                          rpcUrl: buildTataRpcUrl(tataProtocol, d, tataPort),
                        });
                      }}
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">RPC Port</label>
                    <input
                      type="number"
                      value={tataPort}
                      onChange={(e) => {
                        const p = Number(e.target.value) || 443;
                        onUpdateTataServiceNetwork({
                          port: p,
                          rpcUrl: buildTataRpcUrl(tataProtocol, himexDomain, p),
                        });
                      }}
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Chain ID (0x{activeNetwork.chainId.toString(16)})
                    </label>
                    <input
                      type="number"
                      value={activeNetwork.chainId}
                      onChange={(e) =>
                        onUpdateTataServiceNetwork({
                          chainId: Number(e.target.value) || 810161,
                        })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Full RPC URL</label>
                    <input
                      type="text"
                      value={activeNetwork.rpcUrl}
                      onChange={(e) => onUpdateTataServiceNetwork({ rpcUrl: e.target.value })}
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Block Explorer URL</label>
                    <input
                      type="text"
                      value={activeNetwork.explorerUrl}
                      onChange={(e) => onUpdateTataServiceNetwork({ explorerUrl: e.target.value })}
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Info URL</label>
                    <input
                      type="text"
                      value={activeNetwork.infoUrl || ""}
                      onChange={(e) => onUpdateTataServiceNetwork({ infoUrl: e.target.value })}
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Explorer API URL</label>
                    <input
                      type="text"
                      value={activeNetwork.explorerApiUrl || ""}
                      onChange={(e) =>
                        onUpdateTataServiceNetwork({ explorerApiUrl: e.target.value })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="font-mono text-slate-400 truncate">
                    Explorer: {activeNetwork.explorerUrl}
                  </div>
                  {wallet.connected && (
                    <button
                      type="button"
                      disabled={switchingNetwork}
                      onClick={() => void handleSwitchWalletNetwork(activeNetwork)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {switchingNetwork ? "Adding..." : "Add / Switch in Wallet"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* RPC Probe Status */}
            {rpcProbe.checkedAt && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-medium ${
                      rpcProbe.reachable ? "text-emerald-400" : "text-amber-400"
                    }`}
                  >
                    {rpcProbe.reachable ? "RPC Online" : "RPC Unreachable"}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300 font-mono tabular-nums">
                    {rpcProbe.reachable
                      ? `Chain ${rpcProbe.chainId} · Block #${rpcProbe.blockNumber ?? 0} · ${rpcProbe.latencyMs}ms`
                      : rpcProbe.error}
                  </span>
                </div>
                <span className="text-slate-500 tabular-nums">{rpcProbe.checkedAt}</span>
              </div>
            )}

            {networkActionMsg && (
              <div className="text-xs text-blue-300 bg-blue-950/40 border border-blue-900/50 rounded-lg px-3.5 py-2">
                {networkActionMsg}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
