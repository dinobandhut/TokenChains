import React, { useState } from "react";
import { Check, Copy, Download, Play } from "lucide-react";

interface SolidityEditorProps {
  fileName: string;
  code: string;
  readOnly?: boolean;
  onChange?: (nextCode: string) => void;
  onCompile?: () => void;
  compiling?: boolean;
}

export const SolidityEditor: React.FC<SolidityEditorProps> = ({
  fileName,
  code,
  readOnly = false,
  onChange,
  onCompile,
  compiling = false,
}) => {
  const [copied, setCopied] = useState(false);

  const lines = code.split("\n");

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName.split("/").pop() || "Token.sol";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab" && onChange) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.substring(0, start) + "    " + code.substring(end);
      onChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-[#0B0F17] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#111827] px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs font-medium text-slate-200 truncate">{fileName}</span>
          <span className="text-slate-600">·</span>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {lines.length} lines
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export .sol
          </button>
          {onCompile && (
            <button
              type="button"
              disabled={compiling}
              onClick={onCompile}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5" />
              {compiling ? "Compiling..." : "Compile"}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex max-h-[540px] min-h-[380px] overflow-auto font-mono text-[13px] leading-6">
        {/* Line number gutter */}
        <div
          aria-hidden="true"
          className="select-none border-r border-slate-800/80 bg-[#0E131E] px-3 py-3 text-right text-slate-600 tabular-nums shrink-0"
        >
          {lines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        {/* Code surface */}
        {readOnly ? (
          <pre className="flex-1 p-3 text-slate-200 overflow-x-auto whitespace-pre font-mono">
            <code>{code}</code>
          </pre>
        ) : (
          <textarea
            value={code}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            wrap="off"
            aria-label={`Solidity editor for ${fileName}`}
            className="code-editor flex-1 resize-none bg-transparent p-3 text-slate-100 focus:outline-none min-w-0 font-mono leading-6 whitespace-pre overflow-x-auto"
            rows={Math.max(18, lines.length + 1)}
          />
        )}
      </div>
    </div>
  );
};
