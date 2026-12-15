import React from "react";
import { AlertCircle, CheckCircle2, Code2, Cpu, Rocket } from "lucide-react";
import { SupplyMode, TokenConfig, sanitizeContractIdentifier } from "../lib/erc20Generator";
import {
  OWNER_FEE_WALLET,
  formatShortAddress,
  isOwnerWallet,
  resolveCreationFee,
} from "../lib/networks";
import { CompileResult, NetworkConfig } from "../types/web3";
import { SolidityEditor } from "./SolidityEditor";
import { OwnerFeeEditor } from "./OwnerFeeEditor";

interface TokenCreatorViewProps {
  config: TokenConfig;
  generatedCode: string;
  onChangeConfig: (patch: Partial<TokenConfig>) => void;
  onCompile: () => Promise<boolean>;
  onCompileAndDeploy: () => Promise<void>;
  onOpenInIde: () => void;
  compiling: boolean;
  compileResult: CompileResult | null;
  activeNetwork: NetworkConfig;
  networks: NetworkConfig[];
  walletAddress?: string | null;
  walletChainId?: number | null;
  onUpdateChainFee: (
    chainId: number,
    feeNative: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const SUPPLY_MODES: Array<{
  id: SupplyMode;
  label: string;
  summary: string;
}> = [
  {
    id: "fixed",
    label: "Fixed Supply",
    summary: "Total supply is minted once at deployment with no minting function.",
  },
  {
    id: "mintable",
    label: "Mintable Token",
    summary: "Contract owner can mint new tokens via mint() with optional supply cap.",
  },
  {
    id: "burnable",
    label: "Burnable Token",
    summary: "Holders and approved spenders can permanently burn tokens from supply.",
  },
  {
    id: "mintable_burnable",
    label: "Mintable + Burnable",
    summary: "Combines owner mint() controls with holder burn() and burnFrom().",
  },
];

export const TokenCreatorView: React.FC<TokenCreatorViewProps> = ({
  config,
  generatedCode,
  onChangeConfig,
  onCompile,
  onCompileAndDeploy,
  onOpenInIde,
  compiling,
  compileResult,
  activeNetwork,
  networks,
  walletAddress,
  walletChainId,
  onUpdateChainFee,
}) => {
  const isMintable = config.supplyMode === "mintable" || config.supplyMode === "mintable_burnable";
  const contractIdentifier = sanitizeContractIdentifier(config.contractName || config.name);
  const effectiveChainId = walletChainId ?? activeNetwork.chainId;
  const feeInfo = resolveCreationFee(effectiveChainId, walletAddress, networks);
  const isOwner = isOwnerWallet(walletAddress);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            ERC-20 Token Creator
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Solidity 0.8.20</span>
            <span aria-hidden="true">·</span>
            <span>{activeNetwork.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{activeNetwork.rpcUrl}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenInIde}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Code2 className="h-4 w-4 text-blue-400" />
          Edit Manually in Solidity IDE
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Token Parameters */}
        <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Token Parameters</h2>
            <p className="mt-1 text-xs text-slate-400">
              Changes immediately regenerate the Solidity ERC-20 source contract.
            </p>
          </div>

          {/* Supply Profile Segmented Grid */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-300">Supply Architecture</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SUPPLY_MODES.map((mode) => {
                const active = config.supplyMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeConfig({ supplyMode: mode.id })}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? "border-blue-500 bg-blue-600/10 text-slate-100"
                        : "border-slate-800 bg-[#0B0F17] text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-xs font-semibold">{mode.label}</div>
                    <div className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                      {mode.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-800/80 pt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="token-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Token Name
                </label>
                <input
                  id="token-name"
                  type="text"
                  value={config.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    onChangeConfig({
                      name: nextName,
                      contractName: sanitizeContractIdentifier(nextName || "HimexToken"),
                    });
                  }}
                  placeholder="HIMEX Token"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="token-symbol" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Token Symbol
                </label>
                <input
                  id="token-symbol"
                  type="text"
                  maxLength={12}
                  value={config.symbol}
                  onChange={(e) => onChangeConfig({ symbol: e.target.value.toUpperCase() })}
                  placeholder="HMX"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-100 uppercase placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="initial-supply" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Initial Supply (Whole Tokens)
                </label>
                <input
                  id="initial-supply"
                  type="text"
                  inputMode="numeric"
                  value={config.initialSupply}
                  onChange={(e) =>
                    onChangeConfig({ initialSupply: e.target.value.replace(/[^0-9]/g, "") })
                  }
                  placeholder="1000000"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="token-decimals" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Decimals (0–18)
                </label>
                <input
                  id="token-decimals"
                  type="number"
                  min={0}
                  max={18}
                  value={config.decimals}
                  onChange={(e) =>
                    onChangeConfig({
                      decimals: Math.min(18, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {isMintable && (
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 space-y-3">
                <label className="flex items-center justify-between gap-3 text-xs font-medium text-slate-200 cursor-pointer">
                  <span>Enforce Maximum Supply Cap</span>
                  <input
                    type="checkbox"
                    checked={config.useMaxCap}
                    onChange={(e) => onChangeConfig({ useMaxCap: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-blue-500"
                  />
                </label>
                {config.useMaxCap && (
                  <div>
                    <label htmlFor="max-cap" className="block text-[11px] text-slate-400 mb-1">
                      Max Supply Cap (Whole Tokens)
                    </label>
                    <input
                      id="max-cap"
                      type="text"
                      inputMode="numeric"
                      value={config.maxCap}
                      onChange={(e) =>
                        onChangeConfig({ maxCap: e.target.value.replace(/[^0-9]/g, "") })
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="contract-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Contract Identifier
                </label>
                <input
                  id="contract-name"
                  type="text"
                  value={config.contractName}
                  onChange={(e) => onChangeConfig({ contractName: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="license" className="block text-xs font-medium text-slate-300 mb-1.5">
                  SPDX License
                </label>
                <select
                  id="license"
                  value={config.license}
                  onChange={(e) => onChangeConfig({ license: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="MIT">MIT</option>
                  <option value="Apache-2.0">Apache-2.0</option>
                  <option value="GPL-3.0">GPL-3.0</option>
                  <option value="Unlicense">Unlicense</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Creation Fee ({feeInfo.networkName})</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  feeInfo.isOwnerExempt ? "text-emerald-400" : "text-slate-100"
                }`}
              >
                {feeInfo.isOwnerExempt
                  ? `0 ${feeInfo.symbol} (Owner Wallet)`
                  : `${feeInfo.feeNative} ${feeInfo.symbol}`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>Fee Recipient</span>
              <span className="font-mono text-slate-300">
                {formatShortAddress(OWNER_FEE_WALLET)}
              </span>
            </div>
            {isOwner && (
              <div className="pt-1 border-t border-slate-800/80">
                <OwnerFeeEditor
                  walletAddress={walletAddress}
                  networks={networks}
                  defaultChainId={effectiveChainId}
                  onSaveFee={onUpdateChainFee}
                />
              </div>
            )}
          </div>

          <div className="border-t border-slate-800/80 pt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={compiling}
              onClick={() => void onCompile()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#0B0F17] px-4 py-2.5 text-xs font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Cpu className="h-4 w-4 text-blue-400" />
              {compiling ? "Compiling..." : "Compile Contract"}
            </button>
            <button
              type="button"
              disabled={compiling}
              onClick={() => void onCompileAndDeploy()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Rocket className="h-4 w-4" />
              Compile &amp; Deploy
            </button>
          </div>
        </div>

        {/* Right: Live Solidity Source & Compilation Result */}
        <div className="xl:col-span-7 space-y-4">
          <SolidityEditor
            fileName={`contracts/${contractIdentifier}.sol`}
            code={generatedCode}
            readOnly
            onCompile={() => void onCompile()}
            compiling={compiling}
          />

          {compileResult && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {compileResult.success ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span className="text-emerald-300">Compilation Succeeded</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-4 w-4 text-red-400" />
                      <span className="text-red-300">Compilation Failed</span>
                    </>
                  )}
                </div>
                {compileResult.solcVersion && (
                  <span className="font-mono text-xs text-slate-400">
                    solc {compileResult.solcVersion.split("+")[0]}
                  </span>
                )}
              </div>

              {compileResult.errors.length > 0 && (
                <div className="space-y-2">
                  {compileResult.errors.map((err, i) => (
                    <pre
                      key={i}
                      className="rounded-lg border border-red-900/50 bg-red-950/30 p-3 font-mono text-xs text-red-200 overflow-x-auto whitespace-pre-wrap"
                    >
                      {err.formattedMessage || err.message}
                    </pre>
                  ))}
                </div>
              )}

              {compileResult.success && compileResult.contracts[0] && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-800 pt-3 text-xs">
                  <div>
                    <div className="text-slate-400">Compiled Contract</div>
                    <div className="mt-1 font-mono font-semibold text-slate-100">
                      {compileResult.contracts[0].contractName}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Bytecode Size</div>
                    <div className="mt-1 font-mono font-semibold text-slate-100 tabular-nums">
                      {(compileResult.contracts[0].bytecode.length / 2 - 1).toLocaleString()} bytes
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">ABI Functions &amp; Events</div>
                    <div className="mt-1 font-mono font-semibold text-slate-100 tabular-nums">
                      {compileResult.contracts[0].abi.length} definitions
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
