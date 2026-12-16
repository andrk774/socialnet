package rankpilot

import (
	"errors"
	"io"
	"net/url"
	"path/filepath"
	"socialnet/experiments/rankpilot/api"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

// Connect creates a lazy connection to a private Unix socket. A missing worker
// at startup must never prevent the API from serving recommendations.
func Connect(socket string) (api.RankerClient, io.Closer, error) {
	if !filepath.IsAbs(socket) || filepath.Clean(socket) != socket || socket == "/" {
		return nil, nil, errors.New("rank socket must be an absolute Unix path")
	}
	target := url.URL{Scheme: "unix", Path: socket}
	conn, err := grpc.NewClient(target.String(), grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return nil, nil, err
	}
	return api.NewRankerClient(conn), conn, nil
}
