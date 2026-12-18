package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/sb0rka/sb0rka/apps/s0c/internal/config"
)

const lockRetryInterval = 25 * time.Millisecond

type Store struct {
	dir string
	Origins
}

const stagingName = ".credentials-pending"

var ErrNoCredentials = fmt.Errorf("%w: no local credentials", ErrAuthRequired)

func NewStore(origins Origins) (Store, error) {
	dir, err := config.ConfigDir()
	if err != nil {
		return Store{}, err
	}
	return Store{dir: dir, Origins: origins}, nil
}

func (s Store) Lock(ctx context.Context) (func(), error) {
	if err := os.MkdirAll(s.dir, 0700); err != nil {
		return nil, err
	}
	if err := checkPrivate(s.dir, true); err != nil {
		return nil, err
	}
	unlock, err := s.lock(ctx)
	if err != nil {
		return nil, err
	}
	// A process may have died before renaming its private staging file. The
	// locked credentials file is authoritative, including its pending rotation.
	if err := os.Remove(filepath.Join(s.dir, stagingName)); err != nil && !errors.Is(err, os.ErrNotExist) {
		unlock()
		return nil, fmt.Errorf("remove interrupted credential write: %w", err)
	}
	return unlock, nil
}

func (s Store) path() string { return filepath.Join(s.dir, "credentials.json") }

func (s Store) Read() (AuthState, error) {
	if err := checkPrivate(s.path(), false); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return AuthState{}, ErrNoCredentials
		}
		return AuthState{}, err
	}
	f, err := os.Open(s.path())
	if err != nil {
		return AuthState{}, err
	}
	defer f.Close()
	dec := json.NewDecoder(f)
	dec.DisallowUnknownFields()
	var state AuthState
	if err := dec.Decode(&state); err != nil {
		return AuthState{}, fmt.Errorf("credentials file is not valid JSON")
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return AuthState{}, fmt.Errorf("credentials file contains trailing data")
	}
	if state.Auth == "" || state.S0CLoginID == "" {
		return AuthState{}, errors.New("credentials missing auth_url or s0c_login_id")
	}
	return state, nil
}

func (s Store) load() (AuthState, error) {
	state, err := s.Read()
	if err != nil {
		return state, err
	}
	if state.Origins != s.Origins || state.RefreshToken == "" {
		return state, ErrAuthRequired
	}
	return state, nil
}

// Save runs under the directory lock. Sync the rename before sending a rotation
// request, so a restart can recover the same operation key.
func (s Store) Save(state AuthState) error {
	if err := checkPrivate(s.path(), false); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	state.Origins = s.Origins
	f, err := os.OpenFile(filepath.Join(s.dir, stagingName), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if err = json.NewEncoder(f).Encode(state); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = replaceFile(f.Name(), s.path()); err != nil {
		return err
	}
	return s.syncDirectory()
}

func waitForLock(ctx context.Context, try func() (bool, error)) error {
	for {
		locked, err := try()
		if locked || err != nil {
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(lockRetryInterval):
		}
	}
}

func (s Store) syncDirectory() error {
	d, err := os.Open(s.dir)
	if err != nil {
		return err
	}
	defer d.Close()
	return d.Sync()
}

func (s Store) Clear() error {
	if err := os.Remove(s.path()); err != nil {
		return err
	}
	return s.syncDirectory()
}
