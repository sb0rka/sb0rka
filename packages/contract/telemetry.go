package contract

import "time"

type TelemetryPointResponse struct {
	Timestamp time.Time `json:"timestamp"`
	Value     float64   `json:"value"`
}

type TelemetryRangeResponse struct {
	From time.Time `json:"from"`
	To   time.Time `json:"to"`
	Step string    `json:"step"`
}

type TelemetryTimeseriesResponse struct {
	Metric     string                   `json:"metric"`
	Unit       string                   `json:"unit"`
	Range      TelemetryRangeResponse   `json:"range"`
	SeriesName string                   `json:"series_name"`
	Points     []TelemetryPointResponse `json:"points"`
}

// ResourceActivityResponse is the daily count of started requests by resource group.
type ResourceActivityResponse struct {
	From   string                  `json:"from" format:"date"`
	To     string                  `json:"to" format:"date"`
	Groups []ResourceActivityGroup `json:"groups"`
}

type ResourceActivityGroup struct {
	Kind string                `json:"kind"`
	Days []ResourceActivityDay `json:"days"`
}

type ResourceActivityDay struct {
	Date  string `json:"date" format:"date"`
	Count int64  `json:"count" format:"int64"`
}
