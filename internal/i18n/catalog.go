// Package i18n owns the supported interface keys and embedded fallback texts.
package i18n

import (
	"embed"
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

//go:embed catalog.json
var files embed.FS
var Catalog = readCatalog()

func readCatalog() map[string]map[string]string {
	data, err := files.ReadFile("catalog.json")
	if err != nil {
		panic(err)
	}
	var c map[string]map[string]string
	if err = json.Unmarshal(data, &c); err != nil {
		panic(err)
	}
	return c
}
func Locale(s string) bool { return s == "ru" || s == "en" }

var placeholder = regexp.MustCompile(`\{[a-zA-Z][a-zA-Z0-9_]*\}`)

func Valid(key, value string) bool {
	source, exists := Catalog[key]
	if !exists || strings.TrimSpace(value) == "" || utf8.RuneCountInString(value) > 4000 || strings.ContainsAny(value, "<>") {
		return false
	}
	want, got := placeholder.FindAllString(source["ru"], -1), placeholder.FindAllString(value, -1)
	slices.Sort(want)
	slices.Sort(got)
	return slices.Equal(want, got)
}
