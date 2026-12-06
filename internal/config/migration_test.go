package config

import "testing"

func TestAutoMigrationConfiguration(t *testing.T) {
	base(t)
	for _, value := range []string{"", "true", "false", "invalid"} {
		t.Run(value, func(t *testing.T) {
			t.Setenv("DB_AUTO_MIGRATE", value)
			c, err := Load()
			if value == "invalid" {
				if err == nil {
					t.Fatal("invalid mode accepted")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if c.AutoMigrate != (value != "false") {
				t.Fatal("incorrect migration mode")
			}
		})
	}
}
