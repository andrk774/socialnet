package media

import (
	"bytes"
	"image"
	"image/png"
	"testing"
)

func TestMusicCoverKeepsResolutionAndTransparency(t *testing.T) {
	for _, side := range []int{32, 1200} {
		var source bytes.Buffer
		if err := png.Encode(&source, image.NewNRGBA(image.Rect(0, 0, side, side))); err != nil {
			t.Fatal(err)
		}
		data, err := ProcessCover(&source)
		if err != nil {
			t.Fatal(err)
		}
		img, format, err := image.Decode(bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		if format != "jpeg" || img.Bounds().Dx() != side || img.Bounds().Dy() != side {
			t.Fatalf("cover lost resolution: %s %v", format, img.Bounds())
		}
		r, g, b, _ := img.At(0, 0).RGBA()
		if r < 65000 || g < 65000 || b < 65000 {
			t.Fatal("transparent cover became dark")
		}
	}
	if _, err := ProcessCover(bytes.NewBufferString("<svg/>")); err == nil {
		t.Fatal("non-raster source accepted")
	}
}
