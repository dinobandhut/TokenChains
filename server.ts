import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import solc from "solc";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const TATASERVICE_DOMAIN = process.env.TATASERVICE_DOMAIN || "rpctata.duckdns.org";
const TATASERVICE_RPC_PORT = Number(process.env.TATASERVICE_RPC_PORT || 443);
const TATASERVICE_CHAIN_ID = Number(process.env.TATASERVICE_CHAIN_ID || 810161);
const TATASERVICE_RPC_URL =
  process.env.TATASERVICE_RPC_URL || "https://rpctata.duckdns.org/rpc";
const TATASERVICE_EXPLORER_URL =
  process.env.TATASERVICE_EXPLORER_URL || "https://exploretata.duckdns.org";

const SAFE_FILENAME_RE = /^[a-zA-Z0-9_.\-/]{1,180}\.sol$/;
const PRIVATE_HOST_RE =
  /^(localhost|127\.|0\.0\.0\.0|::1|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/i;

const ALLOWED_RPC_HOSTS = new Set<string>([
  TATASERVICE_DOMAIN.toLowerCase(),
  "rpctata.duckdns.org",
  "exploretata.duckdns.org",
  "tokenchains.duckdns.org",
  "ethereum-sepolia-rpc.publicnode.com",
  "ethereum-rpc.publicnode.com",
  "arbitrum-one-rpc.publicnode.com",
  "base-rpc.publicnode.com",
  "optimism-rpc.publicnode.com",
  "avalanche-c-chain-rpc.publicnode.com",
  "fantom-rpc.publicnode.com",
  "polygon-bor-rpc.publicnode.com",
  "bsc-rpc.publicnode.com",
  "bsc-testnet-rpc.publicnode.com",
  "rpc.linea.build",
  "rpc.scroll.io",
  "rpc-amoy.polygon.technology",
  "rpc.ankr.com",
]);

function validatePublicRpcUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (PRIVATE_HOST_RE.test(hostname)) {
      return null;
    }
    if (!ALLOWED_RPC_HOSTS.has(hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface ParsedGithubTarget {
  kind: "raw" | "blob" | "tree";
  owner: string;
  repo: string;
  branch?: string;
  subPath: string;
  rawUrl?: string;
}

const GITHUB_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;

function parseGithubTarget(rawInput: string): ParsedGithubTarget | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 500) return null;

  // Support shorthand like "dinobandhut/TataSwap" or "dinobandhut/TataSwap/contracts"
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    const parts = trimmed.replace(/^\/+|\/+$/g, "").split("/");
    if (parts.length < 2) return null;
    const [owner, repo, ...rest] = parts;
    if (!GITHUB_SEGMENT_RE.test(owner) || !GITHUB_SEGMENT_RE.test(repo)) return null;
    const subPath = rest.join("/");
    return {
      kind: subPath.endsWith(".sol") ? "blob" : "tree",
      owner,
      repo: repo.replace(/\.git$/i, ""),
      subPath,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);

  if (host === "raw.githubusercontent.com") {
    if (segments.length < 4) return null;
    const [owner, repo, branch, ...rest] = segments;
    if (!GITHUB_SEGMENT_RE.test(owner) || !GITHUB_SEGMENT_RE.test(repo)) return null;
    const subPath = rest.join("/");
    if (!subPath.endsWith(".sol")) return null;
    return {
      kind: "raw",
      owner,
      repo,
      branch,
      subPath,
      rawUrl: parsed.toString(),
    };
  }

  if (host === "github.com" || host === "www.github.com") {
    if (segments.length < 2) return null;
    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, "");
    if (!GITHUB_SEGMENT_RE.test(owner) || !GITHUB_SEGMENT_RE.test(repo)) return null;

    if (segments.length === 2) {
      return { kind: "tree", owner, repo, subPath: "" };
    }

    const mode = segments[2];
    if (mode === "blob" && segments.length >= 5) {
      const branch = segments[3];
      const subPath = segments.slice(4).join("/");
      return { kind: "blob", owner, repo, branch, subPath };
    }

    if (mode === "tree" && segments.length >= 4) {
      const branch = segments[3];
      const subPath = segments.slice(4).join("/");
      return { kind: "tree", owner, repo, branch, subPath };
    }

    return { kind: "tree", owner, repo, subPath: "" };
  }

  return null;
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "TokenChains-Studio",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

interface GithubContentItem {
  type: "file" | "dir" | "symlink" | "submodule";
  name: string;
  path: string;
  size?: number;
  download_url?: string | null;
}

interface ImportedSolFile {
  path: string;
  name: string;
  content: string;
  downloadUrl: string;
}

function sanitizeSolPath(rawPath: string): string | null {
  const normalized = path.posix.normalize(rawPath.replace(/\\/g, "/")).replace(/^\/+/, "");
  if (!normalized || normalized.startsWith("..") || normalized.includes("../")) {
    return null;
  }
  if (!SAFE_FILENAME_RE.test(normalized)) {
    return null;
  }
  return normalized;
}

interface SolcError {
  severity?: string;
  formattedMessage?: string;
  message?: string;
  type?: string;
  sourceLocation?: {
    file?: string;
    start?: number;
    end?: number;
  };
}

interface CompiledContractOutput {
  contractName: string;
  fileName: string;
  abi: unknown[];
  bytecode: string;
  deployedBytecode: string;
  metadata: string;
  gasEstimates: unknown;
}

async function createServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "2mb" }));

  // Health & TataService Blockchain defaults
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "TokenChains Studio",
      solcVersion: solc.version(),
      tataServiceNetwork: {
        name: "TataService Blockchain",
        domain: TATASERVICE_DOMAIN,
        port: TATASERVICE_RPC_PORT,
        chainId: TATASERVICE_CHAIN_ID,
        currencySymbol: "TATA",
        rpcUrl: TATASERVICE_RPC_URL,
        explorerUrl: TATASERVICE_EXPLORER_URL,
      },
    });
  });

  // Fetch public Solidity files from GitHub repo/folder/file URLs (SSRF-safe allowlisted hosts)
  app.post("/api/github/import", async (req, res) => {
    const { url } = req.body as { url?: unknown };
    if (typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ success: false, error: "GitHub URL is required." });
    }

    const target = parseGithubTarget(url);
    if (!target) {
      return res.status(400).json({
        success: false,
        error:
          "Enter a valid public GitHub URL (e.g. https://github.com/owner/repo/tree/main/contracts or owner/repo).",
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      // Single raw.githubusercontent.com file
      if (target.kind === "raw" && target.rawUrl) {
        const rawRes = await fetch(target.rawUrl, { signal: controller.signal });
        if (!rawRes.ok) {
          return res.status(404).json({
            success: false,
            error: `GitHub raw file fetch failed (HTTP ${rawRes.status}).`,
          });
        }
        const content = await rawRes.text();
        if (content.length > 200_000) {
          return res.status(400).json({ success: false, error: "File exceeds 200KB limit." });
        }
        const safePath = sanitizeSolPath(target.subPath) || `contracts/${path.posix.basename(target.subPath)}`;
        return res.json({
          success: true,
          repo: `${target.owner}/${target.repo}`,
          branch: target.branch || "main",
          files: [
            {
              path: safePath,
              name: path.posix.basename(safePath),
              content,
              downloadUrl: target.rawUrl,
            },
          ],
        });
      }

      // Resolve default branch if not explicitly present in URL
      let branch = target.branch;
      if (!branch) {
        const repoRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`,
          { headers: githubHeaders(), signal: controller.signal }
        );
        if (!repoRes.ok) {
          return res.status(repoRes.status === 404 ? 404 : 502).json({
            success: false,
            error:
              repoRes.status === 404
                ? `Repository ${target.owner}/${target.repo} was not found or is private.`
                : `GitHub API returned HTTP ${repoRes.status}.`,
          });
        }
        const repoData = (await repoRes.json()) as { default_branch?: string };
        branch = repoData.default_branch || "main";
      }

      // Single blob file
      if (target.kind === "blob") {
        if (!target.subPath.endsWith(".sol")) {
          return res.status(400).json({
            success: false,
            error: "Only Solidity (.sol) files can be imported into the IDE.",
          });
        }
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/${encodeURIComponent(branch)}/${target.subPath}`;
        const rawRes = await fetch(rawUrl, { signal: controller.signal });
        if (!rawRes.ok) {
          return res.status(404).json({
            success: false,
            error: `Could not fetch ${target.subPath} from branch ${branch} (HTTP ${rawRes.status}).`,
          });
        }
        const content = await rawRes.text();
        if (content.length > 200_000) {
          return res.status(400).json({ success: false, error: "File exceeds 200KB limit." });
        }
        const safePath = sanitizeSolPath(target.subPath) || `contracts/${path.posix.basename(target.subPath)}`;
        return res.json({
          success: true,
          repo: `${target.owner}/${target.repo}`,
          branch,
          files: [
            {
              path: safePath,
              name: path.posix.basename(safePath),
              content,
              downloadUrl: rawUrl,
            },
          ],
        });
      }

      // Directory / repository tree crawl (depth <= 3, max 35 .sol files)
      const collectedMeta: Array<{ path: string; downloadUrl: string }> = [];
      const visitedDirs = new Set<string>();

      const walkDir = async (dirPath: string, depth: number): Promise<void> => {
        if (depth > 3 || collectedMeta.length >= 35 || visitedDirs.has(dirPath)) return;
        visitedDirs.add(dirPath);

        const cleanDir = dirPath.replace(/^\/+|\/+$/g, "");
        const apiUrl = cleanDir
          ? `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${cleanDir
              .split("/")
              .map(encodeURIComponent)
              .join("/")}?ref=${encodeURIComponent(branch!)}`
          : `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents?ref=${encodeURIComponent(branch!)}`;

        const dirRes = await fetch(apiUrl, { headers: githubHeaders(), signal: controller.signal });
        if (!dirRes.ok) {
          if (depth === 0) {
            throw new Error(
              dirRes.status === 404
                ? `Path "${cleanDir || "/"}" not found in ${target.owner}/${target.repo} (${branch}).`
                : dirRes.status === 403
                  ? "GitHub API rate limit reached. Try pasting a direct file URL or retry shortly."
                  : `GitHub API error (HTTP ${dirRes.status}).`
            );
          }
          return;
        }

        const payload = (await dirRes.json()) as GithubContentItem | GithubContentItem[];
        const items = Array.isArray(payload) ? payload : [payload];

        for (const item of items) {
          if (collectedMeta.length >= 35) break;
          if (item.type === "file" && item.name.endsWith(".sol") && item.download_url) {
            if ((item.size ?? 0) <= 200_000) {
              collectedMeta.push({ path: item.path, downloadUrl: item.download_url });
            }
          }
        }

        for (const item of items) {
          if (collectedMeta.length >= 35) break;
          if (
            item.type === "dir" &&
            item.name !== "node_modules" &&
            item.name !== ".git" &&
            item.name !== "test" &&
            item.name !== "tests"
          ) {
            await walkDir(item.path, depth + 1);
          }
        }
      };

      await walkDir(target.subPath, 0);

      if (collectedMeta.length === 0) {
        return res.status(404).json({
          success: false,
          error: "No Solidity (.sol) files found at that GitHub location.",
        });
      }

      const downloaded = await Promise.all(
        collectedMeta.map(async (entry): Promise<ImportedSolFile | null> => {
          const safeUrl = new URL(entry.downloadUrl);
          if (safeUrl.hostname !== "raw.githubusercontent.com") return null;
          const fileRes = await fetch(safeUrl.toString(), { signal: controller.signal });
          if (!fileRes.ok) return null;
          const content = await fileRes.text();
          if (content.length > 200_000) return null;
          const safePath = sanitizeSolPath(entry.path) || `contracts/${path.posix.basename(entry.path)}`;
          return {
            path: safePath,
            name: path.posix.basename(safePath),
            content,
            downloadUrl: entry.downloadUrl,
          };
        })
      );

      const files = downloaded.filter((item): item is ImportedSolFile => item !== null);
      return res.json({
        success: true,
        repo: `${target.owner}/${target.repo}`,
        branch,
        files,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.includes("abort")
            ? "GitHub request timed out. Please retry."
            : err.message
          : "Failed to fetch files from GitHub.";
      return res.status(502).json({ success: false, error: msg });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Real Solidity compiler endpoint using solc (supports multi-file workspace imports)
  app.post("/api/compile", (req, res) => {
    try {
      const { fileName, sourceCode, sources, optimizerEnabled, optimizerRuns } = req.body as {
        fileName?: unknown;
        sourceCode?: unknown;
        sources?: unknown;
        optimizerEnabled?: unknown;
        optimizerRuns?: unknown;
      };

      if (typeof fileName !== "string" || !SAFE_FILENAME_RE.test(fileName) || fileName.includes("..")) {
        return res.status(400).json({
          success: false,
          errors: [{ severity: "error", formattedMessage: "Invalid Solidity file name." }],
          warnings: [],
          contracts: [],
        });
      }

      if (typeof sourceCode !== "string" || sourceCode.trim().length === 0 || sourceCode.length > 200_000) {
        return res.status(400).json({
          success: false,
          errors: [{ severity: "error", formattedMessage: "Source code must be a non-empty string under 200KB." }],
          warnings: [],
          contracts: [],
        });
      }

      const relaxSolidity08Pragma = (src: string): string => {
        return src.replace(
          /pragma\s+solidity\s+[^;]*\b0\.8\.\d+[^;]*;/g,
          "pragma solidity ^0.8.0;"
        );
      };

      const workspaceMap = new Map<string, string>();
      workspaceMap.set(fileName, sourceCode);

      if (sources && typeof sources === "object" && !Array.isArray(sources)) {
        for (const [k, v] of Object.entries(sources as Record<string, unknown>)) {
          const safeKey = sanitizeSolPath(k);
          if (safeKey && typeof v === "string" && v.length <= 200_000 && !workspaceMap.has(safeKey)) {
            workspaceMap.set(safeKey, v);
          }
        }
      }

      const makeResolveImport = (activeMap: Map<string, string>) => {
        return (importPath: string): { contents?: string; error?: string } => {
          const cleanImport = importPath.replace(/\\/g, "/").replace(/^\.\//, "");
          if (activeMap.has(cleanImport)) {
            return { contents: activeMap.get(cleanImport) };
          }
          const dirSet = new Set<string>(["", "contracts"]);
          for (const existingPath of activeMap.keys()) {
            const dir = path.posix.dirname(existingPath);
            if (dir && dir !== ".") dirSet.add(dir);
          }
          for (const dir of dirSet) {
            const candidate = path.posix.normalize(dir ? `${dir}/${importPath}` : importPath).replace(/^\/+/, "");
            if (activeMap.has(candidate)) {
              return { contents: activeMap.get(candidate) };
            }
          }
          const base = path.posix.basename(cleanImport);
          for (const [k, content] of activeMap.entries()) {
            if (path.posix.basename(k) === base) {
              return { contents: content };
            }
          }
          if (cleanImport.startsWith("forge-std/")) {
            return {
              error: `Foundry script library "${importPath}" runs in local Forge CLI, not in browser deployment. Compile and deploy the contract files (e.g. WTATA.sol, DepositContract.sol, TataStakingPool.sol) individually.`,
            };
          }
          return {
            error: `File "${importPath}" not found in workspace. Import it via GitHub Import or create it in File Explorer.`,
          };
        };
      };

      const runs =
        typeof optimizerRuns === "number" && Number.isInteger(optimizerRuns) && optimizerRuns >= 1 && optimizerRuns <= 10_000
          ? optimizerRuns
          : 200;

      const buildSolcInput = (mainSource: string, useViaIr: boolean) => ({
        language: "Solidity",
        sources: {
          [fileName]: {
            content: mainSource,
          },
        },
        settings: {
          evmVersion: "paris",
          ...(useViaIr ? { viaIR: true } : {}),
          optimizer: {
            enabled: useViaIr ? true : Boolean(optimizerEnabled ?? true),
            runs,
          },
          outputSelection: {
            "*": {
              "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "evm.gasEstimates", "metadata"],
            },
          },
        },
      });

      const parseSolc = (mainSource: string, activeMap: Map<string, string>, useViaIr: boolean) => {
        const rawOutput = solc.compile(JSON.stringify(buildSolcInput(mainSource, useViaIr)), {
          import: makeResolveImport(activeMap),
        });
        return JSON.parse(rawOutput) as {
          errors?: SolcError[];
          contracts?: Record<string, Record<string, {
            abi?: unknown[];
            metadata?: string;
            evm?: {
              bytecode?: { object?: string };
              deployedBytecode?: { object?: string };
              gasEstimates?: unknown;
            };
          }>>;
        };
      };

      let activeMain = sourceCode;
      let activeMap = workspaceMap;
      let pragmaAdapted = false;

      let parsed = parseSolc(activeMain, activeMap, false);
      let initialErrors = (parsed.errors ?? []).filter((item) => item.severity === "error");

      const hasVersionMismatch = initialErrors.some(
        (err) =>
          err.formattedMessage?.includes("requires different compiler version") ||
          err.message?.includes("requires different compiler version")
      );

      if (hasVersionMismatch) {
        const relaxedMain = relaxSolidity08Pragma(sourceCode);
        const relaxedMap = new Map<string, string>();
        for (const [k, v] of workspaceMap.entries()) {
          relaxedMap.set(k, relaxSolidity08Pragma(v));
        }
        activeMain = relaxedMain;
        activeMap = relaxedMap;
        pragmaAdapted = true;
        parsed = parseSolc(activeMain, activeMap, false);
        initialErrors = (parsed.errors ?? []).filter((item) => item.severity === "error");
      }

      const hasStackTooDeep = initialErrors.some(
        (err) =>
          err.formattedMessage?.includes("Stack too deep") ||
          err.message?.includes("Stack too deep")
      );
      if (hasStackTooDeep) {
        parsed = parseSolc(activeMain, activeMap, true);
      }

      const allMessages = parsed.errors ?? [];
      const errors = allMessages.filter((item) => item.severity === "error");
      const warnings = allMessages.filter((item) => item.severity !== "error");
      if (pragmaAdapted && errors.length === 0) {
        warnings.unshift({
          severity: "warning",
          formattedMessage: `Warning: Adapted pinned Solidity 0.8.x pragma to compile cleanly with solc ${solc.version().split("+")[0]}.`,
        });
      }

      const compiledContracts: CompiledContractOutput[] = [];
      // Prioritize contracts from the active target file first, then any imported files
      const orderedFiles = [
        fileName,
        ...Object.keys(parsed.contracts ?? {}).filter((f) => f !== fileName),
      ];

      for (const sourceFile of orderedFiles) {
        const fileContracts = parsed.contracts?.[sourceFile] ?? {};
        for (const [contractName, artifact] of Object.entries(fileContracts)) {
          const bytecodeObj = artifact.evm?.bytecode?.object ?? "";
          if (!bytecodeObj) continue;
          compiledContracts.push({
            contractName,
            fileName: sourceFile,
            abi: artifact.abi ?? [],
            bytecode: bytecodeObj.startsWith("0x") ? bytecodeObj : `0x${bytecodeObj}`,
            deployedBytecode: artifact.evm?.deployedBytecode?.object
              ? `0x${artifact.evm.deployedBytecode.object}`
              : "0x",
            metadata: artifact.metadata ?? "",
            gasEstimates: artifact.evm?.gasEstimates ?? null,
          });
        }
      }

      return res.json({
        success: errors.length === 0 && compiledContracts.length > 0,
        solcVersion: solc.version(),
        errors,
        warnings,
        contracts: compiledContracts,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Solidity compilation failed.";
      return res.status(500).json({
        success: false,
        errors: [{ severity: "error", formattedMessage: message }],
        warnings: [],
        contracts: [],
      });
    }
  });

  // Allowlisted RPC probe & JSON-RPC proxy (avoids HTTPS->HTTP mixed-content block for tokenchains.duckdns.org:3001)
  app.post("/api/network/probe", async (req, res) => {
    const { rpcUrl } = req.body as { rpcUrl?: unknown };
    if (typeof rpcUrl !== "string") {
      return res.status(400).json({ reachable: false, error: "rpcUrl is required." });
    }

    const validatedUrl = validatePublicRpcUrl(rpcUrl);
    if (!validatedUrl) {
      return res.status(400).json({
        reachable: false,
        error: "RPC host is not on the allowlisted public endpoints.",
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const startedAt = Date.now();

    try {
      const [chainRes, blockRes] = await Promise.all([
        fetch(validatedUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
          signal: controller.signal,
        }),
        fetch(validatedUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] }),
          signal: controller.signal,
        }),
      ]);

      const latencyMs = Date.now() - startedAt;
      if (!chainRes.ok) {
        return res.json({
          reachable: false,
          latencyMs,
          error: `RPC node responded with HTTP ${chainRes.status}`,
        });
      }

      const chainJson = (await chainRes.json()) as { result?: string; error?: { message?: string } };
      const blockJson = blockRes.ok
        ? ((await blockRes.json()) as { result?: string })
        : { result: undefined };

      if (chainJson.error || !chainJson.result) {
        return res.json({
          reachable: false,
          latencyMs,
          error: chainJson.error?.message ?? "Invalid JSON-RPC response",
        });
      }

      return res.json({
        reachable: true,
        latencyMs,
        chainIdHex: chainJson.result,
        chainId: Number.parseInt(chainJson.result, 16),
        blockNumber: blockJson.result ? Number.parseInt(blockJson.result, 16) : null,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const reason = err instanceof Error ? err.message : "Connection failed";
      return res.json({
        reachable: false,
        latencyMs,
        error: reason.includes("abort") ? "RPC connection timed out (4.5s)" : reason,
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  app.post("/api/network/rpc", async (req, res) => {
    const { rpcUrl, payload } = req.body as { rpcUrl?: unknown; payload?: unknown };
    if (typeof rpcUrl !== "string" || typeof payload !== "object" || payload === null) {
      return res.status(400).json({ error: "Invalid RPC proxy request." });
    }

    const validatedUrl = validatePublicRpcUrl(rpcUrl);
    if (!validatedUrl) {
      return res.status(400).json({ error: "Target RPC host is not allowlisted." });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const upstream = await fetch(validatedUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const text = await upstream.text();
      res.status(upstream.status).type("application/json").send(text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upstream RPC request failed";
      res.status(502).json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: msg } });
    } finally {
      clearTimeout(timeout);
    }
  });

  const isProduction =
    process.env.NODE_ENV === "production" || process.env.RENDER === "true";

  if (isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TokenChains Studio server listening on http://0.0.0.0:${PORT}`);
    if (fs.existsSync(path.resolve(__dirname, "dist"))) {
      console.log("Production dist bundle detected.");
    }
  });
}

createServer();
