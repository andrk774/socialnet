package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"socialnet/internal/safehttp"
	"strings"
	"time"
)

// Only the configured OpenAI HTTPS endpoint may use this operator-managed
// egress. RSS, URL scans and other user-supplied destinations keep safehttp.
func aiHTTPClient(c aiSettings) (*http.Client, error) {
	client := safehttp.Client(150 * time.Second)
	target, err := url.Parse(c.BaseURL)
	if err != nil {
		return nil, errors.New("invalid AI endpoint")
	}
	endpoint := strings.TrimSpace(os.Getenv("AI_OPENAI_PROXY_ENDPOINT"))
	if c.Mode == "gateway" || endpoint == "" || target.Scheme != "https" || target.Host != "api.openai.com" || target.User != nil {
		return client, nil
	}
	proxy, err := url.Parse(endpoint)
	if err != nil || proxy.Hostname() == "" || proxy.Port() == "" || proxy.RawQuery != "" || proxy.Fragment != "" || (proxy.Path != "" && proxy.Path != "/") || (proxy.Scheme != "http" && proxy.Scheme != "https" && proxy.Scheme != "socks5" && proxy.Scheme != "socks5h") {
		return nil, errors.New("invalid AI proxy configuration")
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = http.ProxyURL(proxy)
	transport.TLSHandshakeTimeout = 15 * time.Second
	transport.ResponseHeaderTimeout = 150 * time.Second
	transport.MaxResponseHeaderBytes = 16 << 10
	client.Transport = transport
	return client, nil
}

type aiProviderError struct {
	status int
	code   string
}

func (e *aiProviderError) Error() string {
	return fmt.Sprintf("AI provider status %d (%s)", e.status, e.code)
}
func writeAIProviderError(w http.ResponseWriter, err error) {
	message := "Не удалось подключиться к ИИ. Повторите запрос позже. Администратор может проверить подключение в настройках ИИ."
	code := "provider_unavailable"
	var provider *aiProviderError
	if errors.As(err, &provider) {
		code = "provider_error"
		switch {
		case provider.code == "unsupported_country_region_territory":
			message = "Провайдер ИИ недоступен из сети сервера. Администратору нужно проверить подключение ИИ."
		case provider.status == 401:
			message = "Провайдер отклонил ключ ИИ. Администратору нужно проверить ключ в настройках."
		case provider.code == "insufficient_quota":
			message = "У провайдера ИИ закончилась квота. Администратору нужно проверить баланс и лимиты."
		case provider.status == 429:
			message = "Провайдер ИИ временно ограничил запросы. Попробуйте немного позже."
		case provider.status == 400 || provider.status == 404:
			message = "Провайдер не принял запрос к выбранной модели. Администратору нужно проверить настройки ИИ."
		case provider.status == 403:
			message = "Провайдер запретил запрос ИИ. Администратору нужно проверить доступ к модели и подключение."
		}
	}
	writeError(w, http.StatusBadGateway, code, message)
}
