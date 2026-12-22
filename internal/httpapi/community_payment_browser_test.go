package httpapi

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// A successful response is lost in transit, then the owner retries the same payment.
func TestCommunityPaymentBrowser(t *testing.T) {
	if os.Getenv("TEST_COMMUNITY_PAYMENT_BROWSER") != "1" {
		t.Skip("requires Chromium and Playwright")
	}
	srv, admin, owner, member, _ := setupWallet(t)
	group := owner.req("POST", p("/communities"), map[string]any{"slug": "club", "name": "Клуб"}, 201)
	cid := int64(group["id"].(float64))
	member.req("POST", p("/communities/%d/join", cid), nil, 204)
	mint(t, admin, owner.ID, 100, "initial")
	owner.req("POST", p("/communities/%d/donate", cid), map[string]any{"amount": 60, "idempotency_key": "to-club"}, 201)
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", "../../web/tools/test-community-payment.cjs", owner.base, fmt.Sprint(cid), fmt.Sprint(owner.ID), fmt.Sprint(member.ID))
	cmd.Stdin = strings.NewReader(owner.Token)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser %v: %.640s", err, out)
	}
	t.Logf("%.240s", out)
	if balance(t, member) != 15 {
		t.Fatal("expected a single credit")
	}
	w := owner.req("GET", p("/communities/%d/wallet", cid), nil, 200)
	if w["balance"].(float64) != 45 {
		t.Fatal("expected a single debit")
	}
	checkInvariant(t, srv)
}
