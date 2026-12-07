// Package arcade validates built-in game results by replaying the rules on the server.
package arcade

import "errors"

type Event struct {
	Tick   int    `json:"t"`
	Action string `json:"a"`
}
type Result struct {
	Score int  `json:"score"`
	Lines int  `json:"lines"`
	Ticks int  `json:"ticks"`
	Won   bool `json:"won"`
}

var shapes = [][][]int{nil, {{1, 1, 1, 1}}, {{2, 2}, {2, 2}}, {{0, 3, 0}, {3, 3, 3}}, {{0, 4, 4}, {4, 4, 0}}, {{5, 5, 0}, {0, 5, 5}}, {{6, 0, 0}, {6, 6, 6}}, {{0, 0, 7}, {7, 7, 7}}}

type game struct {
	board                                     [20][10]int
	bag, queue                                []int
	piece                                     [][]int
	seed                                      uint32
	mode                                      string
	x, y, id, held, score, lines, ticks, fall int
	canHold, over, won                        bool
}

func (g *game) random() float64 {
	x := g.seed
	x ^= x << 13
	x ^= x >> 17
	x ^= x << 5
	g.seed = x
	return float64(x) / 4294967296
}
func (g *game) pick() int {
	if len(g.bag) == 0 {
		g.bag = []int{1, 2, 3, 4, 5, 6, 7}
		for i := 6; i > 0; i-- {
			j := int(g.random() * float64(i+1))
			g.bag[i], g.bag[j] = g.bag[j], g.bag[i]
		}
	}
	n := g.bag[len(g.bag)-1]
	g.bag = g.bag[:len(g.bag)-1]
	return n
}
func (g *game) fits(x, y int, p [][]int) bool {
	for j, row := range p {
		for i, v := range row {
			if v != 0 && (x+i < 0 || x+i >= 10 || y+j < 0 || y+j >= 20 || g.board[y+j][x+i] != 0) {
				return false
			}
		}
	}
	return true
}
func (g *game) position(id int) {
	g.id = id
	g.piece = shapes[id]
	g.x = (10 - len(g.piece[0])) / 2
	g.y = 0
	if !g.fits(g.x, g.y, g.piece) {
		g.over = true
	}
}
func (g *game) spawn() {
	id := g.queue[0]
	g.queue = g.queue[1:]
	g.position(id)
	g.queue = append(g.queue, g.pick())
}
func (g *game) level() int { return 1 + g.lines/10 }
func (g *game) lock() {
	for j, row := range g.piece {
		for i, v := range row {
			if v != 0 {
				g.board[g.y+j][g.x+i] = v
			}
		}
	}
	var b [20][10]int
	dest := 19
	for y := 19; y >= 0; y-- {
		full := true
		for _, v := range g.board[y] {
			if v == 0 {
				full = false
				break
			}
		}
		if !full {
			b[dest] = g.board[y] // #nosec G602 -- dest starts at 19 and decreases at most once for each of the 20 visited rows; dest >= y >= 0.
			dest--
		}
	}
	n := dest + 1
	points := 0
	switch n {
	case 0:
	case 1:
		points = 100
	case 2:
		points = 300
	case 3:
		points = 500
	case 4:
		points = 800
	default:
		// A legal tetromino clears at most four rows.
		g.over = true
		return
	}
	g.score += points * g.level()
	g.lines += n
	g.board = b
	g.canHold = true
	if g.mode == "sprint" && g.lines >= 40 {
		g.won = true
		g.over = true
		return
	}
	g.spawn()
}
func (g *game) down(manual bool) {
	if g.fits(g.x, g.y+1, g.piece) {
		g.y++
		if manual {
			g.score++
		}
	} else {
		g.lock()
	}
}
func (g *game) step() {
	if g.over {
		return
	}
	g.ticks++
	if g.ticks >= 36000 {
		g.over = true
		return
	}
	g.fall++
	speed := max(90, 850-(g.level()-1)*65)
	if g.fall >= (speed+99)/100 {
		g.fall = 0
		g.down(false)
	}
}
func (g *game) act(a string) {
	switch a {
	case "left", "right":
		dx := 1
		if a == "left" {
			dx = -1
		}
		if g.fits(g.x+dx, g.y, g.piece) {
			g.x += dx
		}
	case "rotate":
		p := make([][]int, len(g.piece[0]))
		for i := range p {
			p[i] = make([]int, len(g.piece))
			for j := range p[i] {
				p[i][j] = g.piece[len(g.piece)-1-j][i]
			}
		}
		for _, dx := range []int{0, -1, 1, -2, 2} {
			if g.fits(g.x+dx, g.y, p) {
				g.piece = p
				g.x += dx
				break
			}
		}
	case "down":
		g.down(true)
	case "drop":
		for g.fits(g.x, g.y+1, g.piece) {
			g.y++
			g.score += 2
		}
		g.lock()
		g.fall = 0
	case "hold":
		if g.canHold {
			old := g.id
			if g.held != 0 {
				g.position(g.held)
			} else {
				g.spawn()
			}
			g.held = old
			g.canHold = false
			g.fall = 0
		}
	}
}

// Replay accepts only legal input traces, never a client-provided score or board.
// It validates physics, RNG, action rate and completion. It does not claim bot detection.
func Replay(seed uint32, mode string, events []Event, ticks int) (Result, error) {
	bad := errors.New("invalid or unfinished replay")
	if seed == 0 || (mode != "classic" && mode != "sprint") || ticks < 0 || ticks > 36000 || len(events) > 20000 {
		return Result{}, bad
	}
	g := &game{seed: seed, mode: mode, canHold: true}
	for range 5 {
		g.queue = append(g.queue, g.pick())
	}
	g.spawn()
	last, count := -1, 0
	for _, e := range events {
		if e.Tick < 0 || e.Tick < last || e.Tick > ticks {
			return Result{}, bad
		}
		switch e.Action {
		case "left", "right", "rotate", "down", "drop", "hold":
		default:
			return Result{}, bad
		}
		if e.Tick == last {
			count++
		} else {
			count = 1
		}
		if count > 8 {
			return Result{}, bad
		}
		for g.ticks < e.Tick && !g.over {
			g.step()
		}
		if g.over {
			return Result{}, bad
		}
		g.act(e.Action)
		last = e.Tick
	}
	for g.ticks < ticks && !g.over {
		g.step()
	}
	if g.ticks != ticks || !g.over || mode == "sprint" && !g.won {
		return Result{}, bad
	}
	return Result{g.score, g.lines, g.ticks, g.won}, nil
}
