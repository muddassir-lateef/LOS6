# Shrinks the Edge-printed handbook: big images -> JPEG (max 900 px), soft masks scaled to match.
# Usage: uv run --with pymupdf python scripts/shrink-pdf.py in.pdf out.pdf
import sys, os, pymupdf
src, dst = sys.argv[1], sys.argv[2]
MAX = 900
d = pymupdf.open(src)
done = set()
def fit(pix):
    s = min(1.0, MAX / max(pix.width, pix.height))
    if s < 1: pix = pymupdf.Pixmap(pix, int(pix.width * s), int(pix.height * s), None)
    return pix
for page in d:
    for im in page.get_images(full=True):
        x, smask = im[0], im[1]
        if x in done: continue
        done.add(x)
        if len(d.xref_stream_raw(x) or b"") < 40_000: continue
        pix = pymupdf.Pixmap(d, x)
        if pix.alpha: pix = pymupdf.Pixmap(pix, 0)
        if pix.colorspace is None or pix.colorspace.n != 3: pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        pix = fit(pix)
        jpg = pix.tobytes("jpeg", jpg_quality=78)
        d.update_stream(x, jpg, compress=False)
        for k, v in (("Filter", "/DCTDecode"), ("Width", str(pix.width)), ("Height", str(pix.height)), ("BitsPerComponent", "8"), ("ColorSpace", "/DeviceRGB"), ("DecodeParms", "null")):
            d.xref_set_key(x, k, v)
        if smask and smask not in done:
            done.add(smask)
            m = pymupdf.Pixmap(d, smask)
            m = fit(m)
            d.update_stream(smask, m.samples, compress=True)
            for k, v in (("Width", str(m.width)), ("Height", str(m.height)), ("DecodeParms", "null"), ("BitsPerComponent", "8")):
                d.xref_set_key(smask, k, v)
d.save(dst, garbage=3, deflate=True)
d.close()
d = pymupdf.open(dst); pymupdf.TOOLS.mupdf_warnings(reset=True)
for p in d: p.get_pixmap(dpi=30)
print(os.path.getsize(src)//1024, "->", os.path.getsize(dst)//1024, "KB; errors:", pymupdf.TOOLS.mupdf_warnings().count("cannot"))
