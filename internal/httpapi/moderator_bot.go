package httpapi

import (
	"context"
	"io"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"socialnet/internal/store"
)

// Only an aggregate count crosses the Unix socket. A missing manager must not
// delay the normal queue or change the moderator's permissions.
func moderatorEnabled(ctx context.Context, size int) bool {
	path := os.Getenv("MANGO_BOT_SOCKET")
	if !filepath.IsAbs(path) || size < 0 || size > 200 {
		return false
	}
	deadline := time.Now().Add(150 * time.Millisecond)
	dialer := net.Dialer{Deadline: deadline}
	c, err := dialer.DialContext(ctx, "unix", path)
	if err != nil {
		return false
	}
	defer func() { _ = c.Close() }()
	if c.SetDeadline(deadline) != nil {
		return false
	}
	if _, err := io.WriteString(c, strconv.Itoa(size)+"\n"); err != nil {
		return false
	}
	reply, err := io.ReadAll(io.LimitReader(c, 3))
	return err == nil && string(reply) == "1\n"
}

type reviewAdvice struct {
	Urgent bool   `json:"urgent"`
	Advice string `json:"advice"`
}
type assistedReport struct {
	store.Report
	Review reviewAdvice `json:"review"`
}

func reviewFor(r store.Report, now time.Time) reviewAdvice {
	reason := strings.ToLower(r.Reason)
	advice := reviewAdvice{Advice: "Сверьте материал с правилами сообщества. Уточните контекст перед решением."}
	for _, word := range []string{"угроз", "шантаж", "вымога", "насили", "преслед", "убью", "личные данные", "threat", "blackmail", "doxxing"} {
		if strings.Contains(reason, word) {
			return reviewAdvice{true, "Проверьте риск для человека. При непосредственной опасности передайте обращение старшему модератору."}
		}
	}
	switch {
	case r.TargetType == "message":
		advice.Advice = "Учитывайте только отправленные на проверку материалы. Фрагмент из жалобы требует подтверждения."
	case r.Automatic:
		advice.Advice = "Проверьте, сработало ли правило по существу. Автоматическая отметка может быть ошибочной."
	case strings.Contains(reason, "спам") || strings.Contains(reason, "реклам"):
		advice.Advice = "Проверьте повторные публикации и правила размещения рекламы."
	}
	if !r.CreatedAt.IsZero() && now.Sub(r.CreatedAt) >= 24*time.Hour {
		advice.Urgent = true
		advice.Advice = "Ожидает решения больше суток. " + advice.Advice
	}
	return advice
}
