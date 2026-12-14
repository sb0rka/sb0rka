// Package telemetry exposes project reports supplied by API extensions.
package telemetry

import (
	"context"
	"net/url"
	"time"

	"github.com/google/uuid"
)

// ProjectQuery is scoped by project.read. From and To are inclusive UTC
// calendar dates. Filters contains the remaining query parameters.
type ProjectQuery struct {
	ProjectID uuid.UUID
	From      time.Time
	To        time.Time
	Filters   url.Values
}

// ProjectReport is one report served at GET /projects/{project_id}/telemetry/{name}.
// Query owns the filters and the JSON response type.
type ProjectReport struct {
	Name    string
	MaxDays int
	Query   func(ctx context.Context, query ProjectQuery) (any, error)
}

type Hook interface {
	ProjectReports() []ProjectReport
}

// HookFactory builds a Hook from an opaque repository.
type HookFactory func(repo Repository) Hook

func Noop() Hook { return noop{} }

type noop struct{}

func (noop) ProjectReports() []ProjectReport { return nil }
