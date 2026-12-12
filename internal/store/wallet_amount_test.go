package store

import (
	"context"
	"errors"
	"math"
	"testing"
)

// Invalid amounts must be rejected before touching accounts or the ledger.
func TestTransferRejectsNonPositiveAmountBeforeDatabase(t *testing.T) {
	for _, amount := range []int64{0, -1, math.MinInt64} {
		input := Transfer{Amount: amount}
		if _, err := transferTx(context.Background(), nil, input); !errors.Is(err, ErrInvalidAmount) {
			t.Fatalf("transaction amount %d: %v", amount, err)
		}
		if _, err := (&Store{}).Transfer(context.Background(), input); !errors.Is(err, ErrInvalidAmount) {
			t.Fatalf("public transfer amount %d: %v", amount, err)
		}
	}
}
