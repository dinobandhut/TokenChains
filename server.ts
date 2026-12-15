import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import solc from "solc";
import zlib from "zlib";
import { verifyMessage } from "ethers";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HIMEX_DOMAIN = process.env.HIMEX_DOMAIN || "rpchimex.duckdns.org";
const HIMEX_RPC_PORT = Number(process.env.HIMEX_RPC_PORT || 443);
const HIMEX_CHAIN_ID = Number(process.env.HIMEX_CHAIN_ID || 810161);
const HIMEX_RPC_URL =
  process.env.HIMEX_RPC_URL || "https://rpchimex.duckdns.org/rpc";
const HIMEX_EXPLORER_URL =
  process.env.HIMEX_EXPLORER_URL || "https://explorerhimex.duckdns.org";
const HIMEX_INFO_URL =
  process.env.HIMEX_INFO_URL || "https://himex.duckdns.org";
const HIMEX_EXPLORER_API_URL =
  process.env.HIMEX_EXPLORER_API_URL || "https://explorerhimex.duckdns.org/api/v1";
const HIMEX_LOGO_URL =
  process.env.HIMEX_LOGO_URL ||
  "https://gateway.pinata.cloud/ipfs/bafkreibo2rh25mov53dumr4ddpwdseal3sov3gq7f6t7zdojmxv266nhgy";
const OWNER_FEE_WALLET = "0x3f48248FFE235a5205d1D781fB6c852c71fc1556";
const FEE_DATA_DIR = path.resolve(__dirname, ".data");
const FEE_FILE_PATH = path.join(FEE_DATA_DIR, "fee-overrides.json");
const FEE_VALUE_RE = /^\d+(\.\d{1,18})?$/;

function loadFeeOverrides(): Record<string, string> {
  try {
    if (!fs.existsSync(FEE_FILE_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(FEE_FILE_PATH, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^\d+$/.test(k) && typeof v === "string" && FEE_VALUE_RE.test(v)) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveFeeOverrides(fees: Record<string, string>): void {
  try {
    fs.mkdirSync(FEE_DATA_DIR, { recursive: true });
    fs.writeFileSync(FEE_FILE_PATH, JSON.stringify(fees, null, 2), "utf8");
  } catch {
    // Keep in-memory overrides even if disk is read-only
  }
}

const feeOverrides: Record<string, string> = loadFeeOverrides();

const SAFE_FILENAME_RE = /^[a-zA-Z0-9_.\-/]{1,180}\.sol$/;
const PRIVATE_HOST_RE =
  /^(localhost|127\.|0\.0\.0\.0|::1|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/i;

const ALLOWED_RPC_HOSTS = new Set<string>([
  HIMEX_DOMAIN.toLowerCase(),
  "rpchimex.duckdns.org",
  "explorerhimex.duckdns.org",
  "himex.duckdns.org",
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

function extractSolidityFromTarGz(
  gzipBuffer: Buffer,
  owner: string,
  repo: string,
  branch: string,
  subPathFilter: string
): ImportedSolFile[] {
  const tar = zlib.gunzipSync(gzipBuffer, { maxOutputLength: 80 * 1024 * 1024 });
  const cleanFilter = subPathFilter.replace(/^\/+|\/+$/g, "");
  const results: ImportedSolFile[] = [];

  let offset = 0;
  let longNameOverride: string | null = null;

  while (offset + 512 <= tar.length && results.length < 50) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const rawName = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const sizeOctal = header.subarray(124, 136).toString("utf8").replace(/\0.*$/, "").trim();
    const typeFlag = String.fromCharCode(header[156]);
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const size = Number.parseInt(sizeOctal || "0", 8) || 0;
    offset += 512;

    const dataEnd = Math.min(offset + size, tar.length);
    const fileData = tar.subarray(offset, dataEnd);
    offset += Math.ceil(size / 512) * 512;

    if (typeFlag === "L") {
      longNameOverride = fileData.toString("utf8").replace(/\0.*$/, "");
      continue;
    }

    const fullEntryName = longNameOverride ?? (prefix ? `${prefix}/${rawName}` : rawName);
    longNameOverride = null;

    if (typeFlag !== "0" && typeFlag !== "\0") continue;

    // Strip top-level archive folder e.g. "TataSwap-HEAD/"
    const firstSlash = fullEntryName.indexOf("/");
    const relPath = firstSlash >= 0 ? fullEntryName.slice(firstSlash + 1) : fullEntryName;
    if (!relPath || !relPath.endsWith(".sol")) continue;

    // Skip dependencies and test suites unless explicitly targeted via subPathFilter
    if (!cleanFilter) {
      const lower = relPath.toLowerCase();
      if (
        lower.includes("node_modules/") ||
        lower.startsWith(".git/") ||
        lower.startsWith("test/") ||
        lower.startsWith("tests/") ||
        lower.includes("/test/") ||
        lower.includes("/tests/")
      ) {
        continue;
      }
    } else if (relPath !== cleanFilter && !relPath.startsWith(`${cleanFilter}/`)) {
      continue;
    }

    if (size <= 0 || size > 200_000) continue;
    const safePath = sanitizeSolPath(relPath) || `contracts/${path.posix.basename(relPath)}`;
    results.push({
      path: safePath,
      name: path.posix.basename(safePath),
      content: fileData.toString("utf8"),
      downloadUrl: `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${relPath}`,
    });
  }

  return results;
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

  // Health & HIMEX Smart Chain defaults
  app.get("/api/health", (_req, res) => {
    const primaryNetwork = {
      name: "HIMEX Smart Chain",
      domain: HIMEX_DOMAIN,
      port: HIMEX_RPC_PORT,
      chainId: HIMEX_CHAIN_ID,
      chainIdHex: `0x${HIMEX_CHAIN_ID.toString(16)}`,
      currencyName: "HIMEX",
      currencySymbol: "HMX",
      rpcUrl: HIMEX_RPC_URL,
      explorerUrl: HIMEX_EXPLORER_URL,
      infoUrl: HIMEX_INFO_URL,
      explorerApiUrl: HIMEX_EXPLORER_API_URL,
      iconUrl: HIMEX_LOGO_URL,
    };

    res.json({
      ok: true,
      service: "TokenChains Studio",
      solcVersion: solc.version(),
      himexNetwork: primaryNetwork,
    });
  });

  // Public read + Owner-signed update for per-chain token creation fees
  app.get("/api/fees", (_req, res) => {
    res.json({
      ok: true,
      ownerWallet: OWNER_FEE_WALLET,
      fees: feeOverrides,
    });
  });

  app.post("/api/fees", (req, res) => {
    try {
      const { chainId, feeNative, message, signature } = req.body as {
        chainId?: unknown;
        feeNative?: unknown;
        message?: unknown;
        signature?: unknown;
      };

      const parsedChainId = Number(chainId);
      if (!Number.isInteger(parsedChainId) || parsedChainId <= 0) {
        return res.status(400).json({ ok: false, error: "Invalid chainId." });
      }
      if (typeof feeNative !== "string" || !FEE_VALUE_RE.test(feeNative.trim())) {
        return res.status(400).json({ ok: false, error: "Invalid fee amount." });
      }
      if (typeof message !== "string" || typeof signature !== "string" || !signature.trim()) {
        return res.status(400).json({ ok: false, error: "Owner signature is required." });
      }

      const cleanedFee = feeNative.trim();
      const expectedPrefix = `TokenChains Studio Fee Update\nChain ID: ${parsedChainId}\nFee: ${cleanedFee}\nTimestamp: `;
      if (!message.startsWith(expectedPrefix)) {
        return res.status(400).json({ ok: false, error: "Invalid fee update message format." });
      }

      const tsStr = message.slice(expectedPrefix.length).trim();
      const ts = Number(tsStr);
      if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 10 * 60 * 1000) {
        return res.status(400).json({ ok: false, error: "Fee update signature expired. Please try again." });
      }

      const signerAddress = verifyMessage(message, signature);
      if (signerAddress.toLowerCase() !== OWNER_FEE_WALLET.toLowerCase()) {
        return res.status(403).json({
          ok: false,
          error: "Unauthorized: only the Owner wallet can edit creation fees.",
        });
      }

      feeOverrides[String(parsedChainId)] = cleanedFee;
      saveFeeOverrides(feeOverrides);

      return res.json({
        ok: true,
        fees: feeOverrides,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to verify fee update signature.";
      return res.status(400).json({ ok: false, error: msg });
    }
  });

  // Fetch public Solidity files from GitHub repo/folder/file URLs (uses codeload/raw to avoid shared-IP API 403 limits)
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
          "Enter a valid public GitHub URL (e.g. https://github.com/owner/repo or https://github.com/owner/repo/tree/main/contracts).",
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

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

      const branch = target.branch || "HEAD";

      // Single blob file via raw.githubusercontent.com (no REST API rate limit)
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
            error: `Could not fetch ${target.subPath} (${branch}) — HTTP ${rawRes.status}.`,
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
              downloadUrl: rawUrl,
            },
          ],
        });
      }

      // Full repo or folder via codeload.github.com tarball (single request, zero API rate limit)
      const tarUrl = `https://codeload.github.com/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/tar.gz/${encodeURIComponent(branch)}`;
      const tarRes = await fetch(tarUrl, { signal: controller.signal });
      if (!tarRes.ok) {
        return res.status(tarRes.status === 404 ? 404 : 502).json({
          success: false,
          error:
            tarRes.status === 404
              ? `Repository ${target.owner}/${target.repo} (${branch}) was not found or is private.`
              : `GitHub archive download returned HTTP ${tarRes.status}.`,
        });
      }

      const contentLenHeader = Number(tarRes.headers.get("content-length") || 0);
      if (contentLenHeader > 25 * 1024 * 1024) {
        return res.status(400).json({
          success: false,
          error: "Repository archive exceeds 25MB limit. Paste a single .sol file URL instead.",
        });
      }

      const gzipBuffer = Buffer.from(await tarRes.arrayBuffer());
      if (gzipBuffer.length > 25 * 1024 * 1024) {
        return res.status(400).json({
          success: false,
          error: "Repository archive exceeds 25MB limit. Paste a single .sol file URL instead.",
        });
      }

      const files = extractSolidityFromTarGz(
        gzipBuffer,
        target.owner,
        target.repo,
        branch,
        target.subPath
      );

      if (files.length === 0) {
        return res.status(404).json({
          success: false,
          error: "No Solidity (.sol) files found at that GitHub location.",
        });
      }

      return res.json({
        success: true,
        repo: `${target.owner}/${target.repo}`,
        branch: target.branch || "main",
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
              error: `Foundry script library "${importPath}" runs in local Forge CLI, not in browser deployment. Compile and deploy the contract files (e.g. WHMX.sol, DepositContract.sol, StakingPool.sol) individually.`,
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

  // Allowlisted RPC probe & JSON-RPC proxy (prevents browser CORS issues for HIMEX Smart Chain & public EVM RPCs)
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
