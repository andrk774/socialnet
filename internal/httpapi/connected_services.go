package httpapi

import (
	"net/url"
	"os"
	"strings"
)

// Only explicitly connected services are advertised. Standalone installations
// do not acquire links to someone else's ecosystem from the frontend bundle.
func connectedServices(mangoEnabled bool) []map[string]string {
	services := []map[string]string{}
	if !mangoEnabled {
		return services
	}
	for _, item := range []struct{ id, label, env string }{
		{"messenger", "Mango Messenger", "MANGO_MESSENGER_URL"},
		{"cloudbox", "CloudBox", "MANGO_CLOUDBOX_URL"},
	} {
		raw := strings.TrimSpace(os.Getenv(item.env))
		u, err := url.Parse(raw)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Fragment != "" || u.RawQuery != "" {
			continue
		}
		services = append(services, map[string]string{"id": item.id, "label": item.label, "url": u.String()})
	}
	return services
}

// Only a configured Mango installation can offer the shared Android lab.
// Availability and operator permissions are checked by Mango, not this hint.
func androidLabURL(mangoEnabled bool) string {
	if !mangoEnabled {
		return ""
	}
	u, err := url.Parse(strings.TrimSpace(os.Getenv("MANGO_ANDROID_LAB_URL")))
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Fragment != "" || u.RawQuery != "" || u.RawPath != "" || u.Path != "/lab" {
		return ""
	}
	return u.String()
}
