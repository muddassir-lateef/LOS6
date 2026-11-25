# Packs captureage-skin/los6 into LOS6-CaptureAge-skin.zip (skin.json at the zip's root, as CA:DE needs)
# and, with --install, copies it into this PC's CaptureAge skins folder (%AppData%\CaptureAge\skins\los6).
import os, shutil, sys, zipfile
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "los6")
ZIP = os.path.join(HERE, "LOS6-CaptureAge-skin.zip")
with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(SRC):
        for f in files:
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, SRC).replace(os.sep, "/"))
print("zip:", ZIP, zipfile.ZipFile(ZIP).namelist())
if "--install" in sys.argv:
    dest = os.path.join(os.environ["APPDATA"], "CaptureAge", "skins", "los6")
    shutil.rmtree(dest, ignore_errors=True)  # a clean copy: nothing left over from an older version
    shutil.copytree(SRC, dest)
    print("installed:", dest, os.listdir(dest))
