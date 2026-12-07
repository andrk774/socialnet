package store

import (
	"context"
	"fmt"
	"github.com/jackc/pgx/v5"
)

// MarketPaymentTx participates in the caller's order transaction. Reserved
// coins stay with the system until the locked order is completed or cancelled.
// It is never an HTTP entry point; the order state machine authorizes settlement.
func MarketPaymentTx(ctx context.Context, tx pgx.Tx, user, amount int64, phase, key string) error {
	if user <= 0 || amount <= 0 {
		return fmt.Errorf("invalid market payment")
	}
	t := Transfer{From: UserAccount(user), To: SystemAccount, Amount: amount, Kind: "purchase", Memo: "Резерв оплаты заказа", Initiator: user, IdemKey: "market:" + phase + ":" + key}
	switch phase {
	case "reserve":
	case "refund":
		t.From, t.To = SystemAccount, UserAccount(user)
		t.Kind = "refund"
		t.Memo = "Возврат за отменённый заказ"
	case "release":
		t.From, t.To = SystemAccount, UserAccount(user)
		t.Kind = "payout"
		t.Memo = "Оплата полученного заказа"
	default:
		return fmt.Errorf("invalid market payment phase")
	}
	previous, err := findByIdemKey(ctx, tx, user, t.IdemKey)
	if err != nil {
		return err
	}
	if previous != nil {
		return ErrIdempotencyReuse
	} // Order replay is handled before any ledger operation.
	_, err = transferTx(ctx, tx, t)
	return err
}
