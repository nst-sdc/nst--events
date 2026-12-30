package judging

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestDefaultRubricsSumTo100(t *testing.T) {
	for _, round := range []string{Round1PPT, Round2Final} {
		r := DefaultRubric(round)
		if err := ValidateWeights(r.Criteria); err != nil {
			t.Fatalf("%s rubric weights invalid: %v", round, err)
		}
	}
}

func TestComputeWeightedTotal_ExactProposalWeights(t *testing.T) {
	r := DefaultRubric(Round2Final)

	// Incomplete sheet must return false.
	if _, ok := ComputeWeightedTotal(r, map[string]int{"innovation": 5}); ok {
		t.Fatal("expected incomplete sheet to return ok=false")
	}

	// Out-of-range score must return false.
	if _, ok := ComputeWeightedTotal(r, map[string]int{
		"innovation": 6, "technical_impl": 5, "agentic_integration": 5, "impact_feasibility": 5, "presentation": 5,
	}); ok {
		t.Fatal("expected score > maxScore to return ok=false")
	}

	// All 5s = 100.
	total, ok := ComputeWeightedTotal(r, map[string]int{
		"innovation": 5, "technical_impl": 5, "agentic_integration": 5, "impact_feasibility": 5, "presentation": 5,
	})
	if !ok || total != 100 {
		t.Fatalf("expected 100, got %.2f (ok=%v)", total, ok)
	}

	// 4*4 + 5*5 + 3*5 + 4*4 + 5*2 = 16 + 25 + 15 + 16 + 10 = 82.
	total, ok = ComputeWeightedTotal(r, map[string]int{
		"innovation": 4, "technical_impl": 5, "agentic_integration": 3, "impact_feasibility": 4, "presentation": 5,
	})
	if !ok || total != 82 {
		t.Fatalf("expected 82, got %.2f (ok=%v)", total, ok)
	}
}

func TestAggregateTeamScores_ThirdJudgeAndMedian(t *testing.T) {
	id := uuid.New()
	tieKeys := []string{"agentic_integration", "technical_impl"}

	// Two judges differing by 24 (> 20) triggers third judge.
	agg := AggregateTeamScores(id, "Alpha", []SheetScore{
		{JudgeUserID: uuid.New(), Total: 60, Scores: map[string]int{"agentic_integration": 3}},
		{JudgeUserID: uuid.New(), Total: 84, Scores: map[string]int{"agentic_integration": 5}},
	}, tieKeys, 20)
	if !agg.NeedsThirdJudge {
		t.Fatal("expected NeedsThirdJudge=true when spread=24 > 20")
	}
	if agg.FinalScore != 72 || agg.UsedMedian {
		t.Fatalf("expected mean 72 without median, got %.2f (median=%v)", agg.FinalScore, agg.UsedMedian)
	}

	// Three judges uses median (76) rather than mean (73.33).
	agg3 := AggregateTeamScores(id, "Alpha", []SheetScore{
		{JudgeUserID: uuid.New(), Total: 60},
		{JudgeUserID: uuid.New(), Total: 76},
		{JudgeUserID: uuid.New(), Total: 84},
	}, tieKeys, 20)
	if !agg3.UsedMedian || agg3.FinalScore != 76 || agg3.NeedsThirdJudge {
		t.Fatalf("expected median 76 with NeedsThirdJudge=false, got %+v", agg3)
	}
}

func TestRankAndPickFinalists_TieBreakAndCutoffGuard(t *testing.T) {
	tieKeys := []string{"agentic_integration", "technical_impl"}
	a := TeamAggregate{JudgeCount: 2, TeamID: uuid.New(), TeamName: "A", FinalScore: 80, TieBreakAverages: map[string]float64{"agentic_integration": 4}}
	b := TeamAggregate{JudgeCount: 2, TeamID: uuid.New(), TeamName: "B", FinalScore: 80, TieBreakAverages: map[string]float64{"agentic_integration": 5}}
	c := TeamAggregate{JudgeCount: 2, TeamID: uuid.New(), TeamName: "C", FinalScore: 80, TieBreakAverages: map[string]float64{"agentic_integration": 4}}

	ranked := RankAggregates([]TeamAggregate{a, b, c}, tieKeys)
	if ranked[0].TeamName != "B" || ranked[0].Rank != 1 {
		t.Fatalf("expected B ranked #1 by tie-break, got %+v", ranked[0])
	}
	if ranked[1].Rank != 2 || ranked[2].Rank != 2 {
		t.Fatalf("expected A and C tied at #2, got ranks %d and %d", ranked[1].Rank, ranked[2].Rank)
	}

	// Cut-off at 2 splits A and C (both rank #2) -> must return ErrCutoffTie.
	if _, err := PickFinalists(ranked, 2); !errors.Is(err, ErrCutoffTie) {
		t.Fatalf("expected ErrCutoffTie, got %v", err)
	}

	// Cut-off at 1 is clean.
	picked, err := PickFinalists(ranked, 1)
	if err != nil || len(picked) != 1 || picked[0].TeamName != "B" {
		t.Fatalf("expected [B], got %+v err=%v", picked, err)
	}
}

func BenchmarkRankAggregates(b *testing.B) {
	tieKeys := []string{"agentic_integration", "technical_impl", "innovation"}
	entries := make([]TeamAggregate, 600)
	for i := range entries {
		entries[i] = TeamAggregate{
			TeamID:     uuid.New(),
			TeamName:   "Team",
			FinalScore: float64(50 + (i % 50)),
			TieBreakAverages: map[string]float64{
				"agentic_integration": float64(1 + (i % 5)),
				"technical_impl":      float64(1 + ((i * 3) % 5)),
				"innovation":          float64(1 + ((i * 7) % 5)),
			},
		}
	}
	b.ResetTimer()
	for range b.N {
		_ = RankAggregates(entries, tieKeys)
	}
}

func TestPickFinalistsRequiresResolvedField(t *testing.T) {
	for _, pending := range []TeamAggregate{{}, {JudgeCount: 1}, {JudgeCount: 2, NeedsThirdJudge: true}} {
		if _, err := PickFinalists([]TeamAggregate{{Rank: 1, JudgeCount: 2}, pending}, 1); !errors.Is(err, ErrReviewsPending) {
			t.Fatalf("unresolved team %+v: got %v", pending, err)
		}
	}
}

func TestPromotionSeats(t *testing.T) {
	for _, tc := range []struct {
		round           string
		n, direct, want int
	}{
		{Round1PPT, 15, 1, 14}, {Round1PPT, 15, 0, 15}, {Round1PPT, 16, 1, 0}, {Round1PPT, 1, 1, 0}, {Round1PPT, 12, 2, 0}, {Round2Final, 15, 0, 0}, {Round2Final, 1, 1, 1},
	} {
		n, err := promotionSeats(tc.round, tc.n, 15, tc.direct)
		if n != tc.want || (err != nil) != (tc.want == 0) {
			t.Errorf("%+v got %d, %v", tc, n, err)
		}
	}
}

func TestPanelDecisionOnlyBreaksExactCutoff(t *testing.T) {
	candidates := []TeamAggregate{{TeamID: uuid.New(), Rank: 1, JudgeCount: 2}, {TeamID: uuid.New(), Rank: 2, JudgeCount: 2}, {TeamID: uuid.New(), Rank: 2, JudgeCount: 2}, {TeamID: uuid.New(), Rank: 4, JudgeCount: 2}}
	reason := "Panel voted after the deciding demo"
	target := candidates[2].TeamID
	picks, err := pickWithDecision(candidates, 2, []uuid.UUID{target}, reason)
	if err != nil || len(picks) != 2 || picks[0].TeamID != candidates[0].TeamID || picks[1].TeamID != target {
		t.Fatalf("invalid decision %v %v", picks, err)
	}
	for _, ids := range [][]uuid.UUID{nil, {candidates[3].TeamID}, {target, target}, {target, candidates[1].TeamID}} {
		if _, err := pickWithDecision(candidates, 2, ids, reason); err == nil {
			t.Errorf("accepted %v", ids)
		}
	}
	candidates[3].JudgeCount = 1
	if _, err := pickWithDecision(candidates, 2, []uuid.UUID{target}, reason); err == nil {
		t.Fatal("skipped outstanding review")
	}
}
