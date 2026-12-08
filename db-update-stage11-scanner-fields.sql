-- Add extended identity/passport fields to customers table for Smart Scanner sync
ALTER TABLE customers ADD COLUMN IF NOT EXISTS birth_date VARCHAR(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS gender VARCHAR(10);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS nationality VARCHAR(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS passport_expiry VARCHAR(20);
