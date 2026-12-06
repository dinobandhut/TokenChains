import React, { useState } from "react";
import {
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Wallet,
  X,
  AlertTriangle,
} from "lucide-react";
import { NetworkConfig, RpcProbeStatus } from "../types/web3";
import { WalletState } from "../lib/useWeb3Wallet";
import { formatShortAddress } from "../lib/networks";

interface WalletNetworkModalProps {
  open: boolean;
  onClose: () => void;
  wallet: WalletState;
  wcProjectId: string;
  onSaveWcProjectId: (id: string) => void;
  onConnectMetaMask: () => Promise<{ ok: boolean; error?: string }>;
  onConnectWalletConnect: (overrideProjectId?: string) => Promise<{ ok: boolean; error?: string }>;
  onCancelWalletConnect: () => void;
  onDisconnect: () => Promise<void>;
  networks: NetworkConfig[];
  activeNetwork: NetworkConfig;
  onSelectNetwork: (network: NetworkConfig) => void;
  onUpdateTataServiceNetwork: (patch: Partial<NetworkConfig>) => void;
  onSwitchOrAddNetwork: (network: NetworkConfig) => Promise<{ ok: boolean; error?: string }>;
  rpcProbe: RpcProbeStatus;
  onProbeRpc: (rpcUrl: string) => Promise<void>;
  onClearError: () => void;
}

export const WalletNetworkModal: React.FC<WalletNetworkModalProps> = ({
  open,
  onClose,
  wallet,
  wcProjectId,
  onSaveWcProjectId,
  onConnectMetaMask,
  onConnectWalletConnect,
  onCancelWalletConnect,
  onDisconnect,
  networks,
  activeNetwork,
  onSelectNetwork,
  onUpdateTataServiceNetwork,
  onSwitchOrAddNetwork,
  rpcProbe,
  onProbeRpc,
  onClearError,
}) => {
  const [projectIdInput, setProjectIdInput] = useState(wcProjectId);
  const [copiedUri, setCopiedUri] = useState(false);
  const [networkActionMsg, setNetworkActionMsg] = useState<string | null>(null);
  const [switchingNetwork, setSwitchingNetwork] = useState(false);

  if (!open) return null;

  const tataDomain = activeNetwork.domain || "rpctata.duckdns.org";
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
    const nextPort = protocol === "https" && tataPort === 80 ? 443 : protocol === "http" && tataPort === 443 ? 80 : tataPort;
    const nextUrl = buildTataRpcUrl(protocol, tataDomain, nextPort);
    onUpdateTataServiceNetwork({ protocol, port: nextPort, rpcUrl: nextUrl });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-[#111827] text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 id="wallet-modal-title" className="text-lg font-semibold text-slate-100">
              Wallet &amp; TataService Blockchain
            </h2>
            <p className="text-xs text-slate-400">
              Connect MetaMask or WalletConnect and configure rpctata.duckdns.org/rpc (Chain 810161)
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
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">Wallet Provider</h3>
              {wallet.connected && wallet.address && (
                <button
                  type="button"
                  onClick={() => void onDisconnect()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>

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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-slate-800 bg-[#0B0F17] p-4">
                <div>
                  <div className="text-xs text-slate-400">Connected Account</div>
                  <div className="mt-1 font-mono text-sm font-medium text-slate-100">
                    {formatShortAddress(wallet.address)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400 capitalize">
                    {wallet.walletKind === "walletconnect" ? "WalletConnect v2" : "MetaMask"}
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
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* MetaMask Card */}
                <div className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                      <Wallet className="h-4 w-4 text-amber-400" />
                      MetaMask Browser Wallet
                    </div>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      {wallet.hasMetaMaskExtension
                        ? "MetaMask extension detected. Connect directly to sign deployments and ERC-20 calls."
                        : "Requires MetaMask browser extension in the active browser window."}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={wallet.connecting}
                    onClick={() => void onConnectMetaMask()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {wallet.connecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wallet className="h-3.5 w-3.5" />
                    )}
                    Connect MetaMask
                  </button>
                </div>

                {/* WalletConnect Card */}
                <div className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                      <QrCode className="h-4 w-4 text-blue-400" />
                      WalletConnect v2
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Pair mobile MetaMask, Trust Wallet, or Rainbow via QR code.
                    </p>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">
                        WalletConnect Project ID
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
                  </div>
                  <button
                    type="button"
                    disabled={wallet.connecting}
                    onClick={() => void onConnectWalletConnect(projectIdInput)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-blue-500/40 bg-blue-600/15 px-4 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {wallet.connecting && wallet.wcUri ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <QrCode className="h-3.5 w-3.5" />
                    )}
                    Generate WalletConnect QR
                  </button>
                </div>
              </div>
            )}

            {/* Live WalletConnect QR Display */}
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
                      Open MetaMask Mobile, Trust Wallet, or Rainbow and scan the QR code or copy the pairing URI.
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

          {/* TataService Network Configuration & Selector */}
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-200">Network Target</h3>
                <p className="text-xs text-slate-400">
                  TataService Blockchain uses https://rpctata.duckdns.org/rpc (Port 443 · Chain ID 810161)
                </p>
              </div>
              <button
                type="button"
                disabled={rpcProbe.checking}
                onClick={() => void onProbeRpc(activeNetwork.rpcUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${rpcProbe.checking ? "animate-spin" : ""}`} />
                Test RPC Connection
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {networks.map((net) => {
                const isSelected = net.id === activeNetwork.id;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => void handleSwitchWalletNetwork(net)}
                    className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-blue-500 bg-blue-600/10 text-slate-100"
                        : "border-slate-800 bg-[#0B0F17] text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{net.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate tabular-nums">
                        Chain ID {net.chainId} · {net.currencySymbol}
                      </div>
                    </div>
                    {isSelected && <Check className="h-4 w-4 text-blue-400 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {activeNetwork.isTataService && (
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Globe className="h-4 w-4 text-blue-400" />
                    TataService Blockchain Node Parameters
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
                      value={tataDomain}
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
                          rpcUrl: buildTataRpcUrl(tataProtocol, tataDomain, p),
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
