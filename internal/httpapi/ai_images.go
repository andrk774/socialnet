package httpapi

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/textproto"
	"socialnet/internal/media"
	"strings"
)

func (s *Server) aiSourceImage(ctx context.Context, owner int64, id string) ([]byte, error) {
	info, err := s.store.Media(ctx, id)
	if err != nil || info.OwnerID != owner {
		return nil, errors.New("own image required")
	}
	file, _, err := s.files.Open(id, "full")
	if err != nil {
		return nil, err
	}
	defer func() { _ = file.Close() }()
	data, err := io.ReadAll(io.LimitReader(file, media.MaxBytes+1))
	if err != nil || len(data) > media.MaxBytes {
		return nil, errors.New("source too large")
	}
	// Stored images have already been decoded, resized and stripped of metadata.
	// Convert GIF/JPEG to PNG for a consistent image-edit upload contract.
	decoded, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	if err = png.Encode(&out, decoded); err != nil {
		return nil, err
	}
	if out.Len() > media.MaxBytes {
		return nil, errors.New("normalized source too large")
	}
	return out.Bytes(), nil
}
func aiImageEditBody(model, prompt string, source []byte, reference ...[]byte) ([]byte, string, error) {
	if len(reference) > 1 || (len(reference) > 0 && !strings.HasPrefix(model, "gpt-image")) {
		return nil, "", errors.New("model does not support a separate reference image")
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	fields := map[string]string{"model": model, "prompt": "Edit the supplied image as a chat sticker, preserving the subject unless the user requests a change. User instructions: " + prompt, "n": "1", "size": "1024x1024"}
	if len(reference) > 0 {
		fields["prompt"] = "Improve the FIRST image (the user's drawing or source) into one chat sticker. Preserve its subject and composition unless requested otherwise. Use the SECOND image only as a reference for style, colors and details, as described by the user. Return the improved sticker alone, not a collage of the inputs. User instructions: " + prompt
	}
	if !strings.HasPrefix(model, "gpt-image") {
		fields["response_format"] = "b64_json"
	}
	for name, value := range fields {
		if err := writer.WriteField(name, value); err != nil {
			return nil, "", err
		}
	}
	images := append([][]byte{source}, reference...)
	for i, data := range images {
		field, filename := "image", "source.png"
		if len(images) > 1 {
			field = "image[]"
		}
		if i == 1 {
			filename = "reference.png"
		}
		header := textproto.MIMEHeader{}
		header.Set("Content-Disposition", `form-data; name="`+field+`"; filename="`+filename+`"`)
		header.Set("Content-Type", "image/png")
		part, err := writer.CreatePart(header)
		if err != nil {
			return nil, "", err
		}
		if _, err = part.Write(data); err != nil {
			return nil, "", err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, "", err
	}
	return body.Bytes(), writer.FormDataContentType(), nil
}
