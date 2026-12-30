package mailer

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
)

type mockSESClient struct {
	fn func(ctx context.Context, params *sesv2.SendEmailInput) (*sesv2.SendEmailOutput, error)
}

func (m *mockSESClient) SendEmail(ctx context.Context, params *sesv2.SendEmailInput, _ ...func(*sesv2.Options)) (*sesv2.SendEmailOutput, error) {
	return m.fn(ctx, params)
}

func TestRenderTemplateAllCategoriesAndEscaping(t *testing.T) {
	categories := []string{CategoryReminder, CategoryStarting, CategoryCancelled, CategoryResults, CategoryCertificate,
		CategoryBookingConfirmed,
		CategoryPaymentReceipt,
		CategoryWaitlistPromoted,
		CategoryCancellationRefund,
		CategoryScheduleVenueChange,
		CategoryIncidentCritical,
	}
	for _, cat := range categories {
		subj, htmlBody, textBody, err := RenderTemplate(cat, TemplateData{
			ParticipantName: `<script>alert("xss")</script>Alice`,
			EventName:       `Hackathon & "Code"`,
			TicketCode:      "TKR12345",
			TeamCode:        "JOIN99",
			AmountPaise:     25000,
			Currency:        "INR",
			PaymentID:       "pay-uuid-1",
			GatewayOrderID:  "order_123",
			RefundStatus:    "REFUNDED",
			RefundReason:    "Requested <before> cutoff",
			StartTime:       "29 Jan 2027 09:00 UTC",
			EndTime:         "29 Jan 2027 18:00 UTC",
			Venue:           "Auditorium <A>",
		})
		if err != nil {
			t.Fatalf("RenderTemplate(%s) failed: %v", cat, err)
		}
		if subj == "" || htmlBody == "" || textBody == "" {
			t.Fatalf("RenderTemplate(%s) returned empty output", cat)
		}
		if strings.Contains(htmlBody, "<script>") {
			t.Fatalf("RenderTemplate(%s) did not escape HTML script tag: %s", cat, htmlBody)
		}
		if strings.Contains(strings.ToLower(htmlBody+textBody), "ticket_secret") {
			t.Fatalf("RenderTemplate(%s) leaked secret reference", cat)
		}
		if cat == CategoryIncidentCritical && !strings.Contains(subj, "CRITICAL") {
			t.Fatalf("expected CRITICAL marker in subject, got %q", subj)
		}
		if cat == CategoryScheduleVenueChange && !strings.Contains(htmlBody, "29 Jan 2027") {
			t.Fatalf("expected updated schedule in HTML body, got %q", htmlBody)
		}
	}

	if _, _, _, err := RenderTemplate("MARKETING_BLAST", TemplateData{}); err == nil {
		t.Fatal("expected unsupported category to fail")
	}
}

func TestFakeMailerAndRetrySemantics(t *testing.T) {
	m := &FakeMailer{FailNext: errors.New("temporary throttle")}
	msg := EmailMessage{
		IdempotencyKey: "k1",
		Category:       CategoryBookingConfirmed,
		To:             "alice@example.com",
		Subject:        "Confirmed",
		HTMLBody:       "<p>Hi</p>",
		TextBody:       "Hi",
	}
	if _, err := m.Send(context.Background(), msg); err == nil {
		t.Fatal("expected first attempt to fail")
	}
	id, err := m.Send(context.Background(), msg)
	if err != nil {
		t.Fatalf("retry Send failed: %v", err)
	}
	if id == "" || len(m.Sent) != 1 {
		t.Fatalf("unexpected FakeMailer state: id=%q sent=%d", id, len(m.Sent))
	}
}

func TestSESMailerWithMockClient(t *testing.T) {
	t.Run("success", func(t *testing.T) {
		var captured *sesv2.SendEmailInput
		m, err := NewSESMailerWithClient("noreply@nstsdc.org", &mockSESClient{
			fn: func(_ context.Context, params *sesv2.SendEmailInput) (*sesv2.SendEmailOutput, error) {
				captured = params
				return &sesv2.SendEmailOutput{MessageId: aws.String("ses-v2-msg-1")}, nil
			},
		})
		if err != nil {
			t.Fatalf("NewSESMailerWithClient: %v", err)
		}
		msgID, err := m.Send(context.Background(), EmailMessage{
			IdempotencyKey: "crit-1",
			Category:       CategoryIncidentCritical,
			To:             "src@nstsdc.org",
			Subject:        "CRITICAL Incident",
			HTMLBody:       "<p>Power trip</p>",
			TextBody:       "Power trip",
		})
		if err != nil {
			t.Fatalf("Send failed: %v", err)
		}
		if msgID != "ses-v2-msg-1" {
			t.Fatalf("expected ses-v2-msg-1, got %q", msgID)
		}
		if aws.ToString(captured.FromEmailAddress) != "noreply@nstsdc.org" {
			t.Fatalf("unexpected FromEmailAddress: %v", captured.FromEmailAddress)
		}
		if len(captured.Destination.ToAddresses) != 1 || captured.Destination.ToAddresses[0] != "src@nstsdc.org" {
			t.Fatalf("unexpected ToAddresses: %v", captured.Destination.ToAddresses)
		}
		if aws.ToString(captured.Content.Simple.Subject.Charset) != "UTF-8" {
			t.Fatalf("expected UTF-8 subject charset")
		}
	})

	t.Run("api_error", func(t *testing.T) {
		m, _ := NewSESMailerWithClient("noreply@nstsdc.org", &mockSESClient{
			fn: func(_ context.Context, _ *sesv2.SendEmailInput) (*sesv2.SendEmailOutput, error) {
				return nil, errors.New("MessageRejected: Email address is not verified")
			},
		})
		if _, err := m.Send(context.Background(), EmailMessage{
			Category: CategoryScheduleVenueChange, To: "alice@example.com", Subject: "Update", HTMLBody: "<p>u</p>", TextBody: "u",
		}); err == nil || !strings.Contains(err.Error(), "MessageRejected") {
			t.Fatalf("expected wrapped MessageRejected error, got %v", err)
		}
	})

	t.Run("empty_message_id", func(t *testing.T) {
		m, _ := NewSESMailerWithClient("noreply@nstsdc.org", &mockSESClient{
			fn: func(_ context.Context, _ *sesv2.SendEmailInput) (*sesv2.SendEmailOutput, error) {
				return &sesv2.SendEmailOutput{}, nil
			},
		})
		if _, err := m.Send(context.Background(), EmailMessage{
			Category: CategoryPaymentReceipt, To: "bob@example.com", Subject: "Receipt", HTMLBody: "<p>p</p>", TextBody: "p",
		}); err == nil {
			t.Fatal("expected error for empty message id")
		} else {
			var uncertain *UncertainDelivery
			if !errors.As(err, &uncertain) {
				t.Fatal("missing SES receipt must be uncertain")
			}
		}
	})

	t.Run("invalid_recipient_and_category", func(t *testing.T) {
		m, _ := NewSESMailerWithClient("noreply@nstsdc.org", &mockSESClient{
			fn: func(_ context.Context, _ *sesv2.SendEmailInput) (*sesv2.SendEmailOutput, error) {
				t.Fatal("SendEmail must not be called on invalid input")
				return nil, nil
			},
		})
		if _, err := m.Send(context.Background(), EmailMessage{Category: "PROMO", To: "a@b.com"}); err == nil {
			t.Fatal("expected invalid category error")
		}
		if _, err := m.Send(context.Background(), EmailMessage{Category: CategoryBookingConfirmed, To: "not-an-email"}); err == nil {
			t.Fatal("expected invalid recipient error")
		}
	})
}

func TestSESMailerInvalidConfig(t *testing.T) {
	if _, err := NewSESMailer("", "noreply@nstsdc.org", "", "", "", ""); err == nil {
		t.Fatal("expected missing region error")
	}
	if _, err := NewSESMailer("ap-south-1", "", "", "", "", ""); err == nil {
		t.Fatal("expected missing fromEmail error")
	}
	if _, err := NewSESMailer("ap-south-1", "invalid-sender", "", "", "", ""); err == nil {
		t.Fatal("expected invalid fromEmail error")
	}
	if _, err := NewSESMailer("ap-south-1", "noreply@nstsdc.org", "AKIAONLY", "", "", ""); err == nil {
		t.Fatal("expected partial static credential error")
	}
	if _, err := NewSESMailerWithClient("noreply@nstsdc.org", nil); err == nil {
		t.Fatal("expected nil client error")
	}
}

func TestSESMailerSDKv2WireRequest(t *testing.T) {
	var capturedAuth string
	var capturedBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v2/email/outbound-emails" {
			t.Fatalf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		capturedAuth = r.Header.Get("Authorization")
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &capturedBody)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"MessageId":"ses-sdk-msg-999"}`))
	}))
	defer srv.Close()

	m, err := NewSESMailer("ap-south-1", "noreply@nstsdc.org", "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "", srv.URL)
	if err != nil {
		t.Fatalf("NewSESMailer failed: %v", err)
	}
	msgID, err := m.Send(context.Background(), EmailMessage{
		IdempotencyKey: "k-ses-sdk-1",
		Category:       CategoryPaymentReceipt,
		To:             "bob@example.com",
		Subject:        "Receipt",
		HTMLBody:       "<p>Paid</p>",
		TextBody:       "Paid",
	})
	if err != nil {
		t.Fatalf("SESMailer.Send failed: %v", err)
	}
	if msgID != "ses-sdk-msg-999" {
		t.Fatalf("expected ses-sdk-msg-999, got %q", msgID)
	}
	if !strings.HasPrefix(capturedAuth, "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/") {
		t.Fatalf("invalid SDK SigV4 Authorization header: %q", capturedAuth)
	}
	if capturedBody["FromEmailAddress"] != "noreply@nstsdc.org" {
		t.Fatalf("unexpected FromEmailAddress: %v", capturedBody["FromEmailAddress"])
	}
}

func BenchmarkRenderEventReminder(b *testing.B) {
	data := TemplateData{ParticipantName: "Alice", EventName: "Workshop", Venue: "Hall", StartTime: "29 Jan 2027 10:30 IST"}
	b.ReportAllocs()
	for b.Loop() {
		if _, _, _, err := RenderTemplate(CategoryReminder, data); err != nil {
			b.Fatal(err)
		}
	}
}

func TestHackathonBroadcastTemplate(t *testing.T) {
	const message = "Room <A> & B"
	subject, body, plain, err := RenderTemplate(CategoryHackathonBroadcast, TemplateData{EventName: "Finals\r\nRoom", Message: message})
	if err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(subject, "\r\n") || !strings.Contains(body, "Room &lt;A&gt; &amp; B") || !strings.Contains(plain, message) {
		t.Fatalf("unexpected broadcast: %q %q %q", subject, body, plain)
	}
}
