package telemetry

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/sb0rka/sb0rka/apps/api/internal/authz"
	"github.com/sb0rka/sb0rka/apps/api/internal/store/db"
	"github.com/sb0rka/sb0rka/apps/api/pkg/route"
	"github.com/sb0rka/sb0rka/apps/api/pkg/telemetry"
	"github.com/sb0rka/sb0rka/packages/contract"
	coretransport "github.com/sb0rka/sb0rka/packages/core/transport"
)

func projectReports(hook telemetry.Hook) map[string]telemetry.ProjectReport {
	if hook == nil {
		return nil
	}
	reports := hook.ProjectReports()
	out := make(map[string]telemetry.ProjectReport, len(reports))
	for _, report := range reports {
		out[report.Name] = report
	}
	return out
}

// GetProjectReport godoc
// @Summary  Отчёт телеметрии проекта
// @Description Возвращает отчёт, зарегистрированный расширением. Неизвестное имя отвечает 404. from и to — включительные даты UTC.
// @Tags     telemetry
// @Produce  json
// @Param    project_id  path  string  true  "Public ID проекта (10 строчных hex-символов)" minlength(10) maxlength(10)
// @Param    report      path  string  true  "Имя отчёта"
// @Param    from        query string  true  "Первый день UTC, YYYY-MM-DD" Format(date)
// @Param    to          query string  true  "Последний день UTC, YYYY-MM-DD" Format(date)
// @Success  200  {object}  object
// @Failure  400  {string}  string
// @Failure  401  {string}  string
// @Failure  403  {string}  string
// @Failure  404  {string}  string
// @Failure  500  {string}  string
// @Security BearerAuth
// @Router   /projects/{project_id}/telemetry/{report} [get]
func (h *Handler) GetProjectReport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	subjectID, ok := parseSubjectID(r)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	projectPublicID, err := parsePathID(r.PathValue("project_id"), "project_id")
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	projectID, ok := h.authorize(w, r, subjectID, authz.ActionProjectRead, projectPublicID)
	if !ok {
		return
	}
	report, ok := h.reports[r.PathValue("report")]
	if !ok || report.Query == nil {
		http.Error(w, "Unknown telemetry report", http.StatusNotFound)
		return
	}
	query, err := parseProjectQuery(r.URL.RawQuery, report.MaxDays)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	query.ProjectID = projectID
	out, err := report.Query(r.Context(), query)
	if err != nil {
		coretransport.WriteHookError(w, err, h.deps.Log, "query_project_report_failed", "report", report.Name, "project_id", projectID)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(out); err != nil {
		h.deps.Log.ErrorContext(r.Context(), "write_project_report_failed", "report", report.Name, "error", err)
	}
}

// resourceActivity godoc
// @Summary Активность групп ресурсов по дням
// @Description Число использований по группам за 1–366 календарных дней UTC включительно. Группа secret считает reveal секретов. Расширение может добавить свои группы. Дни без использований отсутствуют.
// @Tags telemetry
// @Produce json
// @Param project_id path string true "Public ID проекта" minlength(10) maxlength(10)
// @Param from query string true "Первый день UTC, YYYY-MM-DD" Format(date)
// @Param to query string true "Последний день UTC, YYYY-MM-DD" Format(date)
// @Success 200 {object} contract.ResourceActivityResponse
// @Failure 400,401,403,404,500 {string} string
// @Security BearerAuth
// @Router /projects/{project_id}/telemetry/resources [get]
func (h *Handler) resourceActivity(ctx context.Context, query telemetry.ProjectQuery) (any, error) {
	if len(query.Filters) != 0 {
		return nil, &route.StatusError{Status: http.StatusBadRequest, Message: "Unsupported resource activity filter"}
	}
	rows, err := h.deps.PlatformDatabase.CountSecretRevealsByDay(ctx, query.ProjectID, query.From, query.To)
	if err != nil {
		return nil, err
	}
	var extra []contract.ResourceActivityGroup
	if h.deps.TelemetryHook != nil {
		extra, err = h.deps.TelemetryHook.ResourceActivity(ctx, query)
		if err != nil {
			return nil, err
		}
	}
	groups := make([]contract.ResourceActivityGroup, 0, 1+len(extra))
	groups = append(groups, contract.ResourceActivityGroup{
		Kind: "secret",
		Days: revealDays(rows),
	})
	return contract.ResourceActivityResponse{
		From:   query.From.Format(time.DateOnly),
		To:     query.To.Format(time.DateOnly),
		Groups: append(groups, extra...),
	}, nil
}

func revealDays(rows []db.UsageDay) []contract.ResourceActivityDay {
	days := make([]contract.ResourceActivityDay, 0, len(rows))
	for _, row := range rows {
		days = append(days, contract.ResourceActivityDay{
			Date:  row.Day.Format(time.DateOnly),
			Count: row.Count,
		})
	}
	return days
}

func parseProjectQuery(raw string, maxDays int) (telemetry.ProjectQuery, error) {
	// URL.Query silently drops malformed filters, which could widen the report.
	params, err := url.ParseQuery(raw)
	if err != nil {
		return telemetry.ProjectQuery{}, fmt.Errorf("invalid query parameters")
	}
	from, err := time.Parse(time.DateOnly, params.Get("from"))
	if err != nil || len(params["from"]) != 1 {
		return telemetry.ProjectQuery{}, fmt.Errorf("from must be a single YYYY-MM-DD date")
	}
	to, err := time.Parse(time.DateOnly, params.Get("to"))
	if err != nil || len(params["to"]) != 1 {
		return telemetry.ProjectQuery{}, fmt.Errorf("to must be a single YYYY-MM-DD date")
	}
	if to.Before(from) || !to.Before(from.AddDate(0, 0, maxDays)) {
		return telemetry.ProjectQuery{}, fmt.Errorf("period must cover 1 to %d calendar days", maxDays)
	}
	params.Del("from")
	params.Del("to")
	return telemetry.ProjectQuery{From: from, To: to, Filters: params}, nil
}
