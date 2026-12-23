package config

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
	"time"
)

func TestLoadWorkerFromEnvDefaultsAndValidation(t *testing.T) {
	base := map[string]string{
		"WORKER_DATABASE_URL": "postgresql://nst_worker:secret@localhost:5432/nst_events_test",
		"EXPO_ACCESS_TOKEN":   "expo-secret-token",
	}
	getenv := func(k string) string { return base[k] }

	cfg, err := LoadWorkerFromEnv(getenv)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.Port != 3002 || cfg.WorkerConcurrency != 5 || cfg.WorkerBatchSize != 100 || cfg.WorkerMaxRetries != 4 {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
	if cfg.WorkerShutdownTimeout != 25*time.Second || cfg.ExpoReceiptDelayMinutes != 15 {
		t.Fatalf("unexpected timing defaults: %+v", cfg)
	}

	// Ensure LogValue redacts secrets.
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, nil))
	logger.Info("worker cfg", slog.Any("cfg", cfg))
	logged := buf.String()
	if strings.Contains(logged, "expo-secret-token") || strings.Contains(logged, "secret@localhost") {
		t.Fatalf("secrets leaked in log output: %s", logged)
	}

	base["PAYMENTS_MODE"] = "live"
	if _, err := LoadWorkerFromEnv(getenv); err == nil || !strings.Contains(err.Error(), "live refunds require production") {
		t.Fatal("expected local live mode rejection")
	}
	delete(base, "PAYMENTS_MODE")
	// Missing EXPO_ACCESS_TOKEN fails.
	missingExpo := map[string]string{"WORKER_DATABASE_URL": base["WORKER_DATABASE_URL"]}
	if _, err := LoadWorkerFromEnv(func(k string) string { return missingExpo[k] }); err == nil {
		t.Fatalf("expected error for missing EXPO_ACCESS_TOKEN")
	}

	// Production requires METRICS_TOKEN.
	prodNoMetrics := map[string]string{
		"NODE_ENV":            "production",
		"WORKER_DATABASE_URL": base["WORKER_DATABASE_URL"],
		"EXPO_ACCESS_TOKEN":   base["EXPO_ACCESS_TOKEN"],
	}
	if _, err := LoadWorkerFromEnv(func(k string) string { return prodNoMetrics[k] }); err == nil {
		t.Fatalf("expected error when METRICS_TOKEN missing in production")
	}
}

func TestWorkerNotificationOrigin(t *testing.T) {
	env := map[string]string{
		"NODE_ENV": "production", "WORKER_DATABASE_URL": "postgresql://nst_worker:local@localhost/tekron_qa",
		"METRICS_TOKEN": "test", "EXPO_ACCESS_TOKEN": "test", "EMAIL_MODE": "ses", "AWS_SES_FROM_EMAIL": "sender@example.invalid",
	}
	get := func(k string) string { return env[k] }
	for _, origin := range []string{"", "http://qa.invalid", "https://qa.invalid/subpath", "https://qa.invalid/?query"} {
		env["WEB_APP_URL"] = origin
		if _, err := LoadWorkerFromEnv(get); err == nil || !strings.Contains(err.Error(), "WEB_APP_URL") {
			t.Fatalf("expected invalid production mail origin %q, got %v", origin, err)
		}
	}
	env["WEB_APP_URL"] = "https://qa.invalid/"
	if cfg, err := LoadWorkerFromEnv(get); err != nil || cfg.WebAppURL != "https://qa.invalid" {
		t.Fatalf("did not normalize production origin: %v", err)
	}
}
