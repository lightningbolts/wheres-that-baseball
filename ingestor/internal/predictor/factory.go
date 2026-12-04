package predictor

import (
	"fmt"
	"strings"
	"time"
)

const (
	BackendMock    = "mock"
	BackendML      = "ml"
	BackendMatchup = "matchup"
)

// NewFromConfig returns the predictor implementation selected by backend name.
// matchupSource is a directory or http(s) base URL holding params.json and
// rates.json (web/data/matchup).
func NewFromConfig(backend, mlEngineURL string, mlEngineTimeout time.Duration, matchupSource string) (Predictor, error) {
	switch strings.ToLower(strings.TrimSpace(backend)) {
	case BackendMock:
		return NewMockPredictor(), nil
	case "", BackendMatchup:
		model, err := NewMatchupModel(matchupSource, 6*time.Hour)
		if err != nil {
			return nil, fmt.Errorf("load matchup model from %q: %w", matchupSource, err)
		}
		return NewMatchupPredictor(model), nil
	case BackendML:
		pred, err := NewMLEnginePredictor(MLEngineOptions{
			BaseURL: mlEngineURL,
			Timeout: mlEngineTimeout,
		})
		if err != nil {
			return nil, err
		}
		return pred, nil
	default:
		return nil, fmt.Errorf("unknown predictor backend %q (use matchup, ml or mock)", backend)
	}
}
