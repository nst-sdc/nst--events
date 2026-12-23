package certificate

import (
	"bytes"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestRenderCertificatePDF(t *testing.T) {
	var buf bytes.Buffer
	id := uuid.New()
	if err := RenderCertificatePDF(&buf, id, "Aarav शर्मा", "José महोत्सव", "WINNER", "1st Place", "30 Jan 2027"); err != nil {
		t.Fatalf("RenderCertificatePDF error: %v", err)
	}
	out := buf.String()
	if !strings.HasPrefix(out, "%PDF-1.") {
		t.Fatal("missing PDF header")
	}
	if !strings.Contains(out, "/ToUnicode") || !strings.Contains(out, "/FontFile2") {
		t.Fatal("missing embedded Unicode font or character map")
	}
}

func BenchmarkRenderCertificatePDF(b *testing.B) {
	id := uuid.New()
	var buf bytes.Buffer
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		buf.Reset()
		if err := RenderCertificatePDF(&buf, id, "Aarav Sharma", "Tekron Hackathon", "PARTICIPATION", "", "30 Jan 2027"); err != nil {
			b.Fatal(err)
		}
	}
}
