package events

import (
	"net/url"
	"testing"
)

func TestDiscoverFilters(t *testing.T) {
	const id = "11111111-2222-4333-8444-555555555555"
	f, err := readFilters(url.Values{"filter_state": {"PUBLISHED"}, "filter_club_id": {id}, "filter_event_type": {"SPORTS"}, "cursor": {id}, "q": {"  football  "}, "timeline": {"upcoming"}})
	if err != nil || f.state != "PUBLISHED" || f.club == nil || f.category != "SPORTS" || f.search != "football" || f.cursor == nil || f.timeline != "upcoming" {
		t.Fatalf("filters %+v, %v", f, err)
	}
	for _, key := range []string{"cursor", "club_id", "timeline"} {
		if _, err := readFilters(url.Values{key: {"invalid"}}); err == nil {
			t.Errorf("accepted invalid %s", key)
		}
	}
	f, err = readFilters(url.Values{"state": {"DRAFT"}, "club_id": {id}})
	if err != nil || f.state != "DRAFT" || f.club == nil {
		t.Fatalf("legacy filters %+v, %v", f, err)
	}
}

func BenchmarkDiscoverFilters(b *testing.B) {
	values := url.Values{"filter_state": {"PUBLISHED"}, "q": {"hackathon"}, "timeline": {"past"}}
	for b.Loop() {
		if _, err := readFilters(values); err != nil {
			b.Fatal(err)
		}
	}
}
