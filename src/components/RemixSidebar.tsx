import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Cpu,
  FileCode2,
  FolderGit2,
  FolderOpen,
  Globe,
  Plus,
  Rocket,
  Trash2,
} from "lucide-react";
import { WorkspaceFile } from "../lib/erc20Generator";
import { CompileResult, NetworkConfig, RpcProbeStatus } from "../types/web3";

export type SidebarPanel = "explorer" | "compiler" | "network";

interface RemixSidebarProps {
  activePanel: SidebarPanel;
  onSelectPanel: (panel: SidebarPanel) => void;
  files: WorkspaceFile[];
  activeFileId: string;
  onSelectFile: (id: string) => void;
  onCreateFile: (name: string) => void;
  onDuplicateFile: (id: string) => void;
  onDeleteFile: (id: string) => void;
  onOpenGithubImport: () => void;
  compileResult: CompileResult | null;
  compiling: boolean;
  optimizerEnabled: boolean;
  onToggleOptimizer: (enabled: boolean) => void;
  onCompile: () => void;
  activeNetwork: NetworkConfig;
  rpcProbe: RpcProbeStatus;
  onProbeRpc: (rpcUrl: string) => Promise<void>;
  onOpenWalletModal: () => void;
  onJumpToDeploy: () => void;
}

export const RemixSidebar: React.FC<RemixSidebarProps> = ({
  activePanel,
  onSelectPanel,
  files,
  activeFileId,
  onSelectFile,
  onCreateFile,
  onDuplicateFile,
  onDeleteFile,
  onOpenGithubImport,
  compileResult,
  compiling,
  optimizerEnabled,
  onToggleOptimizer,
  onCompile,
  activeNetwork,
  rpcProbe,
  onProbeRpc,
  onOpenWalletModal,
  onJumpToDeploy,
}) => {
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState("");

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFileName.trim();
    if (!trimmed) return;
    const normalized = trimmed.endsWith(".sol") ? trimmed : `${trimmed}.sol`;
    const fullPath = normalized.includes("/") ? normalized : `contracts/${normalized}`;
    onCreateFile(fullPath);
    setNewFileName("");
    setNewFileOpen(false);
  };

  return (
    <aside className="flex shrink-0 border-r border-slate-800 bg-[#0E131E]">
      {/* Remix Activity Rail */}
      <div className="flex w-12 flex-col items-center gap-2 border-r border-slate-800 bg-[#0B0F17] py-3">
        <button
          type="button"
          onClick={() => onSelectPanel("explorer")}
          title="File Explorer"
          aria-label="File Explorer"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            activePanel === "explorer"
              ? "bg-blue-600/20 text-blue-400"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <FolderOpen className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectPanel("compiler")}
          title="Solidity Compiler"
          aria-label="Solidity Compiler"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            activePanel === "compiler"
              ? "bg-blue-600/20 text-blue-400"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Cpu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectPanel("network")}
          title="TataService Network & Node"
          aria-label="TataService Network & Node"
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
            activePanel === "network"
              ? "bg-blue-600/20 text-blue-400"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Globe className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onJumpToDeploy}
          title="Deploy & Run Transactions"
          aria-label="Deploy & Run Transactions"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
        >
          <Rocket className="h-4 w-4" />
        </button>
      </div>

      {/* Contextual Panel */}
      <div className="w-64 p-4 flex flex-col gap-4 overflow-y-auto">
        {activePanel === "explorer" && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-300 tracking-wide">
                File Explorer
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenGithubImport}
                  title="Copy Solidity files from GitHub"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-blue-500/60 hover:text-white transition-colors"
                >
                  <FolderGit2 className="h-3 w-3 text-blue-400" />
                  GitHub
                </button>
                <button
                  type="button"
                  onClick={() => setNewFileOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-400 hover:bg-slate-800 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </button>
              </div>
            </div>

            {newFileOpen && (
              <form onSubmit={handleCreateSubmit} className="space-y-2">
                <input
                  type="text"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="MyToken.sol"
                  autoFocus
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewFileOpen(false)}
                    className="rounded-md px-2 py-1 text-xs text-slate-400 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1">
              {files.map((file) => {
                const isActive = file.id === activeFileId;
                return (
                  <div
                    key={file.id}
                    className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      isActive
                        ? "bg-blue-600/15 text-blue-200 font-medium"
                        : "text-slate-300 hover:bg-slate-800/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFile(file.id)}
                      className="flex flex-1 items-center gap-2 text-left min-w-0"
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                      <span className="truncate font-mono">{file.name}</span>
                    </button>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onDuplicateFile(file.id)}
                        title={`Copy ${file.name}`}
                        aria-label={`Copy ${file.name}`}
                        className="p-1 text-slate-500 hover:text-blue-400"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      {file.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteFile(file.id)}
                          title={`Delete ${file.name}`}
                          aria-label={`Delete ${file.name}`}
                          className="p-1 text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-slate-800 pt-3 text-xs text-slate-400 space-y-1.5">
              <div className="font-medium text-slate-300">Workspace Templates</div>
              <p className="leading-relaxed">
                Includes Fixed Supply, Mintable, and Burnable ERC-20 Solidity contracts ready for compilation.
              </p>
            </div>
          </>
        )}

        {activePanel === "compiler" && (
          <>
            <div>
              <h2 className="text-xs font-semibold text-slate-300 tracking-wide">
                Solidity Compiler
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Target EVM: Paris · Runs: 200
              </p>
            </div>

            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2.5 text-xs text-slate-200 cursor-pointer">
              <span>Enable Optimization</span>
              <input
                type="checkbox"
                checked={optimizerEnabled}
                onChange={(e) => onToggleOptimizer(e.target.checked)}
                className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-blue-500"
              />
            </label>

            <button
              type="button"
              disabled={compiling}
              onClick={onCompile}
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {compiling ? "Compiling Solidity..." : "Compile Active Contract"}
            </button>

            {compileResult && (
              <div className="border-t border-slate-800 pt-3 space-y-2.5">
                {compileResult.success ? (
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Compiled {compileResult.contracts.length} contract
                      {compileResult.contracts.length === 1 ? "" : "s"}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs font-medium text-red-400">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{compileResult.errors.length} compile error(s)</span>
                  </div>
                )}

                {compileResult.contracts.map((c) => (
                  <div
                    key={c.contractName}
                    className="rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5 text-xs space-y-1"
                  >
                    <div className="font-mono font-semibold text-slate-200 truncate">
                      {c.contractName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      Bytecode: {(c.bytecode.length / 2 - 1).toLocaleString()} bytes
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      ABI items: {c.abi.length}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activePanel === "network" && (
          <>
            <div>
              <h2 className="text-xs font-semibold text-slate-300 tracking-wide">
                {activeNetwork.name}
              </h2>
              <p className="mt-1 font-mono text-[11px] text-slate-400 break-all">
                {activeNetwork.rpcUrl}
              </p>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0F17] p-3 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Network</span>
                <span className="font-medium text-slate-200 truncate">{activeNetwork.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Domain</span>
                <span className="font-mono text-slate-200 truncate">{activeNetwork.domain || "—"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">RPC Port</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {activeNetwork.port || "443"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Chain ID</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {activeNetwork.chainId} (0x{activeNetwork.chainId.toString(16)})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Currency</span>
                <span className="font-mono text-slate-200">{activeNetwork.currencySymbol}</span>
              </div>
              {activeNetwork.explorerUrl && (
                <div className="pt-1 border-t border-slate-800/80">
                  <a
                    href={activeNetwork.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[11px] text-blue-400 hover:text-blue-300 break-all"
                  >
                    {activeNetwork.explorerUrl}
                  </a>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={rpcProbe.checking}
                onClick={() => void onProbeRpc(activeNetwork.rpcUrl)}
                className="w-full rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {rpcProbe.checking ? "Probing Node..." : "Probe RPC Status"}
              </button>
              <button
                type="button"
                onClick={onOpenWalletModal}
                className="w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
              >
                Configure Node &amp; Wallet
              </button>
            </div>

            {rpcProbe.checkedAt && (
              <div className="text-xs text-slate-400 space-y-1 border-t border-slate-800 pt-3">
                <div className={rpcProbe.reachable ? "text-emerald-400 font-medium" : "text-amber-400 font-medium"}>
                  {rpcProbe.reachable ? "Node Reachable" : "Node Unreachable"}
                </div>
                <div className="font-mono text-[11px] break-words">
                  {rpcProbe.reachable
                    ? `Block #${rpcProbe.blockNumber ?? 0} · ${rpcProbe.latencyMs}ms`
                    : rpcProbe.error}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
