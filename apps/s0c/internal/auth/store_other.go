//go:build !linux && !darwin && !freebsd && !openbsd && !netbsd && !dragonfly && !windows

package auth

import (
	"context"
	"errors"
)

var errStoreUnsupported = errors.New("private credential storage is unavailable on this platform")

func checkPrivate(string, bool) error              { return errStoreUnsupported }
func (Store) lock(context.Context) (func(), error) { return nil, errStoreUnsupported }
func replaceFile(string, string) error             { return errStoreUnsupported }
