package androidruntime

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"os/exec"
	"strings"
	"time"
)

type Docker struct{}

const label = "socialnet.android-runtime=managed"

func (Docker) Available() bool {
	if !ProbeKVM().Available {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_, err := docker(ctx, "info", "--format", "{{.ServerVersion}}")
	return err == nil
}
func (Docker) KVM() KVMStatus { return ProbeKVM() }
func docker(ctx context.Context, args ...string) (string, error) {
	// #nosec G204 -- private helper; fixed subcommands and validated IDs, image digests, activities; no host shell.
	out, e := exec.CommandContext(ctx, "docker", args...).Output()
	return strings.TrimSpace(string(out)), e
}
func name(id string) string { return "socialnet-android-" + id }
func (Docker) Start(ctx context.Context, id string, a App) (string, error) {
	if !safeID.MatchString(id) || !imageID.MatchString(a.Image) || !activityID.MatchString(a.Activity) {
		return "", fmt.Errorf("invalid launch")
	}
	n := name(id)
	// A separate internal bridge per session prevents lateral access and Internet
	// traffic by default. Enable controlled egress only after a host firewall audit.
	if _, e := docker(ctx, "network", "create", "--internal", "--label", label, n); e != nil {
		return "", e
	}
	_, e := docker(ctx, "run", "-d", "--name", n, "--label", label, "--network", n, "--device", "/dev/kvm", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true", "--cpus", "2", "--memory", "3g", "--memory-swap", "3g", "--pids-limit", "512", "--shm-size", "256m", "-p", "127.0.0.1::6080", "-e", "WEB_VNC=true", "-e", "EMULATOR_DEVICE=Samsung Galaxy S10", a.Image)
	if e != nil {
		return "", e
	}
	port, e := docker(ctx, "port", n, "6080/tcp")
	if e != nil {
		return "", e
	}
	host, p, e := net.SplitHostPort(port)
	if e != nil || host != "127.0.0.1" {
		return "", fmt.Errorf("invalid display port")
	}
	target := "http://127.0.0.1:" + p
	client := http.Client{Timeout: 2 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	for {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		// The image contains an operator-approved /opt/socialnet/app.apk.
		boot, err := docker(ctx, "exec", n, "adb", "-e", "shell", "getprop", "sys.boot_completed")
		if err == nil && strings.TrimSpace(boot) == "1" {
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, target+"/vnc.html", nil)
			if err != nil {
				return "", err
			}
			res, err := client.Do(req)
			if err == nil {
				_ = res.Body.Close()
				if res.StatusCode == 200 {
					if a.GuestRoot {
						// Root is provided by an approved guest image, never Docker privileged mode.
						uid, err := docker(ctx, "exec", n, "adb", "-e", "shell", "su", "-c", "id -u")
						if err != nil || strings.TrimSpace(uid) != "0" {
							return "", fmt.Errorf("guest root unavailable")
						}
					}
					if _, err = docker(ctx, "exec", n, "adb", "-e", "install", "-r", "/opt/socialnet/app.apk"); err != nil {
						return "", err
					}
					output, err := docker(ctx, "exec", n, "adb", "-e", "shell", "am", "start", "-W", "-n", a.Activity)
					if err != nil || strings.Contains(output, "Error:") {
						return "", fmt.Errorf("android activity failed")
					}
					return target, nil
				}
			}
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(3 * time.Second):
		}
	}
}
func (Docker) Stop(id string) error {
	if !safeID.MatchString(id) {
		return fmt.Errorf("invalid session")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	_, _ = docker(ctx, "rm", "-f", "-v", name(id))
	_, _ = docker(ctx, "network", "rm", name(id))
	containers, e := docker(ctx, "ps", "-aq", "--filter", "name=^/"+name(id)+"$")
	if e != nil || containers != "" {
		return fmt.Errorf("android container cleanup pending")
	}
	networks, e := docker(ctx, "network", "ls", "-q", "--filter", "name=^"+name(id)+"$")
	if e != nil || networks != "" {
		return fmt.Errorf("android network cleanup pending")
	}
	return nil
}

// Recover removes only objects created with this service's exact label.
func (Docker) Recover() error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	ids, e := docker(ctx, "ps", "-aq", "--filter", "label="+label)
	if e != nil {
		return e
	}
	for _, id := range strings.Fields(ids) {
		if _, e = docker(ctx, "rm", "-f", "-v", id); e != nil {
			return e
		}
	}
	ids, e = docker(ctx, "network", "ls", "-q", "--filter", "label="+label)
	if e != nil {
		return e
	}
	for _, id := range strings.Fields(ids) {
		if _, e = docker(ctx, "network", "rm", id); e != nil {
			return e
		}
	}
	return nil
}
