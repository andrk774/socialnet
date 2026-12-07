package i18n

import "testing"

func TestCatalogValidation(t *testing.T) {
	for key, values := range Catalog {
		for _, locale := range []string{"ru", "en"} {
			if !Valid(key, values[locale]) {
				t.Fatalf("invalid embedded %s/%s", locale, key)
			}
		}
	}
	for _, value := range []string{"", "   ", "<img src=x>", "Ticket", "Ticket {other}", "Ticket {id} {id}"} {
		if Valid("support.ticket", value) {
			t.Fatalf("accepted %q", value)
		}
	}
	if !Valid("support.ticket", "Request #{id}") || Valid("unknown", "text") {
		t.Fatal("validation")
	}
}
