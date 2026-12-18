package cli

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/app"

	"github.com/spf13/cobra"
)

type ExitCodeError struct {
	Code int
}

func (e *ExitCodeError) Error() string {
	return fmt.Sprintf("process exited with code %d", e.Code)
}

func NewCmdRoot() *cobra.Command {
	cmd := &cobra.Command{
		Use:           "s0c",
		Short:         "s0c CLI",
		Long:          "s0c is a minimal CLI for SB0RKA API operations.",
		SilenceUsage:  true,
		SilenceErrors: true,
	}

	cmd.AddCommand(
		NewCmdLogin(),
		NewCmdLogout(),
		NewCmdConfig(),
		NewCmdDatabases(),
		NewCmdLLM(),
		NewCmdOrganizations(),
		NewCmdPlan(),
		NewCmdProjects(),
		NewCmdSecrets(),
		NewCmdPsql(),
		NewCmdVersion(),
	)

	return cmd
}

func RunCmd(ctx context.Context) error {
	cmd, err := NewCmdRoot().ExecuteContextC(ctx)
	var response *app.HTTPError
	if !errors.As(err, &response) || response.StatusCode < http.StatusBadRequest || response.StatusCode >= http.StatusInternalServerError {
		return err
	}
	body := json.RawMessage(response.Body)
	if !json.Valid(body) {
		message := strings.TrimSpace(string(body))
		if message == "" {
			message = http.StatusText(response.StatusCode)
		}
		body, err = json.Marshal(struct {
			Status int    `json:"status"`
			Error  string `json:"error"`
		}{response.StatusCode, message})
		if err != nil {
			return err
		}
	}
	if writeErr := printJSON(cmd, body); writeErr != nil {
		return writeErr
	}
	return &ExitCodeError{Code: 1}
}
