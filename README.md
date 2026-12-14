# walletcheck

Paste Solana wallet addresses and see which of them have created token mints.

## Deploy on Railway

1. New Project → Deploy from GitHub repo → `sshrader/walletcheck`.
2. In **Variables**, add:
   - `HELIUS_API_KEY`: from https://helius.dev
   - `APP_PASSWORD`: a long password of your choosing
3. In **Settings → Networking**, choose **Generate Domain**.
4. Open the domain. Enter any username and your `APP_PASSWORD`.

## Run locally (Node 20+)

    HELIUS_API_KEY=... APP_PASSWORD=... npm start

## What counts as "created"

A successful transaction the wallet signed that initialized a new mint (SPL Token or
Token-2022), including launchpad mints. This also picks up NFT mints and can pick up
liquidity-pool tokens, so check the Type and Decimals columns.

A wallet is only reported as having no mints if its whole history was scanned.
If it hit the per-wallet transaction limit, the result says older history was not checked.

Uses `getTransactionsForAddress`, and falls back to standard RPC calls (slower) if that
method is unavailable on your plan.
