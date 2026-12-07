package media

import (
	"bytes"
	"image"
	"image/jpeg"
	"testing"
)

func TestCoverVariantsKeepSourceResolution(t *testing.T) {
	for _, side := range []int{68, 1200, 3000} {
		var src bytes.Buffer
		if err := jpeg.Encode(&src, image.NewRGBA(image.Rect(0, 0, side, side)), nil); err != nil {
			t.Fatal(err)
		}
		cover, err := ProcessCoverVariants(&src)
		if err != nil {
			t.Fatal(err)
		}
		if cover.Width != side || cover.Height != side || len(cover.Version) != 64 {
			t.Fatalf("invalid metadata: %d %d", cover.Width, cover.Height)
		}
		for _, v := range []struct {
			data []byte
			side int
		}{{cover.Original, side}, {cover.Large, min(side, 1600)}, {cover.Thumb, min(side, 320)}} {
			cfg, _, err := image.DecodeConfig(bytes.NewReader(v.data))
			if err != nil || cfg.Width != v.side || cfg.Height != v.side {
				t.Fatalf("variant: %+v %v, want %d", cfg, err, v.side)
			}
		}
	}
}
