//go:build linux

package httpapi

import "syscall"

func mediaDisk(dir string) map[string]any {
	var stat syscall.Statfs_t
	if syscall.Statfs(dir, &stat) != nil || stat.Blocks == 0 || stat.Bsize <= 0 {
		return nil
	}
	total, free := stat.Blocks*uint64(stat.Bsize), stat.Bavail*uint64(stat.Bsize)
	return map[string]any{"total": total, "free": free, "low": free < total/8 || free < 1<<30}
}
