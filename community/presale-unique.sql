-- Review and apply only to an explicitly approved isolated database.
BEGIN;
LOCK TABLE purchases IN SHARE ROW EXCLUSIVE MODE;
CREATE UNIQUE INDEX purchases_canonical_tx_hash_unique ON purchases (lower(tx_hash));
ALTER TABLE purchases ADD CONSTRAINT purchases_canonical_hash_format CHECK (tx_hash IS NOT NULL AND tx_hash ~ '^0x[0-9a-f]{64}$') NOT VALID;
COMMIT;
