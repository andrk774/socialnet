//go:build linux

package androidrelease

import (
	"os"
	"strconv"
	"syscall"
)

func uploadCapacity(dir string) (int64, error) {
	var info syscall.Statfs_t
	if err := syscall.Statfs(dir, &info); err != nil {
		return 0, err
	}
	reserve := int64(256 << 20)
	if v := os.Getenv("ANDROID_MIN_FREE_BYTES"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil || n < 0 {
			return 0, syscall.ENOSPC
		}
		reserve = n
	}
	return max(0, int64(info.Bavail)*info.Bsize-reserve), nil
}
