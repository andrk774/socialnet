// cover-upgrade replaces one verified local cover using the same processor as the API.
// It is an administrator maintenance tool; dry-run is the default.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"socialnet/internal/av"
	"socialnet/internal/db"
	"socialnet/internal/media"
	"socialnet/internal/store"
	"time"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	id := flag.String("track", "", "exact track UUID")
	file := flag.String("file", "", "verified original image")
	expected := flag.String("expected-cover-sha256", "", "SHA-256 of the currently stored image")
	root := flag.String("av-dir", "", "local AV directory (MEDIA_DIR/av)")
	apply := flag.Bool("apply", false, "write variants and update the track")
	flag.Parse()
	digest, err := hex.DecodeString(*expected)
	if err != nil || len(digest) != sha256.Size || *id == "" || *file == "" || *root == "" {
		return errors.New("track, file, av-dir and a valid expected-cover-sha256 are required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	pool, err := db.Connect(ctx, os.Getenv("DATABASE_URL"), 5*time.Second)
	if err != nil {
		return errors.New("database connection failed") // Never echo connection credentials.
	}
	defer pool.Close()
	s := store.New(pool)
	t, err := s.Track(ctx, 0, *id)
	if err != nil || t.Removed || !t.HasCover {
		return errors.New("track with a current cover was not found")
	}
	files, err := av.NewStore(*root)
	if err != nil {
		return err
	}
	name := "poster.jpg"
	if t.CoverVersion != "" {
		name = "cover-" + t.CoverVersion + "-original.jpg"
	}
	current, err := files.Path("tracks", *id, name)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(current) // #nosec G304,G703 -- Store.Path validates the track UUID and cover filename under the administrator-selected media root.
	if err != nil {
		return err
	}
	hash := sha256.Sum256(data)
	if hex.EncodeToString(hash[:]) != *expected {
		return errors.New("current cover changed; replacement cancelled")
	}
	width, height, err := files.CoverDimensions(ctx, *id, t.CoverVersion)
	if err != nil {
		return err
	}
	input, err := os.Open(*file)
	if err != nil {
		return err
	}
	cover, err := media.ProcessCoverVariants(input)
	_ = input.Close()
	if err != nil {
		return err
	}
	if cover.Width < width || cover.Height < height || (cover.Width == width && cover.Height == height) {
		return errors.New("source is not larger; current cover preserved")
	}
	if *apply {
		if err = files.SaveCover(ctx, *id, cover); err != nil {
			return err
		}
		if err = s.SetTrackCover(ctx, *id, t.UploaderID, cover.Version, cover.Width, cover.Height, true, t.CoverVersion); err != nil {
			return errors.New("track changed concurrently; database pointer was not replaced")
		}
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]any{"track_id": *id, "applied": *apply, "before": []int{width, height}, "after": []int{cover.Width, cover.Height}, "version": cover.Version})
}
