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

func TestBookingSeries(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "recurring")
	guest := register(t, ts, "visitor")
	start := time.Now().UTC().Add(48 * time.Hour).Truncate(time.Minute)
	slot := func(at time.Time) map[string]any {
		return map[string]any{"title": "Workshop", "starts_at": at, "ends_at": at.Add(time.Hour)}
	}
	endpoint := p("/booking/slots")
	rule := map[string]any{"frequency": "weekly", "count": 3, "time_zone": "Europe/Moscow"}
	series := slot(start)
	series["recurrence"] = rule
	// A conflict at the end must not publish any earlier dates.
	clash := idOf(owner.req("POST", endpoint, slot(start.AddDate(0, 0, 14)), 201))
	owner.req("POST", endpoint, series, 409)
	schedule := func() []any { return owner.req("GET", p("/booking"), nil, 200)["schedule"].([]any) }
	if len(schedule()) != 1 {
		t.Fatal("partial series")
	}
	owner.req("POST", p("/booking/slots/%d/close", clash), nil, 204)
	result := owner.req("POST", endpoint, series, 201)
	ids := result["ids"].([]any)
	if len(ids) != 3 || ids[0] != result["id"] {
		t.Fatal(result)
	}
	second := int64(ids[1].(float64))
	guest.req("POST", p("/booking/slots/%d/reserve", second), map[string]any{"note": "Series"}, 201)
	owner.req("POST", p("/booking/slots/%d/close", idOf(result)), nil, 204)
	if len(guest.req("GET", p("/booking"), nil, 200)["bookings"].([]any)) != 1 {
		t.Fatal("lost independent booking")
	}
	for _, bad := range []map[string]any{
		{"frequency": "weekly", "time_zone": "UTC", "count": 27},
		{"frequency": "daily", "time_zone": "UTC", "count": 1},
		{"frequency": "other", "time_zone": "UTC", "count": 2},
		{"frequency": "daily", "time_zone": "No/Such", "count": 2},
	} {
		series["recurrence"] = bad
		owner.req("POST", endpoint, series, 422)
	}
	far := slot(time.Now().AddDate(0, 6, -1))
	far["recurrence"] = rule
	owner.req("POST", endpoint, far, 422)
	rule["frequency"] = "daily"
	daily := slot(start.AddDate(0, 0, 20))
	daily["recurrence"] = rule
	owner.req("POST", endpoint, daily, 201)
	if len(schedule()) != 7 {
		t.Fatal("unexpected schedule size")
	}
	_, err := srv.store.Pool().Exec(t.Context(), `INSERT INTO booking_slots(owner_id,title,starts_at,ends_at)
 SELECT $1,'capacity',now()+interval '50 days'+n*interval '1 hour',now()+interval '50 days'+n*interval '1 hour'+interval '20 minutes' FROM generate_series(1,294) n`, owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	over := slot(start.AddDate(0, 0, 30))
	over["recurrence"] = rule
	owner.req("POST", endpoint, over, 409)
}

func TestBookingDST(t *testing.T) {
	rule := &bookingRecurrence{Frequency: "daily", Count: 3, Zone: "America/New_York"}
	first := time.Date(2027, 3, 13, 14, 0, 0, 0, time.UTC)
	starts, ok := bookingStarts(first, first.Add(4*24*time.Hour), rule)
	if !ok || len(starts) != 3 || starts[1].Sub(first) != 23*time.Hour || starts[1].Hour() != 9 {
		t.Fatal(starts)
	}
	missing := time.Date(2027, 3, 13, 7, 30, 0, 0, time.UTC)
	if _, ok = bookingStarts(missing, first.Add(4*24*time.Hour), rule); ok {
		t.Fatal("nonexistent clock time accepted")
	}
}
