# TokenChains Studio — HIMEX Smart Chain (HMX) IDE & ERC-20 Token Creator

Remix-style Solidity IDE and ERC-20 Token Creator pre-configured for **HIMEX Smart Chain (`HMX`)** (`https://rpchimex.duckdns.org/rpc`, Chain ID `810161` / `0xc5cb1`, Explorer `https://explorerhimex.duckdns.org`, Info `https://himex.duckdns.org`).

## Features
- **ERC-20 Token Creator**: Fixed Supply, Mintable, Burnable, and Mintable + Burnable Solidity `0.8.20` templates with optional Max Supply Cap.
- **Solidity IDE & Compiler**: Real `solc` compilation via `/api/compile` with ABI and EVM bytecode export.
- **Wallets**: MetaMask (EIP-6963 & `window.ethereum`) and WalletConnect v2 QR pairing.
- **Deploy & Interact**: Deploy contracts on-chain and execute `transfer`, `mint`, `burn`, `approve`, `balanceOf`, and `totalSupply`.
- **Transaction History**: Persistent local ledger with Block Explorer links.

## Deploy on Render

### Option 1: Render Blueprint (Recommended)
1. Push this repository to GitHub.
2. In Render, click **New → Blueprint** and select your repository.
3. Render automatically reads `render.yaml` and `.nvmrc` (`Node 22.23.5`) and deploys with:
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`

### Option 2: Manual Render Web Service
- **Runtime**: Node (`22.23.5` from `.nvmrc`)
- **Build Command**: `npm install --include=dev && npm run build`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`
- **Environment Variables**:
  - `NODE_ENV=production`
  - `NODE_VERSION=22.23.5`
  - `HIMEX_DOMAIN=rpchimex.duckdns.org`
  - `HIMEX_RPC_PORT=443`
  - `HIMEX_RPC_URL=https://rpchimex.duckdns.org/rpc`
  - `HIMEX_CHAIN_ID=810161`
  - `HIMEX_EXPLORER_URL=https://explorerhimex.duckdns.org`
  - `HIMEX_INFO_URL=https://himex.duckdns.org`
  - `HIMEX_EXPLORER_API_URL=https://explorerhimex.duckdns.org/api/v1`
  - `HIMEX_LOGO_URL=https://gateway.pinata.cloud/ipfs/bafkreibo2rh25mov53dumr4ddpwdseal3sov3gq7f6t7zdojmxv266nhgy`
  - `VITE_WALLETCONNECT_PROJECT_ID=b975525d04c279d5214e35c6fbb85b4a`
