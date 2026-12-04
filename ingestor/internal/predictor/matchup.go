package predictor

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Matchup classes, in the order used by web/data/matchup/*.json.
const (
	mStrikeout = iota
	mWalk
	mHitByPitch
	mSingle
	mDouble
	mTriple
	mHomeRun
	mOut
	matchupClassCount
)

// MatchupParams mirrors web/data/matchup/params.json (fitted by
// ml-engine/matchup/fit_matchup.py).
type MatchupParams struct {
	Alpha       float64              `json:"alpha"`
	HandFactors map[string][]float64 `json:"handFactors"`
	CountPriors map[string][]float64 `json:"countPriors"`
}

// MatchupRates mirrors web/data/matchup/rates.json (rebuilt daily by
// web/scripts/build-matchup-rates.ts).
type MatchupRates struct {
	GeneratedAt string               `json:"generatedAt"`
	League      []float64            `json:"league"`
	Batters     map[string][]float64 `json:"batters"`
	Pitchers    map[string][]float64 `json:"pitchers"`
	PitchHands  map[string]string    `json:"pitchHands"`
}

// MatchupModel is the log5 + platoon model shared with the website. It reads
// params.json and rates.json from a directory or an http(s) base URL and
// reloads them every refresh interval.
type MatchupModel struct {
	source  string
	refresh time.Duration
	client  *http.Client

	refreshing atomic.Bool

	mu       sync.RWMutex
	params   *MatchupParams
	rates    *MatchupRates
	loadedAt time.Time
}

// NewMatchupModel loads the model files from source (directory or base URL).
func NewMatchupModel(source string, refresh time.Duration) (*MatchupModel, error) {
	if refresh <= 0 {
		refresh = 6 * time.Hour
	}
	m := &MatchupModel{
		source:  strings.TrimRight(strings.TrimSpace(source), "/"),
		refresh: refresh,
		client:  &http.Client{Timeout: 15 * time.Second},
	}
	if err := m.load(context.Background()); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *MatchupModel) read(ctx context.Context, name string) ([]byte, error) {
	if strings.HasPrefix(m.source, "http://") || strings.HasPrefix(m.source, "https://") {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.source+"/"+name, nil)
		if err != nil {
			return nil, err
		}
		resp, err := m.client.Do(req)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("GET %s/%s: status %d", m.source, name, resp.StatusCode)
		}
		return io.ReadAll(resp.Body)
	}
	return os.ReadFile(filepath.Join(m.source, name))
}

func (m *MatchupModel) load(ctx context.Context) error {
	var params MatchupParams
	var rates MatchupRates
	raw, err := m.read(ctx, "params.json")
	if err != nil {
		return fmt.Errorf("matchup params: %w", err)
	}
	if err := json.Unmarshal(raw, &params); err != nil {
		return fmt.Errorf("matchup params: %w", err)
	}
	raw, err = m.read(ctx, "rates.json")
	if err != nil {
		return fmt.Errorf("matchup rates: %w", err)
	}
	if err := json.Unmarshal(raw, &rates); err != nil {
		return fmt.Errorf("matchup rates: %w", err)
	}
	if err := validateMatchup(&params, &rates); err != nil {
		return err
	}
	m.mu.Lock()
	m.params, m.rates, m.loadedAt = &params, &rates, time.Now()
	m.mu.Unlock()
	return nil
}

// validateMatchup rejects files that would make CountWeights divide by zero
// or index a missing count prior.
func validateMatchup(params *MatchupParams, rates *MatchupRates) error {
	if len(rates.League) != matchupClassCount {
		return fmt.Errorf("matchup rates: league has %d classes, want %d", len(rates.League), matchupClassCount)
	}
	for i, v := range rates.League {
		if !(v > 0) || math.IsInf(v, 0) {
			return fmt.Errorf("matchup rates: league[%d]=%v must be positive and finite", i, v)
		}
	}
	if len(params.CountPriors["0-0"]) != matchupClassCount {
		return fmt.Errorf("matchup params: missing 0-0 count prior")
	}
	return nil
}

// maybeRefresh starts one background reload of stale files and returns at
// once; callers keep using the cached copy, which also stays in use if the
// reload fails.
func (m *MatchupModel) maybeRefresh() {
	m.mu.RLock()
	stale := time.Since(m.loadedAt) > m.refresh
	m.mu.RUnlock()
	if !stale || !m.refreshing.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer m.refreshing.Store(false)
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		if err := m.load(ctx); err != nil {
			m.mu.Lock()
			m.loadedAt = time.Now() // back off until the next interval
			m.mu.Unlock()
		}
	}()
}

func resolveSide(batSide, pitchHand string) string {
	b, p := strings.ToUpper(batSide), strings.ToUpper(pitchHand)
	if b == "S" {
		switch p {
		case "L":
			return "R"
		case "R":
			return "L"
		}
		return ""
	}
	if b == "L" || b == "R" {
		return b
	}
	return ""
}

// CountWeights returns the fitted count prior times the matchup ratio,
// normalized, in matchup class order.
func (m *MatchupModel) CountWeights(ctx context.Context, balls, strikes, batterID, pitcherID int, batSide, pitchHand string) []float64 {
	m.maybeRefresh()
	m.mu.RLock()
	params, rates := m.params, m.rates
	m.mu.RUnlock()

	league := rates.League
	batter := rates.Batters[strconv.Itoa(batterID)]
	if len(batter) != matchupClassCount {
		batter = league
	}
	pitcher := rates.Pitchers[strconv.Itoa(pitcherID)]
	if len(pitcher) != matchupClassCount {
		pitcher = league
	}
	hand := strings.ToUpper(pitchHand)
	if hand == "" {
		hand = rates.PitchHands[strconv.Itoa(pitcherID)]
	}
	var factors []float64
	if side := resolveSide(batSide, hand); side != "" && hand != "" {
		factors = params.HandFactors[side+hand]
	}

	matchup := make([]float64, matchupClassCount)
	var sum float64
	for i := range matchup {
		v := batter[i] * pitcher[i] / league[i]
		if len(factors) == matchupClassCount {
			v *= factors[i]
		}
		matchup[i] = v
		sum += v
	}

	prior := params.CountPriors[countKey(balls, strikes)]
	if len(prior) != matchupClassCount {
		prior = params.CountPriors["0-0"]
	}
	out := make([]float64, matchupClassCount)
	var total float64
	for i := range out {
		ratio := matchup[i] / sum / league[i]
		out[i] = prior[i] * math.Pow(ratio, params.Alpha)
		total += out[i]
	}
	for i := range out {
		out[i] /= total
	}
	return out
}
