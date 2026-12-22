package httpapi

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Captions frequently repeat the same line for several consecutive cues.
// Omit stand-alone sound effects, not the dialogue surrounding them.
var summaryNoise = regexp.MustCompile("(?i)^[\\[(♪♫ ]*(музыка|аплодисменты|смех|тишина|без звука|неразборчиво|нет речи|music|applause|silence|blank_audio|no speech|inaudible|laughter)[\\])♪♫ .!]*$")
var summaryBreak = regexp.MustCompile("[.!?…]+[ \\t]+|\\n+")

func summaryLines(raw string) []string {
	seen := map[string]bool{}
	var lines []string
	for _, line := range strings.Split(raw, "\n") {
		line = strings.Join(strings.Fields(line), " ")
		key := strings.ToLower(line)
		if seen[key] || summaryNoise.MatchString(line) || strings.IndexFunc(line, unicode.IsLetter) < 0 {
			continue
		}
		seen[key] = true
		lines = append(lines, line)
	}
	return lines
}

func summaryLimit(text string, n int) string {
	if utf8.RuneCountInString(text) <= n {
		return text
	}
	return strings.TrimSpace(string([]rune(text)[:n-1])) + "…"
}

// Keep complete excerpts from the beginning, middle and end, even if the
// provider context cannot fit a whole lecture. Do not join unrelated sentences.
func summarySample(text string, limit int) string {
	r := []rune(text)
	if len(r) <= limit {
		return text
	}
	width := (limit - 6) / 3
	return strings.Join([]string{string(r[:width]), string(r[(len(r)-width)/2 : (len(r)-width)/2+width]), string(r[len(r)-width:])}, "\n…\n")
}

func summaryHighlights(text string) string {
	if utf8.RuneCountInString(text) <= 440 {
		return text
	}
	var lines []string
	start := 0
	for _, sep := range summaryBreak.FindAllStringIndex(text, -1) {
		if line := strings.TrimSpace(text[start:sep[1]]); line != "" {
			lines = append(lines, line)
		}
		start = sep[1]
	}
	if line := strings.TrimSpace(text[start:]); line != "" {
		lines = append(lines, line)
	}
	// The same sentence can recur inside one cue, not only across cues.
	lines = summaryLines(strings.Join(lines, "\n"))
	if len(lines) < 3 {
		return summarySample(strings.Join(lines, "\n"), 440)
	}
	if len(lines) > 3 {
		// Pick a substantive sentence from each third, in playback order.
		var selected []string
		for i := 0; i < 3; i++ {
			best, score := "", -1
			for _, line := range lines[i*len(lines)/3 : (i+1)*len(lines)/3] {
				n := min(25, len(strings.Fields(line)))
				if strings.IndexFunc(line, unicode.IsDigit) >= 0 {
					n += 3
				}
				if n > score {
					best, score = line, n
				}
			}
			selected = append(selected, best)
		}
		lines = selected
	}
	for i, line := range lines {
		lines[i] = summaryLimit(line, 190)
	}
	return strings.Join(lines, "\n")
}

type summaryPart struct{ kind, label, text string }
type summaryMaterial []summaryPart

// A short refrain can be more reliable than a second transcription over
// music. Only quote text repeated in separate, non-adjacent caption lines.
func repeatedQuestion(raw string) string {
	seen := map[string]int{}
	var best string
	for i, line := range strings.Split(raw, "\n") {
		line = strings.Join(strings.Fields(line), " ")
		if !strings.HasSuffix(line, "?") || strings.ContainsAny(line, ".!") {
			return ""
		}
		for _, q := range strings.Split(line, "?") {
			q = strings.TrimSpace(q)
			if len(strings.Fields(q)) < 3 || utf8.RuneCountInString(q) > 140 {
				continue
			}
			key := strings.ToLower(q)
			if first, ok := seen[key]; !ok {
				seen[key] = i
			} else if i-first >= 2 && len(q) > len(best) {
				best = q
			}
		}
	}
	if best != "" {
		return best + "?"
	}
	return ""
}

func (m *summaryMaterial) add(kind, label, raw string) {
	text := strings.Join(summaryLines(raw), "\n")
	if text == "" {
		return
	}
	for _, part := range *m {
		if strings.EqualFold(text, part.text) {
			return
		}
	}
	*m = append(*m, summaryPart{kind, label, text})
}

// A question-only transcript is evidence of the questions, not their answers.
// Preserve them verbatim instead of inviting the model to fill the gaps.
func (m summaryMaterial) canSummarize() bool {
	words := 0
	hasStatement := false
	for _, part := range m {
		words += len(strings.Fields(part.text))
		for _, line := range strings.Split(part.text, "\n") {
			line = strings.TrimRight(line, " \"»”")
			if !strings.HasSuffix(line, "?") || strings.Contains(line, ". ") || strings.Contains(line, "! ") {
				hasStatement = true
			}
		}
	}
	return words >= 8 && hasStatement
}

func (m summaryMaterial) prompt() string {
	if len(m) == 0 {
		return ""
	}
	var parts []string
	for _, p := range m {
		parts = append(parts, p.label+" —\n"+summarySample(p.text, 10000/len(m)))
	}
	return strings.Join(parts, "\n\n")
}

func (m summaryMaterial) response(answer, title string) map[string]any {
	if len(m) == 0 {
		text := "Не удалось выделить речь или прочитать надписи. Для пересказа можно добавить описание или субтитры."
		if title = strings.TrimSpace(title); title != "" {
			text = "«" + summaryLimit(title, 180) + "»\n" + text
		}
		return map[string]any{"mode": "metadata", "source": "title", "text": text}
	}
	var labels []string
	for _, part := range m {
		labels = append(labels, part.label)
	}
	mode := "summary"
	if !usableSummary(answer) {
		mode = "extract"
		var excerpts []string
		for _, part := range m {
			excerpts = append(excerpts, part.label+"\n"+summaryHighlights(part.text))
		}
		answer = strings.Join(excerpts, "\n\n")
	}
	return map[string]any{"mode": mode, "source": m[0].kind, "sources": labels, "text": strings.TrimSpace(answer)}
}

// Reject provider boilerplate, including the Russian response shown by SocialNet.
// The fallback always uses verbatim source excerpts and never calls the model again.
func usableSummary(text string) bool {
	s := strings.Join(strings.Fields(strings.ToLower(text)), " ")
	if len(strings.Fields(s)) < 3 || strings.IndexFunc(s, unicode.IsLetter) < 0 {
		return false
	}
	for _, phrase := range []string{"нет_данных", "недостаточно информац", "недостаточно данных", "недостаточно содерж", "не хватает информации", "слишком мало информац", "мало данных", "недостаточно текста", "нет содержательн", "не содержит фактическ", "не содержат фактическ", "невозможно составить", "не удалось составить", "не могу составить", "не могу пересказать", "нет субтитров", "субтитры отсутствуют", "не предоставлен", "текст носит риторический характер", "insufficient information", "insufficient data", "not enough information", "no transcript", "as an ai"} {
		if strings.Contains(s, phrase) {
			return false
		}
	}
	return true
}
