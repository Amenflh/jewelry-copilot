import io

from PIL import Image

from app.services import vision


def test_clean_sample_passes_and_defective_ones_do_not():
    assert vision.analyze(vision.sample_png("clean"))["verdict"] == "pass"
    assert vision.analyze(vision.sample_png("scratched"))["by_kind"]["scratch"] >= 2
    assert vision.analyze(vision.sample_png("pitted"))["by_kind"]["pit"] >= 3
    assert vision.analyze(vision.sample_png("damaged"))["verdict"] == "reject"


def test_flat_image_has_no_piece_and_garbage_is_rejected():
    buf = io.BytesIO(); Image.new("RGB", (200, 200), (30, 30, 30)).save(buf, "PNG")
    for raw, code in ((buf.getvalue(), "no_piece_detected"), (b"not an image", "unreadable_image"), (b"", "empty_image")):
        try:
            vision.analyze(raw)
        except vision.VisionError as e:
            assert e.code == code
        else:
            raise AssertionError(code)


def test_api_inspect_sample_upload_and_proposal(client):
    r = client.post("/api/v1/vision/inspect?sample=damaged&order=MO-2026-0007")
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["verdict"] == "reject" and j["quality_check_proposal"]["written"] is False and j["quality_check_proposal"]["result"] == "fail"
    assert j["annotated_png"].startswith("data:image/png;base64,") and j["order_context"]["reference"] == "MO-2026-0007"
    up = client.post("/api/v1/vision/inspect", content=vision.sample_png("clean"), headers={"Content-Type": "image/png"})
    assert up.status_code == 200 and up.json()["verdict"] == "pass"
    assert client.post("/api/v1/vision/inspect", content=b"junk").status_code == 422
    assert client.get("/api/v1/vision/samples/nope").status_code == 404
    assert client.get("/api/v1/vision/samples/clean").headers["content-type"] == "image/png"
