-- Bookings and the change history must stay, so a deleted account keeps an empty row that nothing personal is left in.
ALTER TABLE users DROP CONSTRAINT users_status_check,
  ADD CONSTRAINT users_status_check CHECK (status IN ('active','suspended','deleted'));
ALTER TABLE businesses DROP CONSTRAINT businesses_status_check,
  ADD CONSTRAINT businesses_status_check CHECK (status IN ('draft','submitted','info_requested','approved','rejected','suspended','closed'));
