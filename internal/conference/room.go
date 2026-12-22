// Package conference implements the bounded, private conference state machine.
// The HTTP adapter must lock the room and validate current chat membership first.
package conference

import (
	"errors"
	"math"
	"slices"
	"strings"
	"unicode/utf8"

	"socialnet/internal/emoji"
)

var ErrForbidden = errors.New("нет доступа к этому действию")
var ErrConflict = errors.New("состояние звонка изменилось. Обновите страницу")
var ErrInvalid = errors.New("проверьте параметры действия")

const MaxSpeakers = 8
const MaxViewers = 8

type Person struct {
	ID               int64  `json:"id"`
	Name             string `json:"name"`
	Client           string `json:"client"`
	Session          string `json:"session"`
	Zone             int    `json:"zone"`
	Seen             int64  `json:"seen"`
	Viewer           bool   `json:"viewer"`
	Mic              bool   `json:"mic"`
	Camera           bool   `json:"camera"`
	Hand             bool   `json:"hand"`
	MuteVersion      int    `json:"mute_version"`
	CameraVersion    int    `json:"camera_version"`
	RecordConsent    bool   `json:"record_consent"`
	BroadcastConsent bool   `json:"broadcast_consent"`
}
type Entry struct {
	ID   int64  `json:"id"`
	User int64  `json:"user"`
	Name string `json:"name"`
	Text string `json:"text"`
	Zone int    `json:"zone"`
	At   int64  `json:"at"`
	Key  string `json:"key,omitempty"`
}
type Signal struct {
	From string `json:"from"`
	To   string `json:"to"`
	Type string `json:"type"`
	SDP  string `json:"sdp"`
	Key  string `json:"key"`
	At   int64  `json:"at"`
}
type Zone struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}
type Watch struct {
	Video    string  `json:"video"`
	Position float64 `json:"position"`
	Playing  bool    `json:"playing"`
	At       int64   `json:"at"`
	Zone     int     `json:"zone"`
}
type Room struct {
	Lobby                bool     `json:"lobby"`
	Queue                []Ticket `json:"queue,omitempty"`
	Board                []Card   `json:"board,omitempty"`
	Revision             int64    `json:"revision"`
	Title                string   `json:"title"`
	Owner                int64    `json:"owner"`
	Ended                bool     `json:"ended"`
	People               []Person `json:"people"`
	Zones                []Zone   `json:"zones"`
	Signals              []Signal `json:"signals"`
	Chat                 []Entry  `json:"chat"`
	Captions             []Entry  `json:"captions"`
	Reactions            []Entry  `json:"reactions"`
	Watch                *Watch   `json:"watch"`
	Recording            string   `json:"recording"`
	Broadcast            string   `json:"broadcast"`
	BroadcastTitle       string   `json:"broadcast_title"`
	BroadcastDescription string   `json:"broadcast_description"`
	Sequence             int64    `json:"sequence"`
	NextZone             int      `json:"next_zone"`
}
type Action struct {
	Action           string  `json:"action"`
	Client           string  `json:"client"`
	Target           int64   `json:"target"`
	Zone             int     `json:"zone"`
	Text             string  `json:"text"`
	Description      string  `json:"description"`
	Value            bool    `json:"value"`
	Mic              bool    `json:"mic"`
	Camera           bool    `json:"camera"`
	Viewer           bool    `json:"viewer"`
	RecordConsent    bool    `json:"record_consent"`
	BroadcastConsent bool    `json:"broadcast_consent"`
	To               string  `json:"to"`
	Type             string  `json:"type"`
	SDP              string  `json:"sdp"`
	Key              string  `json:"key"`
	Video            string  `json:"video"`
	Position         float64 `json:"position"`
}

func New(title string, owner int64) Room {
	return Room{Title: title, Owner: owner, Zones: []Zone{{0, "Общий зал"}}, NextZone: 1}
}
func (r *Room) Person(client string) *Person {
	for i := range r.People {
		if r.People[i].Client == client {
			return &r.People[i]
		}
	}
	return nil
}
func (r *Room) Prune(now int64, members []int64) {
	r.Queue = slices.DeleteFunc(r.Queue, func(t Ticket) bool { return t.Seen < now-45000 || !slices.Contains(members, t.ID) })
	r.People = slices.DeleteFunc(r.People, func(p Person) bool { return p.Seen < now-30000 || !slices.Contains(members, p.ID) })
	r.Signals = slices.DeleteFunc(r.Signals, func(s Signal) bool {
		a, b := r.Person(s.From), r.Person(s.To)
		return s.At < now-60000 || a == nil || b == nil || !r.canSignal(a, b)
	})
	r.Reactions = slices.DeleteFunc(r.Reactions, func(e Entry) bool { return e.At < now-6000 })
	r.checkCapture()
}
func (r *Room) canSignal(a, b *Person) bool {
	if a.Client == b.Client {
		return false
	}
	if a.Viewer || b.Viewer {
		return (a.Viewer && b.Client == r.Broadcast) || (b.Viewer && a.Client == r.Broadcast)
	}
	return a.Zone == b.Zone
}
func (r *Room) consent(record bool) bool {
	for _, p := range r.People {
		if !p.Viewer && p.Zone == 0 && ((record && !p.RecordConsent) || (!record && !p.BroadcastConsent)) {
			return false
		}
	}
	return true
}
func (r *Room) checkCapture() {
	if p := r.Person(r.Recording); p == nil || p.Zone != 0 || !r.consent(true) {
		r.Recording = ""
	}
	if p := r.Person(r.Broadcast); p == nil || p.Zone != 0 || !r.consent(false) {
		r.Broadcast = ""
	}
}
func validText(s string, max int) bool {
	return strings.TrimSpace(s) != "" && utf8.RuneCountInString(s) <= max
}
func (r *Room) Apply(uid int64, session, name string, a Action, now int64) error {
	return r.ApplyWithLimits(uid, session, name, a, now, MaxSpeakers, MaxViewers)
}

// Limits are loaded by the HTTP adapter, never from the caller's room action.
// Existing participants may heartbeat/rejoin even after an administrator lowers them.
func (r *Room) ApplyWithLimits(uid int64, session, name string, a Action, now int64, maxSpeakers, maxViewers int) error {
	if maxSpeakers < 2 || maxSpeakers > 32 || maxViewers < 1 || maxViewers > 128 {
		return ErrInvalid
	}
	if r.Ended {
		return ErrConflict
	}
	if len(a.Client) != 36 {
		return ErrInvalid
	}
	p := r.Person(a.Client)
	if a.Action == "request_entry" {
		return r.ask(uid, session, name, a, now)
	}
	if a.Action == "cancel_request" {
		if r.ticket(uid, session, a.Client) == nil {
			return ErrForbidden
		}
		r.dropTicket(uid)
		return nil
	}
	if a.Action == "join" {
		if p != nil {
			if p.ID != uid || p.Session != session {
				return ErrForbidden
			}
			p.Seen = now
			return nil
		}
		if r.Lobby && uid != r.Owner {
			if t := r.ticket(uid, session, a.Client); t == nil || t.Status != "approved" {
				return ErrForbidden
			}
		}
		n := 0
		for _, q := range r.People {
			if q.ID == uid {
				return errors.New("звонок уже открыт на другом устройстве или вкладке")
			}
			if q.Viewer == a.Viewer {
				n++
			}
		}
		if (!a.Viewer && n >= maxSpeakers) || (a.Viewer && n >= maxViewers) {
			return errors.New("комната заполнена")
		}
		if a.Viewer && r.Broadcast == "" {
			return errors.New("эфир ещё не начался")
		}
		if !a.Viewer && ((r.Recording != "" && !a.RecordConsent) || (r.Broadcast != "" && !a.BroadcastConsent)) {
			return errors.New("для входа нужно согласие на текущую запись или эфир")
		}
		r.dropTicket(uid)
		r.People = append(r.People, Person{ID: uid, Name: name, Session: session, Client: a.Client, Seen: now, Viewer: a.Viewer, Mic: a.Mic && !a.Viewer, Camera: a.Camera && !a.Viewer, RecordConsent: a.RecordConsent, BroadcastConsent: a.BroadcastConsent})
		return nil
	}
	if p == nil || p.ID != uid || p.Session != session {
		return ErrForbidden
	}
	p.Seen = now
	host := uid == r.Owner && !p.Viewer
	switch a.Action {
	case "admit", "deny":
		if !host || !r.Lobby {
			return ErrForbidden
		}
		return r.decide(a, now)
	case "board_add", "board_delete", "board_done":
		return r.boardAction(p, a)
	case "heartbeat":
	case "leave":
		r.People = slices.DeleteFunc(r.People, func(q Person) bool { return q.Client == a.Client })
	case "end":
		if !host {
			return ErrForbidden
		}
		r.Ended = true
		r.Queue = nil
		r.People = nil
		r.Signals = nil
		r.Recording = ""
		r.Broadcast = ""
	case "media":
		if p.Viewer {
			return ErrForbidden
		}
		p.Mic = a.Mic
		p.Camera = a.Camera
	case "consent":
		p.RecordConsent = a.RecordConsent
		p.BroadcastConsent = a.BroadcastConsent
	case "hand":
		if p.Viewer {
			return ErrForbidden
		}
		p.Hand = a.Value
	case "reaction", "chat", "caption":
		max := 2000
		if a.Action == "caption" {
			max = 500
		}
		if a.Action == "reaction" {
			if !slices.Contains(emoji.Reactions, a.Text) {
				return ErrInvalid
			}
			max = 8
		}
		if !validText(a.Text, max) || len(a.Key) > 64 {
			return ErrInvalid
		}
		if a.Action == "caption" && (!p.Mic || p.Viewer) {
			return ErrForbidden
		}
		target := &r.Chat
		if a.Action == "caption" {
			target = &r.Captions
		}
		if a.Action == "reaction" {
			target = &r.Reactions
		}
		for _, e := range *target {
			if a.Key != "" && e.User == uid && e.Key == a.Key {
				return nil
			}
		}
		r.Sequence++
		*target = append(*target, Entry{ID: r.Sequence, User: uid, Name: name, Text: a.Text, Zone: p.Zone, At: now, Key: a.Key})
		if len(*target) > 256 {
			*target = (*target)[len(*target)-256:]
		}
	case "mute", "camera_off", "lower_hands":
		if !host {
			return ErrForbidden
		}
		for i := range r.People {
			q := &r.People[i]
			if a.Target != 0 && q.ID != a.Target {
				continue
			}
			if a.Action == "mute" {
				q.MuteVersion++
				q.Mic = false
			}
			if a.Action == "camera_off" {
				q.CameraVersion++
				q.Camera = false
			}
			if a.Action == "lower_hands" {
				q.Hand = false
			}
		}
	case "zone_create":
		if !host {
			return ErrForbidden
		}
		if !validText(a.Text, 60) || len(r.Zones) >= 9 {
			return ErrInvalid
		}
		r.Zones = append(r.Zones, Zone{r.NextZone, a.Text})
		r.NextZone++
	case "zone_move":
		if !host && a.Target != uid {
			return ErrForbidden
		}
		if !slices.ContainsFunc(r.Zones, func(z Zone) bool { return z.ID == a.Zone }) {
			return ErrInvalid
		}
		for i := range r.People {
			q := &r.People[i]
			if q.ID == a.Target {
				if q.Viewer {
					return ErrForbidden
				}
				if a.Zone == 0 && ((r.Recording != "" && !q.RecordConsent) || (r.Broadcast != "" && !q.BroadcastConsent)) {
					return ErrConflict
				}
				q.Zone = a.Zone
			}
		}
	case "zone_delete":
		if !host {
			return ErrForbidden
		}
		if a.Zone == 0 {
			return ErrInvalid
		}
		// Closing a breakout stops capture before returning its participants to the main room.
		r.Recording = ""
		r.Broadcast = ""
		r.Board = slices.DeleteFunc(r.Board, func(c Card) bool { return c.Zone == a.Zone })
		r.Zones = slices.DeleteFunc(r.Zones, func(z Zone) bool { return z.ID == a.Zone })
		for i := range r.People {
			if r.People[i].Zone == a.Zone {
				r.People[i].Zone = 0
			}
		}
	case "record":
		if !a.Value {
			if r.Recording != a.Client && !host {
				return ErrForbidden
			}
			r.Recording = ""
			break
		}
		if !host || p.Zone != 0 {
			return ErrForbidden
		}
		if !r.consent(true) {
			return errors.New("не все участники общего зала разрешили запись")
		}
		r.Recording = a.Client
	case "broadcast":
		if !host || p.Zone != 0 {
			return ErrForbidden
		}
		if !a.Value {
			r.Broadcast = ""
			break
		}
		if !validText(a.Text, 120) || utf8.RuneCountInString(a.Description) > 1000 {
			return ErrInvalid
		}
		if !r.consent(false) {
			return errors.New("не все участники общего зала разрешили эфир")
		}
		r.Broadcast = a.Client
		r.BroadcastTitle = a.Text
		r.BroadcastDescription = a.Description
	case "watch":
		if !host {
			return ErrForbidden
		}
		if a.Video == "" {
			r.Watch = nil
			break
		}
		if len(a.Video) != 36 || a.Position < 0 || a.Position > 86400 || math.IsNaN(a.Position) || math.IsInf(a.Position, 0) {
			return ErrInvalid
		}
		r.Watch = &Watch{a.Video, a.Position, a.Value, now, p.Zone}
	case "signal":
		q := r.Person(a.To)
		if q == nil || !r.canSignal(p, q) {
			return ErrForbidden
		}
		if !slices.Contains([]string{"offer", "answer"}, a.Type) || !strings.HasPrefix(a.SDP, "v=0") || len(a.SDP) > 64000 || len(a.Key) != 36 {
			return ErrInvalid
		}
		// Only the canonical peer originates offers; a broadcaster originates offers to viewers.
		initiator := p.Client < q.Client
		if q.Viewer {
			initiator = true
		}
		if p.Viewer {
			initiator = false
		}
		if (a.Type == "offer") != initiator {
			return ErrForbidden
		}
		r.Signals = slices.DeleteFunc(r.Signals, func(s Signal) bool { return s.From == p.Client && s.To == q.Client && s.Type == a.Type })
		r.Signals = append(r.Signals, Signal{p.Client, q.Client, a.Type, a.SDP, a.Key, now})
	default:
		return ErrInvalid
	}
	r.checkCapture()
	r.Signals = slices.DeleteFunc(r.Signals, func(s Signal) bool {
		a, b := r.Person(s.From), r.Person(s.To)
		return a == nil || b == nil || !r.canSignal(a, b)
	})
	return nil
}

// View never exposes sessions, other peers' SDP, or another breakout's chat/captions.
func (r Room) View(uid int64, session, client string) Room {
	r.People = append([]Person{}, r.People...)
	p := r.Person(client)
	joined := p != nil && p.ID == uid && p.Session == session
	zone := -1
	if joined {
		zone = p.Zone
	}
	r.Signals = slices.DeleteFunc(append([]Signal{}, r.Signals...), func(s Signal) bool { return !joined || s.To != client })
	filter := func(entries []Entry) []Entry {
		return slices.DeleteFunc(append([]Entry{}, entries...), func(e Entry) bool { return e.Zone != zone })
	}
	var tickets []Ticket
	for _, t := range r.Queue {
		if (joined && uid == r.Owner && !p.Viewer && t.Status == "pending") || (t.ID == uid && t.Session == session && t.Client == client) {
			tickets = append(tickets, Ticket{ID: t.ID, Name: t.Name, Status: t.Status})
		}
	}
	r.Queue = tickets
	r.Board = slices.DeleteFunc(slices.Clone(r.Board), func(c Card) bool { return !joined || p.Viewer || c.Zone != zone })
	if !joined && r.Lobby && uid != r.Owner {
		r.People = nil
		r.Zones = nil
		r.BroadcastTitle = ""
		r.BroadcastDescription = ""
		// Only show the capture indicators to admitted participants.
		if t := slices.IndexFunc(tickets, func(t Ticket) bool { return t.Status == "approved" }); t < 0 {
			r.Recording = ""
			r.Broadcast = ""
		}
	}
	r.Chat = filter(r.Chat)
	r.Captions = filter(r.Captions)
	r.Reactions = filter(r.Reactions)
	if r.Watch != nil && r.Watch.Zone != zone {
		r.Watch = nil
	}
	for i := range r.People {
		r.People[i].Session = ""
	}
	return r
}
