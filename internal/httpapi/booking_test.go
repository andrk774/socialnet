package httpapi

import (
	"sync"
	"testing"
	"time"
)

func TestBookingLifecycle(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "owner")
	a := register(t, ts, "guest_a")
	b := register(t, ts, "guest_b")
	start := time.Now().UTC().Add(48 * time.Hour).Truncate(time.Minute)
	input := map[string]any{"title": "Консультация", "starts_at": start, "ends_at": start.Add(time.Hour)}
	slot := idOf(owner.req("POST", p("/booking/slots"), input, 201))
	owner.req("POST", p("/booking/slots"), input, 409)
	input["ends_at"] = start.Add(5 * time.Minute)
	owner.req("POST", p("/booking/slots"), input, 422)
	a.req("POST", p("/booking/slots/%d/close", slot), nil, 404)
	var wg sync.WaitGroup
	codes := make(chan int, 2)
	for _, u := range []*tuser{a, b} {
		wg.Go(func() {
			code, _ := u.do("POST", p("/booking/slots/%d/reserve", slot), u.Token, map[string]any{"note": "booking test"})
			codes <- code
		})
	}
	wg.Wait()
	close(codes)
	counts := map[int]int{}
	for code := range codes {
		counts[code]++
	}
	if counts[201] != 1 || counts[409] != 1 {
		t.Fatalf("double booking: %v", counts)
	}
	var bookingID, guestID int64
	if e := srv.store.Pool().QueryRow(t.Context(), `SELECT id,guest_id FROM bookings WHERE slot_id=$1 AND status='booked'`, slot).Scan(&bookingID, &guestID); e != nil {
		t.Fatal(e)
	}
	winner, other := a, b
	if guestID == b.ID {
		winner, other = b, a
	}
	winner.req("POST", p("/booking/slots/%d/reserve", slot), map[string]any{"note": "booking test"}, 200)
	other.req("POST", p("/booking/%d/cancel", bookingID), nil, 404)
	visible := other.req("GET", p("/booking"), nil, 200)
	if len(visible["bookings"].([]any)) != 0 {
		t.Fatal("another guest sees private bookings")
	}
	winner.req("POST", p("/booking/%d/cancel", bookingID), nil, 204)
	other.req("POST", p("/booking/slots/%d/reserve", slot), map[string]any{"note": "second booking"}, 201)
	owner.req("POST", p("/booking/slots/%d/close", slot), nil, 204)
	other.req("POST", p("/booking/slots/%d/reserve", slot), map[string]any{"note": ""}, 409)
	var active int
	if e := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM bookings WHERE slot_id=$1 AND status='booked'`, slot).Scan(&active); e != nil || active != 0 {
		t.Fatalf("close did not cancel: %d %v", active, e)
	}
}
