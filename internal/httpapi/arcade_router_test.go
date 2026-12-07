package httpapi

import "testing"

func TestArcadeRouterConstructs(t *testing.T) {
	s := &Server{}
	if s.Router() == nil {
		t.Fatal("router is nil")
	}
}
