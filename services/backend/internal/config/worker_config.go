package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net/mail"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// WorkerConfig holds validated runtime configuration for the Go background worker.
type WorkerConfig struct {
	WebAppURL                      string
	NodeEnv                        string
	Port                           int
	WorkerDatabaseURL              string
	ExpoAccessToken                string
	ExpoBaseURL                    string
	ExpoRequestTimeout             time.Duration
	ExpoReceiptDelayMinutes        int
	ExpoMaxBatchSize               int
	WorkerConcurrency              int
	WorkerPollInterval             time.Duration
	WorkerBatchSize                int
	WorkerMaxRetries               int
	WorkerShutdownTimeout          time.Duration
	AuthEventsRetentionDays        int
	AuthEventsRetentionInterval    time.Duration
	NotificationJobsRetentionDays  int
	NotificationJobsRetentionIntv  time.Duration
	NotificationJobsPurgeBatchSize int
	MetricsToken                   string
	PaymentsMode                   string
	RazorpayKeyID                  string
	RazorpayKeySecret              string
	MailerMode                     string
	AllowNoopMailerInProd          bool
	SMTPAddr                       string
	SMTPFrom                       *mail.Address
	AWSRegion                      string
	AWSSESFromEmail                string
}

// LogValue redacts all sensitive credentials and tokens when WorkerConfig is logged.
func (c WorkerConfig) LogValue() slog.Value {
	return slog.GroupValue(
		slog.String("node_env", c.NodeEnv),
		slog.Int("port", c.Port),
		slog.String("worker_database_url", "[REDACTED]"),
		slog.String("expo_access_token", "[REDACTED]"),
		slog.String("metrics_token", "[REDACTED]"),
		slog.String("expo_base_url", c.ExpoBaseURL),
		slog.Duration("expo_request_timeout", c.ExpoRequestTimeout),
		slog.Int("expo_receipt_delay_minutes", c.ExpoReceiptDelayMinutes),
		slog.Int("expo_max_batch_size", c.ExpoMaxBatchSize),
		slog.Int("worker_concurrency", c.WorkerConcurrency),
		slog.Duration("worker_poll_interval", c.WorkerPollInterval),
		slog.Int("worker_batch_size", c.WorkerBatchSize),
		slog.Int("worker_max_retries", c.WorkerMaxRetries),
		slog.Duration("worker_shutdown_timeout", c.WorkerShutdownTimeout),
	)
}

// LoadWorker loads worker configuration from os.Getenv.
func LoadWorker() (WorkerConfig, error) {
	return LoadWorkerFromEnv(os.Getenv)
}

// LoadWorkerFromEnv loads and validates worker configuration using the supplied lookup function.
func LoadWorkerFromEnv(getenv func(string) string) (WorkerConfig, error) {
	nodeEnv := strings.TrimSpace(getenv("NODE_ENV"))
	if nodeEnv == "" {
		nodeEnv = "development"
	}
	switch nodeEnv {
	case "development", "production", "test":
	default:
		return WorkerConfig{}, fmt.Errorf("config: invalid NODE_ENV %q", nodeEnv)
	}

	port, err := parsePositiveIntEnv(getenv, "WORKER_PORT", 3002)
	if err != nil {
		return WorkerConfig{}, err
	}
	if port > 65535 {
		return WorkerConfig{}, fmt.Errorf("config: WORKER_PORT %d out of range", port)
	}

	dbURL := strings.TrimSpace(getenv("WORKER_DATABASE_URL"))
	if err := validateURL("WORKER_DATABASE_URL", dbURL); err != nil {
		return WorkerConfig{}, err
	}

	expoToken := strings.TrimSpace(getenv("EXPO_ACCESS_TOKEN"))
	if expoToken == "" {
		return WorkerConfig{}, fmt.Errorf("config: EXPO_ACCESS_TOKEN is required")
	}

	expoBaseURL := strings.TrimSpace(getenv("EXPO_API_BASE_URL"))
	if expoBaseURL == "" {
		expoBaseURL = "https://exp.host/--/api/v2"
	}
	if err := validateURL("EXPO_API_BASE_URL", expoBaseURL); err != nil {
		return WorkerConfig{}, err
	}

	expoTimeoutMs, err := parsePositiveIntEnv(getenv, "EXPO_REQUEST_TIMEOUT_MS", 15000)
	if err != nil {
		return WorkerConfig{}, err
	}
	pollMs, err := parsePositiveIntEnv(getenv, "WORKER_POLL_INTERVAL_MS", 5000)
	if err != nil {
		return WorkerConfig{}, err
	}
	batchSize, err := parsePositiveIntEnv(getenv, "WORKER_BATCH_SIZE", 100)
	if err != nil {
		return WorkerConfig{}, err
	}
	concurrency, err := parsePositiveIntEnv(getenv, "WORKER_CONCURRENCY", 5)
	if err != nil {
		return WorkerConfig{}, err
	}
	maxRetries, err := parseNonNegativeIntEnv(getenv, "WORKER_MAX_RETRIES", 4)
	if err != nil {
		return WorkerConfig{}, err
	}
	shutdownMs, err := parsePositiveIntEnv(getenv, "WORKER_SHUTDOWN_TIMEOUT_MS", 25000)
	if err != nil {
		return WorkerConfig{}, err
	}
	receiptDelayMin, err := parsePositiveIntEnv(getenv, "EXPO_RECEIPT_DELAY_MINUTES", 15)
	if err != nil {
		return WorkerConfig{}, err
	}
	expoMaxBatch, err := parsePositiveIntEnv(getenv, "EXPO_MAX_BATCH_SIZE", 100)
	if err != nil {
		return WorkerConfig{}, err
	}
	if expoMaxBatch > 100 {
		expoMaxBatch = 100
	}
	authRetDays, err := parsePositiveIntEnv(getenv, "AUTH_EVENTS_RETENTION_DAYS", 90)
	if err != nil {
		return WorkerConfig{}, err
	}
	authRetIntvMs, err := parsePositiveIntEnv(getenv, "AUTH_EVENTS_RETENTION_INTERVAL_MS", 3600000)
	if err != nil {
		return WorkerConfig{}, err
	}
	notifRetDays, err := parsePositiveIntEnv(getenv, "NOTIFICATION_JOBS_RETENTION_DAYS", 7)
	if err != nil {
		return WorkerConfig{}, err
	}
	notifRetIntvMs, err := parsePositiveIntEnv(getenv, "NOTIFICATION_JOBS_RETENTION_INTERVAL_MS", 3600000)
	if err != nil {
		return WorkerConfig{}, err
	}
	notifPurgeBatch, err := parsePositiveIntEnv(getenv, "NOTIFICATION_JOBS_PURGE_BATCH_SIZE", 500)
	if err != nil {
		return WorkerConfig{}, err
	}

	metricsToken := strings.TrimSpace(getenv("METRICS_TOKEN"))
	if nodeEnv == "production" && metricsToken == "" {
		return WorkerConfig{}, fmt.Errorf("config: METRICS_TOKEN is required in production")
	}

	paymentsMode := defaultStr(strings.ToLower(strings.TrimSpace(getenv("PAYMENTS_MODE"))), "off")
	razorpayKeyID := strings.TrimSpace(getenv("RAZORPAY_KEY_ID"))
	razorpayKeySecret := strings.TrimSpace(getenv("RAZORPAY_KEY_SECRET"))
	switch paymentsMode {
	case "off", "test", "live":
	default:
		return WorkerConfig{}, fmt.Errorf("config: invalid PAYMENTS_MODE %q (must be off, test, or live)", paymentsMode)
	}
	if paymentsMode == "live" && nodeEnv != "production" {
		return WorkerConfig{}, fmt.Errorf("config: live refunds require production")
	}
	if paymentsMode == "live" {
		if razorpayKeyID == "" || razorpayKeySecret == "" {
			return WorkerConfig{}, fmt.Errorf("config: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required when PAYMENTS_MODE=live")
		}
		if strings.HasPrefix(razorpayKeyID, "rzp_test_") {
			return WorkerConfig{}, fmt.Errorf("config: rzp_test_ key is not permitted when PAYMENTS_MODE=live")
		}
	}

	mailerMode := defaultStr(strings.ToLower(strings.TrimSpace(getenv("EMAIL_MODE"))), defaultStr(strings.ToLower(strings.TrimSpace(getenv("MAILER_MODE"))), "noop"))
	allowNoopMailerInProd := parseBool(getenv("ALLOW_NOOP_MAILER_IN_PROD"), false)
	if nodeEnv == "production" && mailerMode == "noop" && !allowNoopMailerInProd {
		return WorkerConfig{}, errors.New("config: [STARTUP_VALIDATION_FAILED] EMAIL_MODE=noop is not permitted in production without ALLOW_NOOP_MAILER_IN_PROD=true")
	}
	awsSESFrom := strings.TrimSpace(getenv("AWS_SES_FROM_EMAIL"))
	if nodeEnv == "production" && mailerMode == "ses" && awsSESFrom == "" {
		return WorkerConfig{}, fmt.Errorf("config: AWS_SES_FROM_EMAIL is required when EMAIL_MODE=ses in production")
	}
	smtpAddr := strings.TrimSpace(getenv("SMTP_ADDR"))
	if smtpAddr == "" && nodeEnv == "development" {
		smtpAddr = "localhost:1025"
	}
	rawSMTPFrom := strings.TrimSpace(getenv("SMTP_FROM"))
	if rawSMTPFrom == "" {
		rawSMTPFrom = "Tekron 3.0 <tekron@localhost>"
	}
	smtpFrom, err := mail.ParseAddress(rawSMTPFrom)
	if err != nil {
		return WorkerConfig{}, fmt.Errorf("config: invalid SMTP_FROM: %w", err)
	}

	web := strings.TrimRight(strings.TrimSpace(getenv("WEB_APP_URL")), "/")
	if web == "" {
		if nodeEnv == "production" && mailerMode == "ses" {
			return WorkerConfig{}, fmt.Errorf("config: WEB_APP_URL is required for production SES delivery")
		}
		if nodeEnv == "production" {
			web = "https://events.nstsdc.org"
		} else {
			web = "http://localhost:3000"
		}
	}
	u, err := url.Parse(web)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Path != "" || u.ForceQuery || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "https" && (nodeEnv == "production" || u.Scheme != "http")) {
		return WorkerConfig{}, fmt.Errorf("config: invalid worker WEB_APP_URL")
	}
	return WorkerConfig{
		WebAppURL:                      web,
		NodeEnv:                        nodeEnv,
		Port:                           port,
		WorkerDatabaseURL:              dbURL,
		ExpoAccessToken:                expoToken,
		ExpoBaseURL:                    strings.TrimRight(expoBaseURL, "/"),
		ExpoRequestTimeout:             time.Duration(expoTimeoutMs) * time.Millisecond,
		ExpoReceiptDelayMinutes:        receiptDelayMin,
		ExpoMaxBatchSize:               expoMaxBatch,
		WorkerConcurrency:              concurrency,
		WorkerPollInterval:             time.Duration(pollMs) * time.Millisecond,
		WorkerBatchSize:                batchSize,
		WorkerMaxRetries:               maxRetries,
		WorkerShutdownTimeout:          time.Duration(shutdownMs) * time.Millisecond,
		AuthEventsRetentionDays:        authRetDays,
		AuthEventsRetentionInterval:    time.Duration(authRetIntvMs) * time.Millisecond,
		NotificationJobsRetentionDays:  notifRetDays,
		NotificationJobsRetentionIntv:  time.Duration(notifRetIntvMs) * time.Millisecond,
		NotificationJobsPurgeBatchSize: notifPurgeBatch,
		MetricsToken:                   metricsToken,
		PaymentsMode:                   paymentsMode,
		RazorpayKeyID:                  razorpayKeyID,
		RazorpayKeySecret:              razorpayKeySecret,
		MailerMode:                     mailerMode,
		AllowNoopMailerInProd:          allowNoopMailerInProd,
		SMTPAddr:                       smtpAddr,
		SMTPFrom:                       smtpFrom,
		AWSRegion:                      defaultStr(strings.TrimSpace(getenv("AWS_REGION")), "ap-south-1"),
		AWSSESFromEmail:                awsSESFrom,
	}, nil
}

func parsePositiveIntEnv(getenv func(string) string, key string, def int) (int, error) {
	raw := strings.TrimSpace(getenv(key))
	if raw == "" {
		return def, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v <= 0 {
		return 0, fmt.Errorf("config: invalid %s %q (must be > 0)", key, raw)
	}
	return v, nil
}

func parseNonNegativeIntEnv(getenv func(string) string, key string, def int) (int, error) {
	raw := strings.TrimSpace(getenv(key))
	if raw == "" {
		return def, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < 0 {
		return 0, fmt.Errorf("config: invalid %s %q (must be >= 0)", key, raw)
	}
	return v, nil
}
