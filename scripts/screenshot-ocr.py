import json
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def main():
    image_paths = [Path(item) for item in sys.argv[1:] if item]
    if not image_paths:
        print(json.dumps({"text": "", "engine": "none", "error": ""}, ensure_ascii=False))
        return

    try:
        text = ocr_with_tesseract(image_paths)
        print(json.dumps({"text": text, "engine": "pytesseract", "error": ""}, ensure_ascii=False))
        return
    except Exception as exc:
        tess_error = str(exc)

    try:
        text = ocr_with_easyocr(image_paths)
        print(json.dumps({"text": text, "engine": "easyocr", "error": ""}, ensure_ascii=False))
        return
    except Exception as exc:
        error = f"pytesseract unavailable: {tess_error}; easyocr unavailable: {exc}"

    print(json.dumps({"text": "", "engine": "unavailable", "error": error}, ensure_ascii=False))


def ocr_with_tesseract(image_paths):
    from PIL import Image
    import pytesseract

    chunks = []
    for image_path in image_paths:
        with Image.open(image_path) as image:
            chunks.append(pytesseract.image_to_string(image, lang="chi_sim+eng"))
    return "\n".join(chunks)


def ocr_with_easyocr(image_paths):
    import easyocr

    reader = easyocr.Reader(["ch_sim", "en"], gpu=False)
    chunks = []
    for image_path in image_paths:
        results = reader.readtext(str(image_path), detail=0, paragraph=False)
        chunks.append("\n".join(results))
    return "\n".join(chunks)


if __name__ == "__main__":
    main()
