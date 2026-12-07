package httpapi

import "testing"

func TestAndroidLabConnectionIsExplicit(t *testing.T) {
	for _, bad := range []string{"", "http://mango.test/lab", "https://user:password@mango.test/lab", "https://mango.test/lab?token=x", "https://mango.test/lab#x", "https://mango.test/other", "https://mango.test/%6cab"} {
		t.Setenv("MANGO_ANDROID_LAB_URL", bad)
		if androidLabURL(true) != "" {
			t.Fatalf("invalid lab URL accepted: %q", bad)
		}
	}
	t.Setenv("MANGO_ANDROID_LAB_URL", "https://mango.test/lab")
	if androidLabURL(false) != "" || androidLabURL(true) != "https://mango.test/lab" {
		t.Fatal("lab should require both Mango ID and explicit configuration")
	}
}

func TestConnectedServicesExplicitAndIndependent(t *testing.T) {
	t.Setenv("MANGO_MESSENGER_URL", "")
	t.Setenv("MANGO_CLOUDBOX_URL", "")
	if len(connectedServices(true)) != 0 {
		t.Fatal("unconfigured services advertised")
	}
	t.Setenv("MANGO_CLOUDBOX_URL", "https://cloud.example.org/")
	items := connectedServices(true)
	if len(items) != 1 || items[0]["id"] != "cloudbox" {
		t.Fatal("services are not independent")
	}
	if len(connectedServices(false)) != 0 {
		t.Fatal("standalone services advertised")
	}
	for _, bad := range []string{"javascript:alert(1)", "https://user:secret@example.org/", "http://example.org", "https://example.org/?token=secret", "https://example.org/#secret"} {
		t.Setenv("MANGO_MESSENGER_URL", bad)
		if len(connectedServices(true)) != 1 {
			t.Fatalf("invalid service URL accepted: %s", bad)
		}
	}
	t.Setenv("MANGO_MESSENGER_URL", "https://messenger.example.org/web/")
	if len(connectedServices(true)) != 2 {
		t.Fatal("valid services omitted")
	}
}
