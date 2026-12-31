-- Money customers pay for bookings. at_wash means the customer will pay on arrival, so WashOut holds nothing.
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  booking_id uuid NOT NULL REFERENCES bookings(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  amount_kes int NOT NULL CHECK (amount_kes > 0),
  method text NOT NULL CHECK (method IN ('mpesa','card','cash')),
  phone text,
  status text NOT NULL CHECK (status IN ('waiting','paid','failed','at_wash','refunding','refunded')),
  -- Made with a test key, so no real money moved.
  test boolean NOT NULL DEFAULT false,
  checkout_url text,
  failure text,
  fee_cents int,
  created_at timestamptz NOT NULL,
  checked_at timestamptz,
  paid_at timestamptz,
  refund_started_at timestamptz,
  -- Set when a copy of the API starts asking Paystack for the refund, so two copies do not both ask.
  refund_claimed_at timestamptz,
  refund_sent_at timestamptz,
  refund_problem text,
  refunded_at timestamptz,
  CHECK ((method = 'cash') = (status = 'at_wash')),
  CHECK (status NOT IN ('paid','refunding','refunded') OR paid_at IS NOT NULL)
);
CREATE INDEX ON payments (customer_id, created_at DESC);
CREATE INDEX ON payments (booking_id);
CREATE INDEX payments_open ON payments (status) WHERE status IN ('waiting','refunding');
-- The database itself refuses to count a booking as paid twice.
CREATE UNIQUE INDEX payments_paid_once ON payments (booking_id) WHERE status = 'paid';
CREATE UNIQUE INDEX payments_one_waiting ON payments (booking_id) WHERE status = 'waiting';

-- However a booking is cancelled, its payment is marked for refund in the same step.
CREATE FUNCTION refund_cancelled_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE payments SET status = 'refunding', refund_started_at = now() WHERE booking_id = NEW.id AND status = 'paid';
  DELETE FROM payments WHERE booking_id = NEW.id AND status = 'at_wash';
  RETURN NEW;
END $$;
CREATE TRIGGER bookings_refund AFTER UPDATE OF status ON bookings
  FOR EACH ROW WHEN (NEW.status = 'cancelled' AND OLD.status <> 'cancelled') EXECUTE FUNCTION refund_cancelled_booking();
