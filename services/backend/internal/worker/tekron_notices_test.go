package worker

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nst-sdc/nst--events/services/backend/internal/config"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/mailer"
	"github.com/nst-sdc/nst--events/services/backend/internal/modules/payment"
)

func TestLifecycleNoticeEligibilityAndReplay(t *testing.T) {
	admin := openWorkerTestPool(t, "DIRECT_DATABASE_URL")
	runtime := openWorkerTestPool(t, "WORKER_DATABASE_URL")
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	ev, fest, user, reg := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	address := user.String() + "@example.invalid"
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, statement := range []string{
			"DELETE FROM jobs WHERE payload->>'eventId'=$1",
			"DELETE FROM email_deliveries WHERE event_id=$1::uuid",
			"DELETE FROM certificates WHERE event_id=$1::uuid",
			"DELETE FROM fest_results WHERE event_id=$1::uuid",
			"DELETE FROM event_registrations WHERE event_id=$1::uuid",
			"DELETE FROM events WHERE id=$1::uuid",
		} {
			if _, err := admin.Exec(ctx, statement, ev.String()); err != nil {
				t.Error(err)
			}
		}
		if _, err := admin.Exec(ctx, "DELETE FROM fests WHERE id=$1", fest); err != nil {
			t.Error(err)
		}
		if _, err := admin.Exec(ctx, "DELETE FROM users WHERE id=$1", user); err != nil {
			t.Error(err)
		}
	})
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := admin.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO users(id,google_sub,email,full_name,global_role) VALUES($1,$2,$3,'Notice Recipient','PARTICIPANT')", user, user.String(), address)
	exec("INSERT INTO fests(id,slug,name,starts_at,ends_at,venue,status) VALUES($1,$2,'Notice Fest',now(),now()+interval '1 day','Campus','PUBLISHED')", fest, fest.String())
	exec(`INSERT INTO events(id,fest_id,slug,title,start_time,end_time,state,visibility,event_type,fest_visibility,created_by)
    VALUES($1,$2,$3,'Notice Event',now()+interval '30 minutes',now()+interval '2 hours','PUBLISHED','PUBLIC','COMPETITION','PUBLISHED',$4)`, ev, fest, ev.String(), user)
	exec("INSERT INTO event_registrations(id,event_id,user_id,registration_status) VALUES($1,$2,$3,'REGISTERED')", reg, ev, user)
	w := &Worker{pool: runtime, cfg: config.WorkerConfig{WebAppURL: "https://qa.invalid"}}
	fake := &mailer.FakeMailer{}
	schedule := func() {
		t.Helper()
		if err := w.QueueClockNotices(ctx); err != nil {
			t.Fatal(err)
		}
	}
	drain := func(want ...string) {
		t.Helper()
		for range 3 {
			w.ProcessTekronJobsWithDeps(ctx, payment.FakeGateway{}, fake)
		}
		got := make(map[string]int, len(want))
		for _, m := range fake.Sent {
			if m.To == address {
				got[m.Category]++
				if !strings.Contains(m.TextBody, "https://qa.invalid/tekron/") {
					t.Error("notice link not scoped to worker origin")
				}
			}
		}
		if len(got) != len(want) {
			t.Fatalf("categories %v want %v", got, want)
		}
		for _, cat := range want {
			if got[cat] != 1 {
				t.Fatalf("deliveries %v want %v", got, want)
			}
		}
		fake.Sent = nil
	}
	schedule()
	exec("UPDATE events SET start_time=now()+interval '40 minutes' WHERE id=$1", ev)
	drain()
	schedule()
	schedule()
	drain(mailer.CategoryReminder)
	exec("UPDATE events SET location_name='Hall B' WHERE id=$1", ev)
	drain(mailer.CategoryScheduleVenueChange)
	exec("UPDATE events SET start_time=now()-interval '1 minute' WHERE id=$1", ev)
	schedule()
	schedule()
	drain(mailer.CategoryStarting)
	// Model a reminder delayed in the queue. Its stamp still matches this schedule,
	// so only the elapsed window can suppress it.
	exec(`INSERT INTO jobs(kind,payload,run_at)
      SELECT 'email.send',jsonb_build_object('eventId',id,'registrationId',$2::uuid,'category','EVENT_REMINDER',
       'noticeTime',start_time,'lifecycleKey','delayed:'||id,'idempotencyKey','delayed:'||id),now()-interval '30 minutes'
      FROM events WHERE id=$1`, ev, reg)
	drain()
	var consumed bool
	if err := admin.QueryRow(ctx, `SELECT status='DONE' FROM jobs WHERE payload->>'lifecycleKey'=$1`, "delayed:"+ev.String()).Scan(&consumed); err != nil || !consumed {
		t.Fatalf("stale reminder was not consumed: done=%t err=%v", consumed, err)
	}
	exec("INSERT INTO fest_results(event_id,kind,status,published_at,published_by) VALUES($1,'FINAL','PUBLISHED',now(),$2)", ev, user)
	exec("INSERT INTO certificates(event_id,user_id,kind,name_snapshot) VALUES($1,$2,'WINNER','Recipient')", ev, user)
	exec("UPDATE fest_results SET status='WITHDRAWN' WHERE event_id=$1", ev)
	exec("UPDATE certificates SET revoked_at=now() WHERE event_id=$1", ev)
	drain()
	exec("UPDATE fest_results SET status='PUBLISHED',published_at=now() WHERE event_id=$1", ev)
	exec("UPDATE certificates SET revoked_at=NULL,issued_at=now() WHERE event_id=$1", ev)
	exec("UPDATE events SET location_name='Hall C' WHERE id=$1", ev)
	drain(mailer.CategoryResults, mailer.CategoryCertificate, mailer.CategoryScheduleVenueChange)
	exec(`INSERT INTO jobs(kind,payload,run_at)
      SELECT 'email.send',jsonb_build_object('eventId',$1::uuid,'registrationId',$2::uuid,'category',category),now()
      FROM unnest(ARRAY['BOOKING_CONFIRMED','WAITLIST_PROMOTED','SCHEDULE_VENUE_CHANGE']) category`, ev, reg)
	exec("UPDATE events SET fest_visibility='CANCELLED' WHERE id=$1", ev)
	schedule()
	drain(mailer.CategoryCancelled)
	drain()
}

func TestNoticeClockBoundariesAndBacklog(t *testing.T) {
	admin := openWorkerTestPool(t, "DIRECT_DATABASE_URL")
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	tx, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, stop := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer stop()
		if err := tx.Rollback(cleanup); err != nil {
			t.Error(err)
		}
	}()
	for _, tc := range []struct {
		offset, end int
		want        string
	}{
		{-3601, 3600, ""}, {-3600, 3600, "EVENT_REMINDER"}, {-301, 3600, "EVENT_REMINDER"}, {-300, 3600, ""},
		{-1, 3600, ""}, {0, 3600, "EVENT_STARTING"}, {599, 3600, "EVENT_STARTING"}, {600, 3600, ""}, {60, 60, ""},
	} {
		var got string
		err := tx.QueryRow(ctx, `SELECT coalesce(public.tekron_clock_notice(now(),now()+make_interval(secs=>$2),now()+make_interval(secs=>$1)),'')`, tc.offset, tc.end).Scan(&got)
		if err != nil || got != tc.want {
			t.Fatalf("clock %+v got %s err=%v", tc, got, err)
		}
	}
	ev, fest, owner := uuid.New(), uuid.New(), uuid.New()
	exec := func(stmt string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, stmt, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO users(id,google_sub,email,full_name,global_role) VALUES($1,$2,$3,'Test','PARTICIPANT')", owner, owner.String(), owner.String()+"@example.invalid")
	exec("INSERT INTO fests(id,slug,name,starts_at,ends_at,venue,status) VALUES($1,$2,'Clock',now(),now()+interval '2 hours','Hall','PUBLISHED')", fest, fest.String())
	exec(`INSERT INTO events(id,fest_id,slug,title,start_time,end_time,state,visibility,event_type,fest_visibility,created_by)
 VALUES($1,$2,$3,'Clock',now()+interval '15 minutes',now()+interval '1 hour','PUBLISHED','PUBLIC','COMPETITION','PUBLISHED',$4)`, ev, fest, ev.String(), owner)
	exec(`WITH people AS (
 INSERT INTO users(id,google_sub,email,full_name,global_role)
 SELECT gen_random_uuid(),gen_random_uuid()::text,gen_random_uuid()::text||'@example.invalid','Clock','PARTICIPANT'
 FROM generate_series(1,201) RETURNING id)
 INSERT INTO event_registrations(id,event_id,user_id,registration_status)
 SELECT gen_random_uuid(),$1,id,'REGISTERED' FROM people`, ev)
	exec(`INSERT INTO event_registrations(id,event_id,user_id,registration_status,checked_in_at)
 VALUES(gen_random_uuid(),$1,$2,'REGISTERED',now())`, ev, owner)
	// The scheduler is global. Count this fixture only so prior tests cannot pollute the assertions.
	exec("SET LOCAL ROLE nst_worker")
	for i := 0; i < 3; i++ {
		var batch int
		if err := tx.QueryRow(ctx, "SELECT public.tekron_queue_clock_notices()").Scan(&batch); err != nil || batch > 200 {
			t.Fatalf("batch=%d err=%v", batch, err)
		}
	}
	exec("RESET ROLE")
	var notices, owners int
	if err := tx.QueryRow(ctx, `SELECT count(distinct r.id),count(*) FILTER(WHERE r.user_id=$2)
 FROM jobs j JOIN event_registrations r ON r.id::text=j.payload->>'registrationId'
 WHERE j.payload->>'eventId'=$1 AND j.payload->>'category'='EVENT_REMINDER'`, ev.String(), owner).Scan(&notices, &owners); err != nil || notices != 201 || owners != 0 {
		t.Fatalf("notices=%d checked-in=%d err=%v", notices, owners, err)
	}
}
