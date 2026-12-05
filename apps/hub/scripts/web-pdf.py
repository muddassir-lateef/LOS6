# A web copy of a printed team book (scripts/print-teambooks.mjs): Chrome stores each page's paper background as a
# lossless full-page image (~220 KB a page). This re-encodes every large lossless colour image as JPEG and big JPEGs
# at most 900 px, then compresses the rest: about a sixth of the size, the same on screen.
# Usage: uv run --with pymupdf python scripts/web-pdf.py in.pdf out.pdf
import os, sys, pymupdf

src, dst = sys.argv[1], sys.argv[2]
d = pymupdf.open(src)
for x in range(1, d.xref_length()):
    try:
        if d.xref_get_key(x, "Subtype")[1] != "/Image" or d.xref_get_key(x, "SMask")[1] != "null":
            continue
        size = len(d.xref_stream_raw(x))
        if size < 60_000 or d.xref_get_key(x, "ColorSpace")[1] not in ("/DeviceRGB", "/DeviceGray"):
            continue
        pix = pymupdf.Pixmap(d, x)
        if pix.alpha:
            continue
        s = min(1.0, 900 / max(pix.width, pix.height))
        if s < 1:
            pix = pymupdf.Pixmap(pix, int(pix.width * s), int(pix.height * s), None)
        jpg = pix.tobytes("jpg", jpg_quality=72)
        if len(jpg) >= size:
            continue
        d.update_stream(x, jpg, compress=False)
        d.xref_set_key(x, "Filter", "/DCTDecode")
        d.xref_set_key(x, "DecodeParms", "null")
        d.xref_set_key(x, "Width", str(pix.width))
        d.xref_set_key(x, "Height", str(pix.height))
        d.xref_set_key(x, "ColorSpace", "/DeviceRGB" if pix.n >= 3 else "/DeviceGray")
        d.xref_set_key(x, "BitsPerComponent", "8")
    except Exception as e:
        print("skip", x, e)
d.save(dst, garbage=4, deflate=True, clean=True)
print(f"{os.path.getsize(src) // 1024} -> {os.path.getsize(dst) // 1024} KB")
