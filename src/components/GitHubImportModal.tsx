import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileCode2,
  FolderGit2,
  Loader2,
  X,
} from "lucide-react";

export interface ImportedGithubFile {
  path: string;
  name: string;
  content: string;
  downloadUrl: string;
}

interface GitHubImportModalProps {
  open: boolean;
  onClose: () => void;
  onImportFiles: (files: ImportedGithubFile[], repoLabel: string) => void;
}

export const GitHubImportModal: React.FC<GitHubImportModalProps> = ({
  open,
  onClose,
  onImportFiles,
}) => {
  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repoLabel, setRepoLabel] = useState<string>("");
  const [fetchedFiles, setFetchedFiles] = useState<ImportedGithubFile[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  if (!open) return null;

  const handleFetch = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl ?? urlInput).trim();
    if (!targetUrl) {
      setError("Paste a GitHub repository, folder, or .sol file URL.");
      return;
    }

    if (overrideUrl) {
      setUrlInput(overrideUrl);
    }

    setLoading(true);
    setError(null);
    setFetchedFiles([]);
    setSelectedPaths(new Set());

    try {
      const res = await fetch("/api/github/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        repo?: string;
        branch?: string;
        files?: ImportedSolResponse[];
        error?: string;
      };

      if (!res.ok || !data.success || !data.files || data.files.length === 0) {
        setError(data.error || "Could not fetch Solidity files from GitHub.");
        return;
      }

      setRepoLabel(`${data.repo ?? "GitHub"} (${data.branch ?? "main"})`);
      setFetchedFiles(data.files);
      setSelectedPaths(new Set(data.files.map((f) => f.path)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while fetching GitHub files.");
    } finally {
      setLoading(false);
    }
  };

  const togglePath = (filePath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) next.delete(filePath);
      else next.add(filePath);
      return next;
    });
  };

  const handleCopyFileCode = async (file: ImportedGithubFile) => {
    await navigator.clipboard.writeText(file.content);
    setCopiedPath(file.path);
    setTimeout(() => setCopiedPath(null), 1500);
  };

  const handleImportSelected = () => {
    const chosen = fetchedFiles.filter((f) => selectedPaths.has(f.path));
    if (chosen.length === 0) return;
    onImportFiles(chosen, repoLabel);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="github-import-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0E131E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FolderGit2 className="h-5 w-5 text-blue-400" />
            <div>
              <h2 id="github-import-title" className="text-base font-bold text-slate-100">
                Copy Solidity Files from GitHub
              </h2>
              <p className="text-xs text-slate-400">
                Paste any public GitHub repo, folder, or .sol file link to copy into your IDE
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub Import modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleFetch();
            }}
            className="space-y-3"
          >
            <label htmlFor="github-url-input" className="block text-xs font-medium text-slate-300">
              GitHub URL or owner/repo/folder
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="github-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://github.com/dinobandhut/TataSwap/tree/main/contracts"
                className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {loading ? "Fetching..." : "Fetch .sol Files"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span>Quick fill:</span>
              <button
                type="button"
                onClick={() =>
                  void handleFetch("https://github.com/dinobandhut/TataSwap/tree/main/contracts")
                }
                className="rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1 font-mono text-slate-300 hover:border-blue-500/60 hover:text-white transition-colors"
              >
                dinobandhut/TataSwap/contracts
              </button>
            </div>
          </form>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {fetchedFiles.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div className="text-xs text-slate-300">
                  Found{" "}
                  <span className="font-mono font-semibold text-slate-100 tabular-nums">
                    {fetchedFiles.length}
                  </span>{" "}
                  Solidity file{fetchedFiles.length === 1 ? "" : "s"} in{" "}
                  <span className="font-mono text-blue-400">{repoLabel}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedPaths(new Set(fetchedFiles.map((f) => f.path)))}
                    className="text-blue-400 hover:text-blue-300"
                  >
                    Select All
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedPaths(new Set())}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {fetchedFiles.map((file) => {
                  const checked = selectedPaths.has(file.path);
                  const lineCount = file.content.split("\n").length;
                  return (
                    <div
                      key={file.path}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                        checked
                          ? "border-blue-500/40 bg-blue-950/20"
                          : "border-slate-800 bg-[#0B0F17]"
                      }`}
                    >
                      <label className="flex flex-1 items-center gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePath(file.path)}
                          className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-blue-500 shrink-0"
                        />
                        <FileCode2 className="h-4 w-4 text-blue-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono font-medium text-slate-100 truncate">
                            {file.path}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {lineCount} lines · {(file.content.length / 1024).toFixed(1)} KB
                          </div>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => void handleCopyFileCode(file)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white shrink-0"
                      >
                        {copiedPath === file.path ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedPath === file.path ? "Copied" : "Copy Code"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-[#0B0F17] px-5 py-3.5">
          <span className="text-xs text-slate-400 tabular-nums">
            {selectedPaths.size} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedPaths.size === 0}
              onClick={handleImportSelected}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Copy to IDE Workspace
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

type ImportedSolResponse = ImportedGithubFile;
