package lyrics

import (
	"regexp"
	"slices"
	"strings"
)

// Some names are published under a stage spelling rather than a literal transliteration.
var stageSpelling = map[string]string{
	"джиган": "geegun", "dzhigan": "geegun", "jigan": "geegun",
	"егор крид": "egor kreed", "egor krid": "egor kreed", "yegor kreed": "egor kreed",
}
var latin = strings.NewReplacer(
	"а", "a", "б", "b", "в", "v", "г", "g", "д", "d", "е", "e", "ё", "e", "ж", "zh", "з", "z", "и", "i", "й", "y",
	"к", "k", "л", "l", "м", "m", "н", "n", "о", "o", "п", "p", "р", "r", "с", "s", "т", "t", "у", "u", "ф", "f",
	"х", "kh", "ц", "ts", "ч", "ch", "ш", "sh", "щ", "shch", "ъ", "", "ы", "y", "ь", "", "э", "e", "ю", "yu", "я", "ya",
)

var guestSuffix = regexp.MustCompile("(?i)^(.+?)\\s+\\((?:feat\\.?|ft\\.?|featuring)\\s+([^()]+)\\)$")
var punctuation = strings.NewReplacer("–", "-", "—", "-", "‑", "-", "’", "'", "ё", "е")

func splitCredit(title, artist string) (string, string) {
	if pieces := guestSuffix.FindStringSubmatch(title); pieces != nil && !versionCredit.MatchString(pieces[2]) {
		return pieces[1], artist + ", " + pieces[2]
	}
	return title, artist
}

func artistKeys(value string, aliases bool) []string {
	parts := artistSeparator.Split(normalized(value), -1)
	for i, part := range parts {
		key := strings.TrimSpace(part)
		if aliases {
			if v, ok := stageSpelling[key]; ok {
				key = v
			} else {
				key = latin.Replace(key)
			}
		}
		if key == "" {
			return nil
		}
		parts[i] = key
	}
	slices.Sort(parts)
	return parts
}

func matchCatalog(s catalogSong, title, artist string) bool {
	requested, credits := splitCredit(title, artist)
	name, returned := splitCredit(s.Track, s.Artist)
	if normalized(punctuation.Replace(strings.ToLower(requested))) != normalized(punctuation.Replace(strings.ToLower(name))) {
		return false
	}
	want, got := artistKeys(credits, true), artistKeys(returned, true)
	return len(want) > 0 && slices.Equal(want, got)
}

type catalogSong struct {
	ID           int64   `json:"id"`
	Track        string  `json:"trackName"`
	Artist       string  `json:"artistName"`
	Duration     float64 `json:"duration"`
	Instrumental bool    `json:"instrumental"`
	Text         string  `json:"plainLyrics"`
	Synced       string  `json:"syncedLyrics"`
}
