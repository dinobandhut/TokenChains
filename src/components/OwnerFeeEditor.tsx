import React, { useEffect, useState } from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { isOwnerWallet } from "../lib/networks";
import { NetworkConfig } from "../types/web3";

interface OwnerFeeEditorProps {
  walletAddress?: string | null;
  networks: NetworkConfig[];
  defaultChainId: number;
  onSaveFee: (
    chainId: number,
    feeNative: string
  ) => Promise<{ ok: boolean; error?: string }>;
  allowChainSwitch?: boolean;
  compactButtonLabel?: string;
}

export const OwnerFeeEditor: React.FC<OwnerFeeEditorProps> = ({
  walletAddress,
  networks,
  defaultChainId,
  onSaveFee,
  allowChainSwitch = true,
  compactButtonLabel = "Edit Fee",
}) => {
  // Strictly visible ONLY when the connected wallet matches OWNER_FEE_WALLET
  if (!isOwnerWallet(walletAddress)) {
    return null;
  }

  return (
    <OwnerFeeEditorInner
      networks={networks}
      defaultChainId={defaultChainId}
      onSaveFee={onSaveFee}
      allowChainSwitch={allowChainSwitch}
      compactButtonLabel={compactButtonLabel}
    />
  );
};

interface OwnerFeeEditorInnerProps {
  networks: NetworkConfig[];
  defaultChainId: number;
  onSaveFee: (
    chainId: number,
    feeNative: string
  ) => Promise<{ ok: boolean; error?: string }>;
  allowChainSwitch: boolean;
  compactButtonLabel: string;
}

const OwnerFeeEditorInner: React.FC<OwnerFeeEditorInnerProps> = ({
  networks,
  defaultChainId,
  onSaveFee,
  allowChainSwitch,
  compactButtonLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [selectedChainId, setSelectedChainId] = useState<number>(defaultChainId);
  const activeNet =
    networks.find((n) => n.chainId === selectedChainId) ??
    networks.find((n) => n.chainId === defaultChainId) ??
    networks[0];

  const [feeInput, setFeeInput] = useState<string>(
    activeNet?.creationFeeNative ?? (activeNet?.chainId === 810161 ? "5" : "0")
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setSelectedChainId(defaultChainId);
  }, [defaultChainId]);

  useEffect(() => {
    if (activeNet) {
      setFeeInput(activeNet.creationFeeNative ?? (activeNet.chainId === 810161 ? "5" : "0"));
    }
  }, [activeNet?.chainId, activeNet?.creationFeeNative]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNet) return;
    const cleaned = feeInput.trim();
    if (!/^\d+(\.\d{1,18})?$/.test(cleaned)) {
      setFeedback({ type: "err", text: "Enter a valid non-negative amount (e.g. 0, 2.5, 5)." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const res = await onSaveFee(activeNet.chainId, cleaned);
    setSaving(false);

    if (res.ok) {
      setFeedback({
        type: "ok",
        text: `Updated ${activeNet.name} normal user fee to ${cleaned} ${activeNet.currencySymbol}.`,
      });
    } else {
      setFeedback({
        type: "err",
        text: res.error || "Could not update fee.",
      });
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setFeedback(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0"
      >
        <Pencil className="h-3 w-3" />
        {compactButtonLabel}
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className="mt-2 rounded-lg border border-emerald-500/30 bg-[#0E1524] p-3 space-y-2.5 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-emerald-300">
          Owner Fee Editor (Normal User Fee)
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close fee editor"
          className="rounded p-0.5 text-slate-400 hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className={`grid gap-2 ${allowChainSwitch ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
        {allowChainSwitch && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Blockchain</label>
            <select
              value={activeNet?.chainId ?? defaultChainId}
              onChange={(e) => {
                setSelectedChainId(Number(e.target.value));
                setFeedback(null);
              }}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              {networks.map((net) => (
                <option key={net.id} value={net.chainId}>
                  {net.name} ({net.currencySymbol})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Normal User Fee ({activeNet?.currencySymbol ?? "COIN"})
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={feeInput}
            onChange={(e) => setFeeInput(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="e.g. 5"
            className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">
          Owner wallet always pays 0 · Wallet signature required
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
          >
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Check className="h-3 w-3" />
            )}
            {saving ? "Signing..." : "Save Fee"}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`text-[11px] ${
            feedback.type === "ok" ? "text-emerald-400" : "text-red-400"
          }`}
        >
          {feedback.text}
        </div>
      )}
    </form>
  );
};
