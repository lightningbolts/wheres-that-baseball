package predictor

import (
	"context"
	"math"
	"testing"

	"mlb-ingestor/internal/mlb"
)

const repoMatchupData = "../../../web/data/matchup"

func TestMatchupModelLoadsRepoFiles(t *testing.T) {
	model, err := NewMatchupModel(repoMatchupData, 0)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	w := model.CountWeights(context.Background(), 0, 0, 0, 0, "", "")
	var sum float64
	for _, v := range w {
		sum += v
	}
	if math.Abs(sum-1) > 1e-9 {
		t.Fatalf("weights sum to %v", sum)
	}
}

func TestMatchupPredictorUsesPlayers(t *testing.T) {
	model, err := NewMatchupModel(repoMatchupData, 0)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	// Swap in a tiny rate table so the test doesn't depend on real players.
	model.rates = &MatchupRates{
		League:     []float64{0.22, 0.09, 0.01, 0.14, 0.045, 0.004, 0.031, 0.46},
		Batters:    map[string][]float64{"1": {0.30, 0.09, 0.01, 0.13, 0.045, 0.004, 0.031, 0.39}},
		Pitchers:   map[string][]float64{"2": {0.32, 0.09, 0.01, 0.12, 0.045, 0.004, 0.031, 0.38}},
		PitchHands: map[string]string{"2": "R"},
	}

	pred := NewMatchupPredictor(model)
	state := mlb.GameState{Balls: 1, Strikes: 1, BatterID: 1, PitcherID: 2, BatterHand: "R"}
	withPlayers, err := pred.Predict(context.Background(), state)
	if err != nil {
		t.Fatal(err)
	}
	state.BatterID, state.PitcherID = 99, 98
	unknown, err := pred.Predict(context.Background(), state)
	if err != nil {
		t.Fatal(err)
	}
	if err := withPlayers.Validate(); err != nil {
		t.Fatal(err)
	}
	if withPlayers.Strikeout <= unknown.Strikeout {
		t.Fatalf("strikeout hitter vs strikeout pitcher should raise K: %v <= %v", withPlayers.Strikeout, unknown.Strikeout)
	}
}

func TestResolveSide(t *testing.T) {
	cases := map[[2]string]string{
		{"S", "R"}: "L", {"S", "L"}: "R", {"S", ""}: "", {"L", "R"}: "L", {"", "R"}: "",
	}
	for in, want := range cases {
		if got := resolveSide(in[0], in[1]); got != want {
			t.Errorf("resolveSide(%q,%q)=%q want %q", in[0], in[1], got, want)
		}
	}
}
