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

const SAFE_FILENAME_RE = /^[a-zA-Z0-9_.\-/]{1,120}\.sol$/;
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
  app.use(express.json({ limit: "512kb" }));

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

  // Real Solidity compiler endpoint using solc
  app.post("/api/compile", (req, res) => {
    try {
      const { fileName, sourceCode, optimizerEnabled, optimizerRuns } = req.body as {
        fileName?: unknown;
        sourceCode?: unknown;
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

      const runs =
        typeof optimizerRuns === "number" && Number.isInteger(optimizerRuns) && optimizerRuns >= 1 && optimizerRuns <= 10_000
          ? optimizerRuns
          : 200;

      const input = {
        language: "Solidity",
        sources: {
          [fileName]: {
            content: sourceCode,
          },
        },
        settings: {
          evmVersion: "paris",
          optimizer: {
            enabled: Boolean(optimizerEnabled ?? true),
            runs,
          },
          outputSelection: {
            "*": {
              "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "evm.gasEstimates", "metadata"],
            },
          },
        },
      };

      const rawOutput = solc.compile(JSON.stringify(input));
      const parsed = JSON.parse(rawOutput) as {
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

      const allMessages = parsed.errors ?? [];
      const errors = allMessages.filter((item) => item.severity === "error");
      const warnings = allMessages.filter((item) => item.severity !== "error");

      const compiledContracts: CompiledContractOutput[] = [];
      const fileContracts = parsed.contracts?.[fileName] ?? {};
      for (const [contractName, artifact] of Object.entries(fileContracts)) {
        const bytecodeObj = artifact.evm?.bytecode?.object ?? "";
        if (!bytecodeObj) continue;
        compiledContracts.push({
          contractName,
          fileName,
          abi: artifact.abi ?? [],
          bytecode: bytecodeObj.startsWith("0x") ? bytecodeObj : `0x${bytecodeObj}`,
          deployedBytecode: artifact.evm?.deployedBytecode?.object
            ? `0x${artifact.evm.deployedBytecode.object}`
            : "0x",
          metadata: artifact.metadata ?? "",
          gasEstimates: artifact.evm?.gasEstimates ?? null,
        });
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
