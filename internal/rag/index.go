package rag

import (
	"crypto/sha256"
	"math"
	"slices"
	"strings"
	"sync"
	"unicode"
)

// Index caches immutable chunks, never a viewer's permissions or search results.
// Statistics are computed only from the sources admitted for this request.
type Index struct {
	mu      sync.Mutex
	entries map[[32]byte][]Chunk
	count   int
}
type Chunk struct {
	Text  string
	words []string
}
type Hit struct {
	Source int
	Text   string
	Score  float64
}

func tokens(s string) []string {
	words := strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	out := words[:0]
	for _, w := range words {
		if len([]rune(w)) < 2 || strings.Contains(" как что где для или и на из про по при так это кто мне the and for where how what when from with can are is to of in at an a we do ", " "+w+" ") {
			continue
		}
		out = append(out, w)
	}
	slices.Sort(out)
	return slices.Compact(out)
}

// Cache key includes the source version. Failed reads are never cached.
func (i *Index) Get(key string, read func() (string, error)) ([]Chunk, error) {
	k := sha256.Sum256([]byte(key))
	i.mu.Lock()
	x, ok := i.entries[k]
	i.mu.Unlock()
	if ok {
		return x, nil
	}
	text, err := read()
	if err != nil {
		return nil, err
	}
	r := []rune(strings.Join(strings.Fields(text), " "))
	for len(r) > 0 && len(x) < 128 {
		n := min(len(r), 600)
		if n < len(r) {
			for j := n; j > 520; j-- {
				if r[j] == ' ' {
					n = j
					break
				}
			}
		}
		s := string(r[:n])
		x = append(x, Chunk{s, tokens(s)})
		if n == len(r) {
			break
		}
		r = r[n-96:]
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	if i.entries == nil || i.count+len(x) > 6000 || len(i.entries) >= 1500 {
		i.entries = make(map[[32]byte][]Chunk)
		i.count = 0
	}
	if _, ok := i.entries[k]; !ok {
		i.entries[k] = x
		i.count += len(x)
	}
	return x, nil
}

// Domain concepts complement distributional similarity on small collections.
var concepts = func() map[string]string {
	m := map[string]string{}
	for _, line := range []string{
		"camp ночлег ночевка ночёвка ночевки ночёвки ночевать переночевать стоянка стоянки лагерь лагере палатки палатка campsite overnight camping tents tent",
		"route путь тропа тропе маршрут маршрута маршруту маршруты трек поход похода hiking trek trail itinerary hike",
		"gear вещи вещей брать взять снаряжение снаряжения экипировка рюкзак рюкзака equipment supplies packing pack backpack",
		"water вода воду воды родник источник пить питьевая spring drinking",
		"transport доехать добраться транспорт автобус электричка проезд bus transfer train",
		"start старт начало сбор встреча выезд отправление отправления departure meetup meeting",
		"rules регламент правила правил требования инструкция инструкции policy guidelines",
		"price стоимость сколько цена оплата оплатить взнос cost fee payment",
		"safety безопасность безопасности опасность спасатели emergency danger",
		"deadline сроки срок дедлайн дата даты schedule date",
		"access доступ права разрешение permissions permission",
		"contract договор договора соглашение agreement",
		"help помощь поддержка support",
		"weather погода прогноз forecast",
		"parking парковка парковки автомобиль машина авто car",
	} {
		for _, w := range strings.Fields(line) {
			m[w] = strings.Fields(line)[0]
		}
	}
	return m
}()

func concept(w string) string {
	if c := concepts[w]; c != "" {
		return c
	}
	return w
}

// Project the query onto term-context vectors. Two terms need at least
// two common informative neighbours to match without a dictionary entry.
func Search(index [][]Chunk, query string, semantic bool, limit int) []Hit {
	q := tokens(query)
	qc := map[string]bool{}
	for _, w := range q {
		qc[concept(w)] = true
	}
	df := map[string]int{}
	context := map[string]int{}
	n := 0
	for _, doc := range index {
		for _, chunk := range doc {
			n++
			seed := false
			for _, w := range chunk.words {
				df[w]++
				if qc[concept(w)] {
					seed = true
				}
			}
			if seed && semantic {
				for _, w := range chunk.words {
					if !qc[concept(w)] {
						context[w]++
					}
				}
			}
		}
	}
	idf := func(w string) float64 { return math.Log(1 + (float64(n-df[w])+.5)/(float64(df[w])+.5)) }
	hits := []Hit{}
	for i, doc := range index {
		best := Hit{Source: i}
		for _, chunk := range doc {
			score, assoc := 0., 0.
			shared := 0
			seen := map[string]bool{}
			for _, w := range chunk.words {
				c := concept(w)
				if _, ok := slices.BinarySearch(q, w); ok {
					score += idf(w) + 1
					seen[c] = true
				} else if semantic && qc[c] && !seen[c] {
					score += .8
					seen[c] = true
				} else if semantic && context[w] > 0 && df[w]*2 <= n && df[w] > context[w] {
					shared++
					assoc += idf(w) * float64(context[w]) / float64(df[w])
				}
			}
			if shared >= 2 {
				score += .5 * assoc / (1 + assoc)
			}
			score /= 1 + float64(len(chunk.words))/300
			if score > best.Score {
				best = Hit{i, chunk.Text, score}
			}
		}
		if best.Score > 0 {
			hits = append(hits, best)
		}
	}
	slices.SortStableFunc(hits, func(a, b Hit) int {
		if a.Score > b.Score {
			return -1
		}
		if a.Score < b.Score {
			return 1
		}
		return 0
	})
	return hits[:min(limit, len(hits))]
}
