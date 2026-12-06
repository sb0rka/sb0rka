package client

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

const (
	defaultHTTPTimeout            = 15 * time.Second
	DefaultRefreshTokenCookieName = "__Secure-refresh_token"
)

type Client struct {
	baseURL                string
	userAgent              string
	httpClient             *http.Client
	refreshTokenCookieName string
}

type ClientOption func(*Client)

func WithHTTPClient(httpClient *http.Client) ClientOption {
	return func(c *Client) {
		if httpClient != nil {
			// Own the client options while sharing its connection pool.
			clone := *httpClient
			c.httpClient = &clone
		}
	}
}

func WithTimeout(timeout time.Duration) ClientOption {
	return func(c *Client) {
		if timeout > 0 {
			c.httpClient.Timeout = timeout
		}
	}
}

func WithRefreshTokenCookieName(cookieName string) ClientOption {
	return func(c *Client) {
		cookieName = strings.TrimSpace(cookieName)
		if cookieName != "" {
			c.refreshTokenCookieName = cookieName
		}
	}
}

type HTTPError struct {
	StatusCode int
	Body       []byte
}

func (e *HTTPError) Error() string {
	return fmt.Sprintf("request failed: status=%d (%s)", e.StatusCode, http.StatusText(e.StatusCode))
}

func NewClient(baseURL string, userAgent string, opts ...ClientOption) *Client {
	client := &Client{
		baseURL:                strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		userAgent:              strings.TrimSpace(userAgent),
		refreshTokenCookieName: DefaultRefreshTokenCookieName,
		httpClient: &http.Client{
			Timeout: defaultHTTPTimeout,
		},
	}

	for _, opt := range opts {
		opt(client)
	}

	// A 307/308 can replay the login body or a secret mutation at another host.
	client.httpClient.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return client
}

type requestOptions struct {
	operation   string
	accept      string
	contentType string
	bearer      string
	cookies     []*http.Cookie
}

func (c *Client) doRequest(
	ctx context.Context,
	method string,
	path string,
	body io.Reader,
	opts requestOptions,
) ([]byte, *http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid service URL or request path")
	}

	if req.URL.User != nil || req.URL.RawQuery != "" || req.URL.Fragment != "" || req.URL.Hostname() == "" {
		return nil, nil, fmt.Errorf("invalid service URL")
	}
	host := req.URL.Hostname()
	localHTTP := req.URL.Scheme == "http" && (host == "localhost" || net.ParseIP(host).IsLoopback())
	if req.URL.Scheme != "https" && !localHTTP {
		return nil, nil, fmt.Errorf("service URL must use HTTPS or loopback HTTP")
	}
	if opts.operation != "" {
		req.Header.Set("Idempotency-Key", opts.operation)
	}
	if opts.accept != "" {
		req.Header.Set("Accept", opts.accept)
	}
	if opts.contentType != "" {
		req.Header.Set("Content-Type", opts.contentType)
	}
	if c.userAgent != "" {
		req.Header.Set("User-Agent", c.userAgent)
	}
	if strings.TrimSpace(opts.bearer) != "" {
		req.Header.Set("Authorization", "Bearer "+opts.bearer)
	}
	for _, cookie := range opts.cookies {
		req.AddCookie(cookie)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, nil, fmt.Errorf("execute request: %w", err)
	}
	defer resp.Body.Close()

	success := resp.StatusCode >= http.StatusOK && resp.StatusCode < http.StatusMultipleChoices
	clientError := resp.StatusCode >= http.StatusBadRequest && resp.StatusCode < http.StatusInternalServerError
	if !success && !clientError {
		return nil, resp, &HTTPError{StatusCode: resp.StatusCode}
	}
	const limit = 16 << 20
	respData, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, nil, fmt.Errorf("read response body: %w", err)
	}
	if len(respData) > limit {
		return nil, nil, fmt.Errorf("response exceeds size limit")
	}
	if clientError {
		return nil, resp, &HTTPError{StatusCode: resp.StatusCode, Body: respData}
	}
	return respData, resp, nil
}

func (c *Client) DoJSON(
	ctx context.Context,
	method string,
	path string,
	bearer string,
	reqBody any,
	respBody any,
) error {
	var bodyReader io.Reader
	if reqBody != nil {
		raw, err := json.Marshal(reqBody)
		if err != nil {
			return fmt.Errorf("encode request body: %w", err)
		}
		bodyReader = bytes.NewReader(raw)
	}

	respData, resp, err := c.doRequest(ctx, method, path, bodyReader, requestOptions{
		accept:      "application/json",
		contentType: contentTypeForJSON(reqBody),
		bearer:      bearer,
	})
	if err != nil {
		return err
	}

	if respBody == nil || resp.StatusCode == http.StatusNoContent {
		return nil
	}

	if _, raw := respBody.(*json.RawMessage); !raw && bytes.Equal(bytes.TrimSpace(respData), []byte("null")) {
		return fmt.Errorf("expected a JSON response, received null")
	}
	if err := json.Unmarshal(respData, respBody); err != nil {
		return fmt.Errorf("decode response body: %w", err)
	}

	return nil
}

func (c *Client) DoText(ctx context.Context, method, path, bearer string) (string, error) {
	respData, _, err := c.doRequest(ctx, method, path, nil, requestOptions{
		accept: "*/*",
		bearer: bearer,
	})
	if err != nil {
		return "", err
	}

	return strings.TrimSpace(string(respData)), nil
}

func contentTypeForJSON(reqBody any) string {
	if reqBody == nil {
		return ""
	}
	return "application/json"
}
