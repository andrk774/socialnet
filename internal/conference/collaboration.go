package conference

import (
	"errors"
	"slices"
	"strings"
)

// A ticket is valid only on the requesting browser connection. Admission
// never starts capture or bypasses capacity and recording consent checks.
type Ticket struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Client  string `json:"client,omitempty"`
	Session string `json:"session,omitempty"`
	Seen    int64  `json:"seen,omitempty"`
	Status  string `json:"status"`
}

func (r *Room) ticket(uid int64, session, client string) *Ticket {
	for i := range r.Queue {
		t := &r.Queue[i]
		if t.ID == uid && t.Session == session && t.Client == client {
			return t
		}
	}
	return nil
}
func (r *Room) TouchTicket(uid int64, session, client string, now int64) {
	if t := r.ticket(uid, session, client); t != nil && t.Status != "denied" {
		t.Seen = now
	}
}
func (r *Room) dropTicket(uid int64) {
	r.Queue = slices.DeleteFunc(r.Queue, func(t Ticket) bool { return t.ID == uid })
}
func (r *Room) ask(uid int64, session, name string, a Action, now int64) error {
	if !r.Lobby || r.Owner == uid || slices.ContainsFunc(r.People, func(p Person) bool { return p.ID == uid }) {
		return ErrForbidden
	}
	if t := r.ticket(uid, session, a.Client); t != nil && t.Status != "denied" {
		t.Seen = now
		return nil
	}
	if len(r.Queue) >= 128 {
		return ErrConflict
	}
	r.dropTicket(uid)
	r.Queue = append(r.Queue, Ticket{uid, name, a.Client, session, now, "pending"})
	return nil
}
func (r *Room) decide(a Action, now int64) error {
	for i := range r.Queue {
		t := &r.Queue[i]
		if t.ID == a.Target && t.Status == "pending" {
			t.Status = "denied"
			if a.Action == "admit" {
				t.Status = "approved"
			}
			t.Seen = now
			return nil
		}
	}
	return ErrConflict
}

type Card struct {
	ID     int64  `json:"id"`
	Zone   int    `json:"zone"`
	Author int64  `json:"author"`
	Name   string `json:"name"`
	Kind   string `json:"kind"`
	Text   string `json:"text"`
	Done   bool   `json:"done"`
	Key    string `json:"key,omitempty"`
}

func (r *Room) boardAction(p *Person, a Action) error {
	if p.Viewer || p.Zone != a.Zone {
		return ErrForbidden
	}
	if a.Action == "board_add" {
		if !validText(a.Text, 320) || !slices.Contains([]string{"idea", "decision", "task"}, a.Type) || a.Key == "" || len(a.Key) > 64 {
			return ErrInvalid
		}
		for _, c := range r.Board {
			if c.Key == a.Key && c.Author == p.ID {
				return nil
			}
		}
		if len(r.Board) >= 128 {
			return errors.New("на доске нет места, уберите лишние карточки")
		}
		r.Sequence++
		r.Board = append(r.Board, Card{r.Sequence, p.Zone, p.ID, p.Name, a.Type, strings.TrimSpace(a.Text), false, a.Key})
		return nil
	}
	for i, c := range r.Board {
		if c.Zone != p.Zone || c.ID != a.Target {
			continue
		}
		if c.Author != p.ID && p.ID != r.Owner {
			return ErrForbidden
		}
		if a.Action == "board_delete" {
			r.Board = slices.Delete(r.Board, i, i+1)
			return nil
		}
		if a.Action == "board_done" && c.Kind == "task" {
			r.Board[i].Done = a.Value
			return nil
		}
		return ErrInvalid
	}
	return ErrConflict
}
