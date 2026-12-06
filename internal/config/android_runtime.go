package config

import (
	"fmt"
	"net/url"
	"strings"
)

// AndroidRuntime is an optional, independently deployed execution service.
// App IDs are approved by the operator; client input cannot select an image.
type AndroidRuntime struct {
	URL    string
	Key    string
	AppIDs string
}

func (c AndroidRuntime) Enabled(id string) bool {
	if c.URL == "" || c.Key == "" {
		return false
	}
	for _, item := range strings.Split(c.AppIDs, ",") {
		if strings.TrimSpace(item) == id {
			return true
		}
	}
	return false
}

func (c AndroidRuntime) Validate() error {
	if c.URL == "" && c.Key == "" && c.AppIDs == "" {
		return nil
	}
	u, err := url.Parse(c.URL)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || len(c.Key) < 32 {
		return fmt.Errorf("Android runtime requires an HTTPS origin and a separate secret of at least 32 characters")
	}
	return nil
}
