// Package mailer implements transactional email delivery (fake and AWS SES backends).
package mailer

import (
	"context"
	"errors"
	"fmt"
	"html"
	"strings"
	"sync"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
	"github.com/aws/aws-sdk-go-v2/service/sesv2/types"
)

// Email template categories.
const (
	CategoryReminder            = "EVENT_REMINDER"
	CategoryStarting            = "EVENT_STARTING"
	CategoryCancelled           = "EVENT_CANCELLED"
	CategoryResults             = "RESULTS_PUBLISHED"
	CategoryCertificate         = "CERTIFICATE_ISSUED"
	CategoryBookingConfirmed    = "BOOKING_CONFIRMED"
	CategoryPaymentReceipt      = "PAYMENT_RECEIPT"
	CategoryWaitlistPromoted    = "WAITLIST_PROMOTED"
	CategoryCancellationRefund  = "CANCELLATION_REFUND"
	CategoryScheduleVenueChange = "SCHEDULE_VENUE_CHANGE"
	CategoryHackathonBroadcast  = "HACKATHON_BROADCAST"
	CategoryIncidentCritical    = "INCIDENT_CRITICAL"
)

// EmailMessage represents a rendered transactional email ready for delivery.
type EmailMessage struct {
	IdempotencyKey string
	Category       string
	To             string
	Subject        string
	HTMLBody       string
	TextBody       string
}

// Mailer sends transactional emails and returns a provider message ID.
type Mailer interface {
	Send(ctx context.Context, msg EmailMessage) (string, error)
}

// TemplateData holds non-sensitive fields for transactional email rendering.
// Secrets such as ticket_secret or payment secrets must never be placed here.
type TemplateData struct {
	Message         string
	ParticipantName string
	EventName       string
	EventSlug       string
	TicketCode      string
	TeamCode        string
	AmountPaise     int64
	Currency        string
	PaymentID       string
	GatewayOrderID  string
	RefundStatus    string
	RefundReason    string
	StartTime       string
	EndTime         string
	Venue           string
	DashboardURL    string
}

// IsValidCategory reports whether category is a supported transactional type.
func IsValidCategory(category string) bool {
	switch category {
	case CategoryReminder, CategoryStarting, CategoryCancelled, CategoryResults, CategoryCertificate, CategoryBookingConfirmed,
		CategoryPaymentReceipt,
		CategoryWaitlistPromoted,
		CategoryCancellationRefund,
		CategoryScheduleVenueChange,
		CategoryIncidentCritical, CategoryHackathonBroadcast:
		return true
	default:
		return false
	}
}

func formatINR(paise int64, currency string) string {
	cur := strings.TrimSpace(currency)
	if cur == "" || strings.EqualFold(cur, "INR") {
		if paise%100 == 0 {
			return fmt.Sprintf("INR %d", paise/100)
		}
		return fmt.Sprintf("INR %d.%02d", paise/100, paise%100)
	}
	return fmt.Sprintf("%s %d.%02d", cur, paise/100, paise%100)
}

// RenderTemplate builds subject, HTML body, and plaintext body for a transactional category.
func RenderTemplate(category string, data TemplateData) (string, string, string, error) {
	if !IsValidCategory(category) {
		return "", "", "", fmt.Errorf("unsupported email category: %s", category)
	}

	name := strings.TrimSpace(data.ParticipantName)
	if name == "" {
		name = "Participant"
	}
	eventName := strings.TrimSpace(data.EventName)
	if eventName == "" {
		eventName = "Tekron 3.0 Event"
	}
	dashURL := strings.TrimSpace(data.DashboardURL)
	if dashURL == "" {
		dashURL = "https://events.nstsdc.org/tekron/me"
	}

	eName := html.EscapeString(name)
	eEvent := html.EscapeString(eventName)
	eTicket := html.EscapeString(strings.TrimSpace(data.TicketCode))
	eTeam := html.EscapeString(strings.TrimSpace(data.TeamCode))
	eVenue := html.EscapeString(strings.TrimSpace(data.Venue))
	eStart := html.EscapeString(strings.TrimSpace(data.StartTime))
	eEnd := html.EscapeString(strings.TrimSpace(data.EndTime))
	eDash := html.EscapeString(dashURL)
	ePaymentID := html.EscapeString(strings.TrimSpace(data.PaymentID))
	eOrderID := html.EscapeString(strings.TrimSpace(data.GatewayOrderID))
	eRefundStatus := html.EscapeString(strings.TrimSpace(data.RefundStatus))
	eRefundReason := html.EscapeString(strings.TrimSpace(data.RefundReason))
	amountStr := formatINR(data.AmountPaise, data.Currency)
	eAmount := html.EscapeString(amountStr)

	switch category {
	case CategoryReminder, CategoryStarting, CategoryCancelled, CategoryResults, CategoryCertificate:
		title, detail := noticeText(category)
		schedule := ""
		if category == CategoryReminder || category == CategoryStarting {
			schedule = strings.TrimSpace(strings.Join([]string{data.StartTime, data.Venue}, " "))
		}
		htmlBody := fmt.Sprintf("<h2>%s</h2><p>Hi %s,</p><p><strong>%s</strong></p><p>%s</p><p>%s</p><p><a href=\"%s\">Open Tekron</a></p>", title, eName, eEvent, detail, html.EscapeString(schedule), eDash)
		plain := fmt.Sprintf("Hi %s,\n%s — %s\n%s\n%s\n%s", name, title, eventName, detail, schedule, dashURL)
		return "Tekron 3.0 — " + title + " — " + eventName, htmlBody, plain, nil
	case CategoryBookingConfirmed:
		subject := fmt.Sprintf("Tekron 3.0: Registration Confirmed — %s", eventName)
		var htmlExtra, textExtra string
		if eTicket != "" {
			htmlExtra += fmt.Sprintf("<p><strong>Ticket Code:</strong> %s</p>", eTicket)
			textExtra += fmt.Sprintf("Ticket Code: %s\n", data.TicketCode)
		}
		if eTeam != "" {
			htmlExtra += fmt.Sprintf("<p><strong>Team Join Code:</strong> %s</p>", eTeam)
			textExtra += fmt.Sprintf("Team Join Code: %s\n", data.TeamCode)
		}
		if eVenue != "" || eStart != "" {
			htmlExtra += fmt.Sprintf("<p><strong>Schedule:</strong> %s | <strong>Venue:</strong> %s</p>", eStart, eVenue)
			textExtra += fmt.Sprintf("Schedule: %s | Venue: %s\n", data.StartTime, data.Venue)
		}
		htmlBody := fmt.Sprintf(
			"<div style=\"font-family:sans-serif;line-height:1.5;color:#111\">"+
				"<h2>Registration Confirmed</h2>"+
				"<p>Hi %s,</p>"+
				"<p>Your registration for <strong>%s</strong> is confirmed.</p>"+
				"%s"+
				"<p>View your rotating QR ticket and team details in your <a href=\"%s\">Tekron Dashboard</a>.</p>"+
				"</div>",
			eName, eEvent, htmlExtra, eDash,
		)
		textBody := fmt.Sprintf(
			"Registration Confirmed\n\nHi %s,\n\nYour registration for %s is confirmed.\n%s\nView your rotating QR ticket in your dashboard: %s\n",
			name, eventName, textExtra, dashURL,
		)
		return subject, htmlBody, textBody, nil

	case CategoryPaymentReceipt:
		subject := fmt.Sprintf("Tekron 3.0: Payment Receipt — %s", eventName)
		htmlBody := fmt.Sprintf(
			"<div style=\"font-family:sans-serif;line-height:1.5;color:#111\">"+
				"<h2>Payment Receipt</h2>"+
				"<p>Hi %s,</p>"+
				"<p>We received your payment of <strong>%s</strong> for <strong>%s</strong>.</p>"+
				"<p><strong>Payment ID:</strong> %s<br/><strong>Order ID:</strong> %s<br/><strong>Ticket Code:</strong> %s</p>"+
				"<p>View your ticket and receipt in your <a href=\"%s\">Tekron Dashboard</a>.</p>"+
				"</div>",
			eName, eAmount, eEvent, ePaymentID, eOrderID, eTicket, eDash,
		)
		textBody := fmt.Sprintf(
			"Payment Receipt\n\nHi %s,\n\nWe received your payment of %s for %s.\nPayment ID: %s\nOrder ID: %s\nTicket Code: %s\n\nDashboard: %s\n",
			name, amountStr, eventName, data.PaymentID, data.GatewayOrderID, data.TicketCode, dashURL,
		)
		return subject, htmlBody, textBody, nil

	case CategoryWaitlistPromoted:
		subject := fmt.Sprintf("Tekron 3.0: Waitlist Spot Confirmed — %s", eventName)
		htmlBody := fmt.Sprintf(
			"<div style=\"font-family:sans-serif;line-height:1.5;color:#111\">"+
				"<h2>You Have Been Promoted from the Waitlist</h2>"+
				"<p>Hi %s,</p>"+
				"<p>A seat opened up for <strong>%s</strong> and your registration has been promoted.</p>"+
				"<p>Please check your <a href=\"%s\">Tekron Dashboard</a> for your ticket or payment step.</p>"+
				"</div>",
			eName, eEvent, eDash,
		)
		textBody := fmt.Sprintf(
			"Waitlist Spot Confirmed\n\nHi %s,\n\nA seat opened up for %s and your registration has been promoted.\nCheck your dashboard for your ticket or payment step: %s\n",
			name, eventName, dashURL,
		)
		return subject, htmlBody, textBody, nil

	case CategoryCancellationRefund:
		subject := fmt.Sprintf("Tekron 3.0: Cancellation & Refund Update — %s", eventName)
		statusLine := eRefundStatus
		if statusLine == "" {
			statusLine = "CANCELLED"
		}
		var reasonHTML, reasonText string
		if eRefundReason != "" {
			reasonHTML = fmt.Sprintf("<p><strong>Details:</strong> %s</p>", eRefundReason)
			reasonText = fmt.Sprintf("Details: %s\n", data.RefundReason)
		}
		var amountHTML, amountText string
		if data.AmountPaise > 0 {
			amountHTML = fmt.Sprintf("<p><strong>Amount:</strong> %s</p>", eAmount)
			amountText = fmt.Sprintf("Amount: %s\n", amountStr)
		}
		htmlBody := fmt.Sprintf(
			"<div style=\"font-family:sans-serif;line-height:1.5;color:#111\">"+
				"<h2>Cancellation &amp; Refund Update</h2>"+
				"<p>Hi %s,</p>"+
				"<p>Your registration for <strong>%s</strong> has an update: <strong>%s</strong>.</p>"+
				"%s%s"+
				"<p>Check your <a href=\"%s\">Tekron Dashboard</a> for the latest status.</p>"+
				"</div>",
			eName, eEvent, statusLine, amountHTML, reasonHTML, eDash,
		)
		textBody := fmt.Sprintf(
			"Cancellation & Refund Update\n\nHi %s,\n\nYour registration for %s has an update: %s.\n%s%sDashboard: %s\n",
			name, eventName, statusLine, amountText, reasonText, dashURL,
		)
		return subject, htmlBody, textBody, nil

	case CategoryScheduleVenueChange:
		subject := fmt.Sprintf("Tekron 3.0: Schedule or Venue Update — %s", eventName)
		htmlBody := fmt.Sprintf(
			"<div style=\"font-family:sans-serif;line-height:1.5;color:#111\">"+
				"<h2>Schedule / Venue Update</h2>"+
				"<p>Hi %s,</p>"+
				"<p>Important update for <strong>%s</strong>:</p>"+
				"<p><strong>Start:</strong> %s<br/><strong>End:</strong> %s<br/><strong>Venue:</strong> %s</p>"+
				"<p>See full details on your <a href=\"%s\">Tekron Dashboard</a>.</p>"+
				"</div>",
			eName, eEvent, eStart, eEnd, eVenue, eDash,
		)
		textBody := fmt.Sprintf(
			"Schedule / Venue Update\n\nHi %s,\n\nImportant update for %s:\nStart: %s\nEnd: %s\nVenue: %s\n\nDashboard: %s\n",
			name, eventName, data.StartTime, data.EndTime, data.Venue, dashURL,
		)
		return subject, htmlBody, textBody, nil

	case CategoryHackathonBroadcast:
		subject := "Tekron · " + strings.Join(strings.Fields(eventName), " ")
		return subject, fmt.Sprintf("<h2>%s</h2><p style='white-space:pre-wrap'>%s</p><p>%s</p>", eEvent, html.EscapeString(data.Message), eDash), fmt.Sprintf("%s\n\n%s\n\n%s", eventName, data.Message, dashURL), nil
	case CategoryIncidentCritical:
		subject := fmt.Sprintf("Tekron 3.0 CRITICAL Incident — %s", eventName)
		htmlBody := fmt.Sprintf(
			"<div style=\"font-family:sans-serif;line-height:1.5;color:#111\">"+
				"<h2 style=\"color:#b91c1c\">CRITICAL Operational Incident</h2>"+
				"<p>Hi %s,</p>"+
				"<p>A <strong>CRITICAL</strong> incident was reported and escalated to SRC:</p>"+
				"<p><strong>Summary:</strong> %s<br/><strong>Location:</strong> %s</p>"+
				"<p>Review and assign immediately in the <a href=\"%s\">Incident Command View</a>.</p>"+
				"</div>",
			eName, eEvent, eVenue, eDash,
		)
		textBody := fmt.Sprintf(
			"CRITICAL Operational Incident\n\nHi %s,\n\nA CRITICAL incident was reported and escalated to SRC.\nSummary: %s\nLocation: %s\n\nIncident View: %s\n",
			name, eventName, data.Venue, dashURL,
		)
		return subject, htmlBody, textBody, nil
	}

	return "", "", "", fmt.Errorf("unsupported email category: %s", category)
}

// FakeMailer records sent emails in memory for tests and local development.
type FakeMailer struct {
	mu       sync.Mutex
	Sent     []EmailMessage
	FailNext error
}

// Send appends the email to FakeMailer's in-memory inbox.
func (f *FakeMailer) Send(_ context.Context, msg EmailMessage) (string, error) {
	if !IsValidCategory(msg.Category) {
		return "", fmt.Errorf("invalid email category: %s", msg.Category)
	}
	if strings.TrimSpace(msg.To) == "" {
		return "", errors.New("recipient email is required")
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.FailNext != nil {
		err := f.FailNext
		f.FailNext = nil
		return "", err
	}
	f.Sent = append(f.Sent, msg)
	return fmt.Sprintf("fake-ses-%d", len(f.Sent)), nil
}

// sesAPI is the narrow consumer-side interface satisfied by *sesv2.Client.
type sesAPI interface {
	SendEmail(ctx context.Context, params *sesv2.SendEmailInput, optFns ...func(*sesv2.Options)) (*sesv2.SendEmailOutput, error)
}

// SESMailer sends transactional emails using AWS SDK v2 (service/sesv2).
type SESMailer struct {
	fromEmail string
	client    sesAPI
}

// NewSESMailerWithClient constructs an SESMailer with a pre-configured or mocked SES client.
func NewSESMailerWithClient(fromEmail string, client sesAPI) (*SESMailer, error) {
	fromEmail = strings.TrimSpace(fromEmail)
	if fromEmail == "" {
		return nil, errors.New("aws ses from email is required for SESMailer")
	}
	if !strings.Contains(fromEmail, "@") {
		return nil, errors.New("aws ses from email must be a valid email address")
	}
	if client == nil {
		return nil, errors.New("ses client is required for SESMailer")
	}
	return &SESMailer{
		fromEmail: fromEmail,
		client:    client,
	}, nil
}

// NewSESMailer constructs an AWS SES v2 mailer backed by the standard AWS SDK v2
// credential provider chain (IAM/IRSA/ECS task role/env/profile). When accessKey
// and secretKey are explicitly provided, static credentials are used instead.
func NewSESMailer(region, fromEmail, accessKey, secretKey, sessionToken, endpoint string) (*SESMailer, error) {
	return NewSESMailerContext(context.Background(), region, fromEmail, accessKey, secretKey, sessionToken, endpoint)
}

// NewSESMailerContext constructs an AWS SES v2 mailer using the supplied context
// for loading the AWS default configuration chain.
func NewSESMailerContext(ctx context.Context, region, fromEmail, accessKey, secretKey, sessionToken, endpoint string) (*SESMailer, error) {
	region = strings.TrimSpace(region)
	fromEmail = strings.TrimSpace(fromEmail)
	if region == "" {
		return nil, errors.New("aws region is required for SESMailer")
	}
	if fromEmail == "" {
		return nil, errors.New("aws ses from email is required for SESMailer")
	}
	if !strings.Contains(fromEmail, "@") {
		return nil, errors.New("aws ses from email must be a valid email address")
	}

	opts := []func(*awsconfig.LoadOptions) error{
		awsconfig.WithRegion(region),
	}
	accessKey = strings.TrimSpace(accessKey)
	secretKey = strings.TrimSpace(secretKey)
	sessionToken = strings.TrimSpace(sessionToken)
	if accessKey != "" || secretKey != "" {
		if accessKey == "" || secretKey == "" {
			return nil, errors.New("both aws access key and secret key are required when overriding credentials")
		}
		opts = append(opts, awsconfig.WithCredentialsProvider(
			credentials.NewStaticCredentialsProvider(accessKey, secretKey, sessionToken),
		))
	}

	cfg, err := awsconfig.LoadDefaultConfig(ctx, opts...)
	if err != nil {
		return nil, fmt.Errorf("load aws config: %w", err)
	}

	endpoint = strings.TrimRight(strings.TrimSpace(endpoint), "/")
	client := sesv2.NewFromConfig(cfg, func(o *sesv2.Options) {
		// Provider acceptance is not idempotent. The worker retries explicit rejections.
		o.Retryer = aws.NopRetryer{}
		if endpoint != "" {
			o.BaseEndpoint = aws.String(endpoint)
		}
	})
	return NewSESMailerWithClient(fromEmail, client)
}

// UncertainDelivery indicates that the provider may have accepted the message.
//
//nolint:errname // public API type retained for compatibility
type UncertainDelivery struct{ Err error }

func (e *UncertainDelivery) Error() string { return e.Err.Error() }
func (e *UncertainDelivery) Unwrap() error { return e.Err }

// Send delivers the message via AWS SES.
func (m *SESMailer) Send(ctx context.Context, msg EmailMessage) (string, error) {
	if !IsValidCategory(msg.Category) {
		return "", fmt.Errorf("invalid email category: %s", msg.Category)
	}
	recipient := strings.TrimSpace(msg.To)
	if recipient == "" || !strings.Contains(recipient, "@") {
		return "", errors.New("valid recipient email is required")
	}

	input := &sesv2.SendEmailInput{
		FromEmailAddress: aws.String(m.fromEmail),
		Destination: &types.Destination{
			ToAddresses: []string{recipient},
		},
		Content: &types.EmailContent{
			Simple: &types.Message{
				Subject: &types.Content{
					Data:    aws.String(msg.Subject),
					Charset: aws.String("UTF-8"),
				},
				Body: &types.Body{
					Html: &types.Content{
						Data:    aws.String(msg.HTMLBody),
						Charset: aws.String("UTF-8"),
					},
					Text: &types.Content{
						Data:    aws.String(msg.TextBody),
						Charset: aws.String("UTF-8"),
					},
				},
			},
		},
	}

	out, err := m.client.SendEmail(ctx, input)
	if err != nil {
		var response interface{ HTTPStatusCode() int }
		if errors.As(err, &response) && response.HTTPStatusCode() >= 400 && response.HTTPStatusCode() < 500 && response.HTTPStatusCode() != 408 {
			return "", fmt.Errorf("ses rejected email: %w", err)
		}
		return "", &UncertainDelivery{Err: fmt.Errorf("ses send email: %w", err)}
	}
	if out == nil || out.MessageId == nil || *out.MessageId == "" {
		return "", &UncertainDelivery{Err: errors.New("ses returned empty message id")}
	}
	return *out.MessageId, nil
}

func noticeText(category string) (string, string) {
	switch category {
	case CategoryReminder:
		return "Event reminder", "Your event begins soon. Bring your live ticket to check-in."
	case CategoryStarting:
		return "Starting now", "Your event is starting. Check your dashboard for the latest venue."
	case CategoryCancelled:
		return "Event cancelled", "The event has been cancelled. Check your dashboard for registration and payment updates."
	case CategoryResults:
		return "Results published", "The organizers have published results. Visit the event page to view them."
	case CategoryCertificate:
		return "Certificate available", "Your certificate is now available in your Tekron dashboard."
	}
	return "", ""
}
