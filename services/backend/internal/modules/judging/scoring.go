// Package judging implements multi-judge weighted rubric scoring, conflict-of-interest
// enforcement, blind Round 1 evaluation, tie-breaking, and shortlist/winner promotion.
package judging

import (
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"

	"github.com/google/uuid"
)

// Hackathon evaluation round identifiers.
const (
	Round1PPT   = "ROUND_1_PPT"
	Round2Final = "ROUND_2_FINAL"
)

var (
	// ErrInvalidWeights is returned when rubric criterion weights do not sum to 100.
	ErrInvalidWeights = errors.New("criterion weights must sum to 100")
	// ErrCutoffTie is returned when promoting top N teams would split a tie.
	ErrCutoffTie = errors.New("cutoff falls inside a tie")
	// ErrReviewsPending is returned when one or more required judge reviews are missing.
	ErrReviewsPending = errors.New("required reviews are missing")
	// ErrInsufficientTeams is returned when fewer than N teams are fully scored.
	ErrInsufficientTeams = errors.New("not enough fully scored teams")
)

// CriterionDef defines one weighted criterion on a rubric.
type CriterionDef struct {
	Code              string   `json:"code"`
	Label             string   `json:"label"`
	Description       string   `json:"description"`
	LevelDescriptions []string `json:"levelDescriptions"`
	WeightPct         float64  `json:"weightPct"`
	SortOrder         int      `json:"sortOrder"`
}

// RubricDef holds a complete scoring rubric for a round.
type RubricDef struct {
	ID               uuid.UUID      `json:"id"`
	Round            string         `json:"round"`
	Name             string         `json:"name"`
	EligibilityRule  string         `json:"eligibilityRule"`
	EligibilityShort string         `json:"eligibilityShort"`
	MaxScore         int            `json:"maxScore"`
	TotalMarks       int            `json:"totalMarks"`
	TieBreakKeys     []string       `json:"tieBreakKeys"`
	Criteria         []CriterionDef `json:"criteria"`
}

// ValidateWeights checks that all criteria have positive weights summing to 100.
func ValidateWeights(criteria []CriterionDef) error {
	if len(criteria) == 0 {
		return ErrInvalidWeights
	}
	var sum float64
	seen := make(map[string]struct{}, len(criteria))
	for _, c := range criteria {
		if strings.TrimSpace(c.Code) == "" || c.WeightPct <= 0 || c.WeightPct > 100 {
			return ErrInvalidWeights
		}
		if _, dup := seen[c.Code]; dup {
			return fmt.Errorf("duplicate criterion code %q", c.Code)
		}
		seen[c.Code] = struct{}{}
		sum += c.WeightPct
	}
	if math.Abs(sum-100.0) > 0.01 {
		return fmt.Errorf("%w (got %.2f)", ErrInvalidWeights, sum)
	}
	return nil
}

// ComputeWeightedTotal computes the server-authoritative total score for one sheet.
// Returns (total, true) only when every criterion on the rubric has a valid score in [1, maxScore].
func ComputeWeightedTotal(rubric RubricDef, scores map[string]int) (float64, bool) {
	if len(rubric.Criteria) == 0 || rubric.MaxScore <= 0 || rubric.TotalMarks <= 0 {
		return 0, false
	}
	var total float64
	for _, c := range rubric.Criteria {
		s, ok := scores[c.Code]
		if !ok || s < 1 || s > rubric.MaxScore {
			return 0, false
		}
		total += (float64(s) * c.WeightPct * float64(rubric.TotalMarks)) / (float64(rubric.MaxScore) * 100.0)
	}
	return math.Round(total*100) / 100, true
}

// SheetScore represents one submitted judge sheet for a team.
type SheetScore struct {
	JudgeUserID uuid.UUID
	Total       float64
	Scores      map[string]int
}

// TeamAggregate summarizes all submitted judge sheets for a single team.
type TeamAggregate struct {
	TeamID           uuid.UUID          `json:"teamId"`
	TeamName         string             `json:"teamName"`
	JudgeCount       int                `json:"judgeCount"`
	ScoreSpread      float64            `json:"scoreSpread"`
	NeedsThirdJudge  bool               `json:"needsThirdJudge"`
	FinalScore       float64            `json:"finalScore"`
	UsedMedian       bool               `json:"usedMedian"`
	TieBreakAverages map[string]float64 `json:"tieBreakAverages"`
	Rank             int                `json:"rank"`
	TiedWith         int                `json:"tiedWith"`
}

// AggregateTeamScores computes a team's aggregate score.
// When 2 judges disagree by strictly more than diffThreshold, NeedsThirdJudge is true.
// When 3+ judges have submitted, the median is used to dampen outliers; otherwise the mean is used.
func AggregateTeamScores(teamID uuid.UUID, teamName string, sheets []SheetScore, tieBreakKeys []string, diffThreshold float64) TeamAggregate {
	agg := TeamAggregate{
		TeamID:           teamID,
		TeamName:         teamName,
		JudgeCount:       len(sheets),
		TieBreakAverages: make(map[string]float64, len(tieBreakKeys)),
	}
	if len(sheets) == 0 {
		return agg
	}
	totals := make([]float64, len(sheets))
	for i, s := range sheets {
		totals[i] = s.Total
	}
	slices.Sort(totals)
	agg.ScoreSpread = math.Round((totals[len(totals)-1]-totals[0])*100) / 100

	if len(sheets) == 2 && agg.ScoreSpread > diffThreshold {
		agg.NeedsThirdJudge = true
	}
	if len(sheets) >= 3 {
		agg.UsedMedian = true
		mid := len(totals) / 2
		if len(totals)%2 == 1 {
			agg.FinalScore = totals[mid]
		} else {
			agg.FinalScore = math.Round(((totals[mid-1]+totals[mid])/2.0)*100) / 100
		}
	} else {
		var sum float64
		for _, t := range totals {
			sum += t
		}
		agg.FinalScore = math.Round((sum/float64(len(totals)))*100) / 100
	}

	for _, key := range tieBreakKeys {
		var sum float64
		var cnt int
		for _, s := range sheets {
			if v, ok := s.Scores[key]; ok {
				sum += float64(v)
				cnt++
			}
		}
		if cnt > 0 {
			agg.TieBreakAverages[key] = math.Round((sum/float64(cnt))*100) / 100
		}
	}
	return agg
}

// RankAggregates sorts team aggregates descending by FinalScore, then tieBreakKeys,
// assigning shared ranks for exact ties and counting teams sharing the same FinalScore.
func RankAggregates(entries []TeamAggregate, tieBreakKeys []string) []TeamAggregate {
	ranked := make([]TeamAggregate, len(entries))
	copy(ranked, entries)

	compare := func(a, b TeamAggregate) int {
		if a.FinalScore != b.FinalScore {
			if b.FinalScore > a.FinalScore {
				return 1
			}
			return -1
		}
		for _, k := range tieBreakKeys {
			av := a.TieBreakAverages[k]
			bv := b.TieBreakAverages[k]
			if av != bv {
				if bv > av {
					return 1
				}
				return -1
			}
		}
		return 0
	}

	slices.SortFunc(ranked, compare)

	sameTotal := make(map[float64]int, len(ranked))
	for _, r := range ranked {
		sameTotal[r.FinalScore]++
	}
	for i := range ranked {
		if i > 0 && compare(ranked[i-1], ranked[i]) == 0 {
			ranked[i].Rank = ranked[i-1].Rank
		} else {
			ranked[i].Rank = i + 1
		}
		ranked[i].TiedWith = sameTotal[ranked[i].FinalScore] - 1
	}
	return ranked
}

// PickFinalists returns the top count ranked teams, refusing if the cut-off splits a tie.
func PickFinalists(ranked []TeamAggregate, count int) ([]TeamAggregate, error) {
	if count <= 0 || len(ranked) < count {
		return nil, fmt.Errorf("%w: have %d, need %d", ErrInsufficientTeams, len(ranked), count)
	}
	// A missing review below the cutoff can still change who advances.
	for _, team := range ranked {
		if team.JudgeCount < 2 || team.NeedsThirdJudge {
			return nil, fmt.Errorf("%w for %s", ErrReviewsPending, team.TeamName)
		}
	}
	if len(ranked) > count && ranked[count].Rank == ranked[count-1].Rank {
		return nil, fmt.Errorf("%w: %s and %s share rank #%d", ErrCutoffTie, ranked[count-1].TeamName, ranked[count].TeamName, ranked[count-1].Rank)
	}
	out := make([]TeamAggregate, count)
	copy(out, ranked[:count])
	return out, nil
}

// JudgeStats captures calibration stats (average & standard deviation) per judge.
type JudgeStats struct {
	JudgeUserID uuid.UUID `json:"judgeUserId"`
	JudgeName   string    `json:"judgeName"`
	Submitted   int       `json:"submitted"`
	Assigned    int       `json:"assigned"`
	MeanScore   float64   `json:"meanScore"`
	StdDev      float64   `json:"stdDev"`
}

// ComputeJudgeStats calculates mean and population std dev of a judge's submitted totals.
func ComputeJudgeStats(totals []float64) (mean, stdDev float64) {
	if len(totals) == 0 {
		return 0, 0
	}
	var sum float64
	for _, v := range totals {
		sum += v
	}
	mean = sum / float64(len(totals))
	var sq float64
	for _, v := range totals {
		d := v - mean
		sq += d * d
	}
	stdDev = math.Sqrt(sq / float64(len(totals)))
	return math.Round(mean*100) / 100, math.Round(stdDev*100) / 100
}

// DefaultRubric returns the proposal-aligned rubric seeded for each round.
func DefaultRubric(round string) RubricDef {
	if round == Round1PPT {
		return RubricDef{
			Round:            Round1PPT,
			Name:             "Round 1 — Agentic AI PPT Screening",
			EligibilityRule:  "Team must propose a genuine Agentic AI workflow (not just a basic chatbot wrapper) with 3–4 eligible members from one campus.",
			EligibilityShort: "Genuine Agentic AI approach, 3–4 members from one campus.",
			MaxScore:         5,
			TotalMarks:       100,
			TieBreakKeys:     []string{"agentic_understanding", "innovation", "feasibility", "impact"},
			Criteria: []CriterionDef{
				{
					Code:        "innovation",
					Label:       "Innovation & Problem Clarity",
					Description: "Clear target user, real-world problem, and original solution angle.",
					LevelDescriptions: []string{
						"Problem or target user is unclear or generic.",
						"Understandable problem but vague scope or differentiation.",
						"Clear problem and user with a sensible proposed solution.",
						"Specific, well-researched problem with a distinctive angle.",
						"Compelling real-world problem with a highly original solution.",
					},
					WeightPct: 25,
					SortOrder: 1,
				},
				{
					Code:        "agentic_understanding",
					Label:       "Agentic AI Architecture",
					Description: "Autonomous planning, tool/API integration, multi-step workflow, or human-in-the-loop design.",
					LevelDescriptions: []string{
						"Just a plain chatbot wrapper with no agentic workflow.",
						"Mentions agents vaguely without concrete tools or steps.",
						"Defines agent roles, tools/APIs, and a clear execution flow.",
						"Strong multi-step architecture with context/memory and guardrails.",
						"Well-engineered agent architecture with clear failure handling and evaluation.",
					},
					WeightPct: 25,
					SortOrder: 2,
				},
				{
					Code:        "feasibility",
					Label:       "Feasibility in 12 Hours",
					Description: "Realistic MVP scope, chosen frameworks/APIs, and key assumptions.",
					LevelDescriptions: []string{
						"Unrealistic scope or missing tech stack completely.",
						"Too broad for 12 hours; several gaps in how it will be built.",
						"Realistic MVP with named tools, frameworks, and APIs.",
						"Well-scoped MVP with clear milestones and assumptions.",
						"Highly achievable plan with smart fallbacks and clear architecture.",
					},
					WeightPct: 25,
					SortOrder: 3,
				},
				{
					Code:        "impact",
					Label:       "Expected Impact",
					Description: "Measurable value for users, adoption potential, and practical usefulness.",
					LevelDescriptions: []string{
						"No clear user benefit or measurable outcome.",
						"Minor convenience with limited target reach.",
						"Useful solution with clear benefit to the stated audience.",
						"Strong practical value with credible adoption path.",
						"Transformative, measurable impact with clear real-world deployment potential.",
					},
					WeightPct: 25,
					SortOrder: 4,
				},
			},
		}
	}

	return RubricDef{
		Round:            Round2Final,
		Name:             "Round 2 — 12-Hour Agentic AI Final Rubric",
		EligibilityRule:  "Team must have built the project during the 12-hour hackathon, demonstrate working Agentic AI capabilities (not just a static prompt), and pass commit/integrity verification.",
		EligibilityShort: "Built during event, working Agentic AI demo, clean commit history.",
		MaxScore:         5,
		TotalMarks:       100,
		TieBreakKeys:     []string{"agentic_integration", "technical_impl", "innovation", "impact_feasibility", "presentation"},
		Criteria: []CriterionDef{
			{
				Code:        "innovation",
				Label:       "Innovation & Originality",
				Description: "Creativity, novelty, and differentiation of the Agentic AI solution.",
				LevelDescriptions: []string{
					"Generic clone with no clear original idea.",
					"Minor twist on a common idea; limited originality.",
					"Clear, useful idea with some creative differentiation.",
					"Fresh approach to a specific, well-understood problem.",
					"Exceptionally original solution with a standout advantage.",
				},
				WeightPct: 20,
				SortOrder: 1,
			},
			{
				Code:        "technical_impl",
				Label:       "Technical Implementation",
				Description: "Code quality, working end-to-end demo, architecture, and reliability.",
				LevelDescriptions: []string{
					"Mostly broken; cannot demonstrate core flow.",
					"Parts work but need heavy workarounds.",
					"Core flow works end-to-end with minor rough edges.",
					"Solid implementation handling live judge inputs cleanly.",
					"Polished, resilient engineering with clean architecture and error handling.",
				},
				WeightPct: 25,
				SortOrder: 2,
			},
			{
				Code:        "agentic_integration",
				Label:       "Agentic AI Integration",
				Description: "Autonomous task execution, tool/API calling, multi-step planning, context/memory, or multi-agent collaboration.",
				LevelDescriptions: []string{
					"Single prompt-response wrapper; no true agentic behavior.",
					"Minimal tool use or brittle scripted chain.",
					"Working autonomous steps with real tool/API integration.",
					"Well-orchestrated multi-step planning, memory, or HITL controls.",
					"Sophisticated, reliable agentic system demonstrating deep control and orchestration.",
				},
				WeightPct: 25,
				SortOrder: 3,
			},
			{
				Code:        "impact_feasibility",
				Label:       "Practical Impact & Feasibility",
				Description: "Real-world usefulness, usability, and readiness beyond the hackathon.",
				LevelDescriptions: []string{
					"Unclear user value or impractical outside a toy demo.",
					"Narrow use case with high adoption friction.",
					"Useful and reasonably deployable for target users.",
					"Strong real-world value with thoughtful UX and constraints.",
					"Ready for real pilots with clear measurable impact.",
				},
				WeightPct: 20,
				SortOrder: 4,
			},
			{
				Code:        "presentation",
				Label:       "Presentation & Demonstration",
				Description: "Clarity of live demo, explanation of architecture/trade-offs, and Q&A.",
				LevelDescriptions: []string{
					"Unclear pitch; cannot explain implementation.",
					"Disorganized demo; weak answers to judge questions.",
					"Clear demo covering key points within time.",
					"Confident, structured demo with thoughtful Q&A.",
					"Memorable demo; every member explains trade-offs and limits clearly.",
				},
				WeightPct: 10,
				SortOrder: 5,
			},
		},
	}
}

// pickWithDecision accepts only the remaining places in the exact tied rank.
// It never changes a judge score or allows an incomplete review through.
func pickWithDecision(ranked []TeamAggregate, count int, choices []uuid.UUID, reason string) ([]TeamAggregate, error) {
	picked, err := PickFinalists(ranked, count)
	if len(choices) == 0 {
		return picked, err
	}
	if !errors.Is(err, ErrCutoffTie) || len(strings.TrimSpace(reason)) < 10 {
		return nil, fmt.Errorf("%w: refresh the tied rank and record the panel decision", ErrCutoffTie)
	}
	rank := ranked[count-1].Rank
	selected := make(map[uuid.UUID]bool, len(choices))
	for _, id := range choices {
		selected[id] = true
	}
	out := make([]TeamAggregate, 0, count)
	for _, team := range ranked {
		if team.Rank < rank {
			out = append(out, team)
		}
		if team.Rank == rank && selected[team.TeamID] {
			out = append(out, team)
			delete(selected, team.TeamID)
		}
	}
	if len(selected) != 0 || len(out) != count || len(choices) != count-rank+1 {
		return nil, fmt.Errorf("%w: select exactly the remaining seats from the tied group", ErrCutoffTie)
	}
	return out, nil
}
