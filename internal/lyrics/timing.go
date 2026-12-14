package lyrics

import (
	"cmp"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Match the LRC subset used by the Android player. Never guess timestamps
// for plain or partially synchronized lyrics.
type Cue struct {
	MS   int    `json:"ms"`
	Line string `json:"line"`
}

var (
	stamp     = regexp.MustCompile(`^\[([0-9]{1,3}):([0-5][0-9])(?:[.:]([0-9]{1,3}))?\]`)
	info      = regexp.MustCompile(`(?i)^\[(ar|al|ti|au|by|re|ve|length):.*\]$`)
	offsetTag = regexp.MustCompile(`(?i)^\[offset:([+-]?[0-9]{1,7})\]$`)
)

func validText(s string) bool {
	return s != "" && utf8.ValidString(s) && utf8.RuneCountInString(s) <= 20000 && !strings.ContainsRune(s, 0)
}

func Cues(text string, seconds int) []Cue {
	if !validText(text) || !strings.Contains(text, "[") {
		return nil
	}
	var cues []Cue
	var offset, expanded int
	hasWords := false
	for raw := range strings.SplitSeq(text, "\n") {
		line := strings.TrimPrefix(strings.TrimSpace(raw), "\ufeff")
		if line == "" || info.MatchString(line) {
			continue
		}
		if m := offsetTag.FindStringSubmatch(line); m != nil {
			offset, _ = strconv.Atoi(m[1])
			continue
		}
		start := len(cues)
		for {
			m := stamp.FindStringSubmatch(line)
			if m == nil {
				break
			}
			min, _ := strconv.Atoi(m[1])
			sec, _ := strconv.Atoi(m[2])
			fraction, _ := strconv.Atoi((m[3] + "000")[:3])
			cues = append(cues, Cue{MS: (min*60+sec)*1000 + fraction})
			line = line[len(m[0]):]
		}
		if start == len(cues) {
			return nil
		}
		line = strings.TrimSpace(line)
		expanded += (len(cues) - start) * len(line)
		if expanded > 100000 {
			return nil
		}
		if line != "" {
			hasWords = true
		}
		for i := start; i < len(cues); i++ {
			cues[i].Line = line
		}
	}
	if !hasWords {
		return nil
	}
	for i := range cues {
		cues[i].MS = max(0, cues[i].MS-offset)
		if seconds > 0 && cues[i].MS > (seconds+2)*1000 {
			return nil
		}
	}
	slices.SortStableFunc(cues, func(a, b Cue) int { return cmp.Compare(a.MS, b.MS) })
	out := cues[:0]
	for len(cues) > 0 {
		n := 1
		var parts []string
		for n < len(cues) && cues[n].MS == cues[0].MS {
			n++
		}
		for _, v := range cues[:n] {
			if v.Line != "" && !slices.Contains(parts, v.Line) {
				parts = append(parts, v.Line)
			}
		}
		out = append(out, Cue{MS: cues[0].MS, Line: strings.Join(parts, "\n")})
		cues = cues[n:]
	}
	return out
}
