package httpapi

import (
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"socialnet/internal/store"
)

func peopleFilter(v url.Values) (store.PeopleFilter, error) {
	f := store.PeopleFilter{}
	for key, dest := range map[string]*string{"city": &f.City, "gender": &f.Gender, "work": &f.Work, "education": &f.Education, "school": &f.School, "school_city": &f.SchoolCity, "graduation_year": &f.GraduationYear, "family": &f.Family, "username": &f.Username} {
		*dest = strings.TrimSpace(v.Get(key))
		if key == "username" {
			*dest = strings.TrimSpace(strings.TrimPrefix(*dest, "@"))
		}
		if utf8.RuneCountInString(*dest) > 100 {
			return f, fmt.Errorf("%s is too long", key)
		}
	}
	for key, dest := range map[string]*int{"age_from": &f.AgeFrom, "age_to": &f.AgeTo} {
		if raw := v.Get(key); raw != "" {
			n, e := strconv.Atoi(raw)
			if e != nil || n < 1 || n > 120 {
				return f, fmt.Errorf("%s must be 1-120", key)
			}
			*dest = n
		}
	}
	if f.AgeFrom > 0 && f.AgeTo > 0 && f.AgeFrom > f.AgeTo {
		return f, fmt.Errorf("age_from must not exceed age_to")
	}
	for key, dest := range map[string]*bool{"with_photo": &f.WithPhoto, "friends_only": &f.FriendsOnly} {
		if raw := v.Get(key); raw != "" {
			b, e := strconv.ParseBool(raw)
			if e != nil {
				return f, fmt.Errorf("invalid %s", key)
			}
			*dest = b
		}
	}
	if raw := v.Get("after"); raw != "" {
		n, e := strconv.ParseInt(raw, 10, 64)
		if e != nil || n < 0 {
			return f, fmt.Errorf("invalid after")
		}
		f.After = n
	}
	if f.Gender != "" && f.Gender != "Мужской" && f.Gender != "Женский" {
		return f, fmt.Errorf("invalid gender")
	}
	if f.Education != "" && f.Education != "Среднее и дополнительное" && f.Education != "Высшее" {
		return f, fmt.Errorf("invalid education")
	}
	if f.GraduationYear != "" {
		n, e := strconv.Atoi(f.GraduationYear)
		if e != nil || n < 1900 || n > time.Now().Year()+10 {
			return f, fmt.Errorf("invalid graduation_year")
		}
	}
	return f, nil
}
