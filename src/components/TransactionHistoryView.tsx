import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Search,
  Trash2,
} from "lucide-react";
import { NetworkConfig, TransactionRecord, TransactionType } from "../types/web3";
import { formatShortAddress } from "../lib/networks";

interface TransactionHistoryViewProps {
  transactions: TransactionRecord[];
  networks: NetworkConfig[];
  onClearHistory: () => void;
  onGoToDeploy: () => void;
}

const FILTER_TABS: Array<{ id: "all" | TransactionType; label: string }> = [
  { id: "all", label: "All" },
  { id: "deploy", label: "Deploy" },
  { id: "fee", label: "Fee" },
  { id: "mint", label: "Mint" },
  { id: "burn", label: "Burn" },
  { id: "transfer", label: "Transfer" },
  { id: "approve", label: "Approve" },
];

export const TransactionHistoryView: React.FC<TransactionHistoryViewProps> = ({
  transactions,
  networks,
  onClearHistory,
  onGoToDeploy,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (!q) return true;
      return (
        tx.hash.toLowerCase().includes(q) ||
        tx.contractAddress.toLowerCase().includes(q) ||
        tx.contractName.toLowerCase().includes(q) ||
        tx.methodName.toLowerCase().includes(q) ||
        tx.networkName.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, transactions, typeFilter]);

  const handleCopy = async (hash: string) => {
    await navigator.clipboard.writeText(hash);
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Transaction History
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span>{transactions.length} recorded transactions</span>
            <span aria-hidden="true">·</span>
            <span>Stored locally per browser workspace</span>
          </div>
        </div>

        {transactions.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:text-red-300 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#111827] p-1 border border-slate-800">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === tab.id
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by hash, address, contract..."
            className="w-full rounded-lg border border-slate-800 bg-[#111827] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Data Table or Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center space-y-3">
          <div className="text-sm font-semibold text-slate-200">
            {transactions.length === 0 ? "No transactions recorded yet" : "No matching transactions"}
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {transactions.length === 0
              ? "Deploy an ERC-20 contract or execute mint, burn, and transfer transactions on TataService Network to see live receipts here."
              : "Adjust your filter tab or search query to view other recorded transactions."}
          </p>
          {transactions.length === 0 && (
            <button
              type="button"
              onClick={onGoToDeploy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              Open Deploy &amp; Run
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111827]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="px-4 py-3 font-medium">Tx Hash</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Contract</th>
                <th className="px-4 py-3 font-medium">Network</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Gas Used</th>
                <th className="px-4 py-3 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((tx) => {
                const net = networks.find((n) => n.chainId === tx.chainId);
                const explorerBase = net?.explorerUrl?.replace(/\/$/, "");
                return (
                <tr key={tx.id} className="hover:bg-slate-800/35 transition-colors">
                  <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span>{formatShortAddress(tx.hash)}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(tx.hash)}
                        aria-label="Copy transaction hash"
                        className="text-slate-500 hover:text-slate-200"
                      >
                        {copiedHash === tx.hash ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {explorerBase && (
                        <a
                          href={`${explorerBase}/tx/${tx.hash}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="View transaction on block explorer"
                          className="text-slate-500 hover:text-blue-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-medium text-slate-200">{tx.methodName}</div>
                    {tx.valueSummary && (
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {tx.valueSummary}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="text-slate-200">{tx.contractName}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {tx.contractAddress ? formatShortAddress(tx.contractAddress) : "Pending address"}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="text-slate-300">{tx.networkName}</div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Chain {tx.chainId}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {tx.status === "confirmed" && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirmed
                      </span>
                    )}
                    {tx.status === "pending" && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-amber-400">
                        <Clock className="h-3.5 w-3.5" />
                        Pending
                      </span>
                    )}
                    {tx.status === "failed" && (
                      <span
                        title={tx.errorMessage}
                        className="inline-flex items-center gap-1.5 font-medium text-red-400"
                      >
                        <AlertCircle className="h-3.5 w-3.5" />
                        Failed
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                    {tx.gasUsed ? Number(tx.gasUsed).toLocaleString() : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    {new Date(tx.timestamp).toLocaleTimeString()}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
