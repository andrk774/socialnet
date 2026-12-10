CREATE TABLE booking_slots (
 id bigserial PRIMARY KEY,
 owner_id bigint NOT NULL REFERENCES users(id),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 closed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends_at >= starts_at + interval '15 minutes' AND ends_at <= starts_at + interval '8 hours')
);
CREATE INDEX booking_slots_schedule ON booking_slots(owner_id,starts_at) WHERE NOT closed;
CREATE TABLE bookings (
 id bigserial PRIMARY KEY,
 slot_id bigint NOT NULL REFERENCES booking_slots(id),
 guest_id bigint NOT NULL REFERENCES users(id),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 cancelled_at timestamptz
);
CREATE UNIQUE INDEX booking_one_active ON bookings(slot_id) WHERE status='booked';
CREATE INDEX booking_guest ON bookings(guest_id,created_at DESC);
