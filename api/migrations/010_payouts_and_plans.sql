-- Where a car wash gets its money. Paystack pays it there directly, so WashOut never holds it.
-- Details made with a test key do not work with a live one, so each has its own row.
CREATE TABLE payout_accounts (
  business_id uuid NOT NULL REFERENCES businesses(id),
  test boolean NOT NULL,
  kind text NOT NULL CHECK (kind IN ('mpesa','till','bank')),
  bank_code text NOT NULL,
  bank_name text NOT NULL,
  account_number text NOT NULL,
  subaccount_code text NOT NULL,
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (business_id, test)
);

-- What was agreed when the customer paid. Later changes to the commission do not touch it.
ALTER TABLE payments ADD COLUMN commission_cents int NOT NULL DEFAULT 0 CHECK (commission_cents >= 0),
  ADD COLUMN subaccount_code text;

-- A month without commission, bought by a business. Without one, it pays the commission on each wash.
CREATE TABLE plan_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES businesses(id),
  paid_by uuid NOT NULL REFERENCES users(id),
  amount_kes int NOT NULL CHECK (amount_kes > 0),
  method text NOT NULL CHECK (method IN ('mpesa','card')),
  phone text,
  status text NOT NULL CHECK (status IN ('waiting','paid','failed')),
  test boolean NOT NULL,
  checkout_url text,
  failure text,
  fee_cents int,
  created_at timestamptz NOT NULL,
  checked_at timestamptz,
  paid_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  CHECK ((status = 'paid') = (paid_at IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL))
);
CREATE INDEX ON plan_payments (business_id, created_at DESC);
CREATE UNIQUE INDEX plan_payments_one_waiting ON plan_payments (business_id) WHERE status = 'waiting';
