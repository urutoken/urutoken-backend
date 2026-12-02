BEGIN;
-- Dedicated staging projection; legacy purchases are not evidence of verification.
CREATE TABLE IF NOT EXISTS community_verified_purchases (
 tx_hash text PRIMARY KEY CHECK(tx_hash ~ '^0x[0-9a-f]{64}$'),
 wallet text NOT NULL CHECK(wallet ~ '^0x[0-9a-f]{40}$'),
 contract_address text NOT NULL CHECK(contract_address ~ '^0x[0-9a-f]{40}$'),
 chain_id integer NOT NULL CHECK(chain_id=1),
 block_hash text NOT NULL CHECK(block_hash ~ '^0x[0-9a-f]{64}$'),
 currency text NOT NULL CHECK(currency IN ('ETH','WETH','USDT','USDC','DAI','WBTC','LINK','AAVE','UNI')),
 amount numeric(78,18) NOT NULL CHECK(amount>0),
 tokens numeric(78,18) NOT NULL CHECK(tokens>0),
 purchased_at timestamptz NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_verified_purchases_wallet_idx ON community_verified_purchases(wallet,purchased_at DESC,tx_hash);
COMMIT;
