-- Two monthly plans. Each payment keeps the commission it was sold with, so a later price change does not touch a month already paid for.
-- Months bought before this had no commission, which is what Pro is now.
ALTER TABLE plan_payments ADD COLUMN plan text NOT NULL DEFAULT 'pro' CHECK (plan IN ('growth','pro')),
  ADD COLUMN commission_percent float8 NOT NULL DEFAULT 0 CHECK (commission_percent BETWEEN 0 AND 30);
