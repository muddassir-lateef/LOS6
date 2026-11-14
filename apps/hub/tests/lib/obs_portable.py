"""A throwaway OBS for the OBS suites (e2e, loop, ui6), never the real one.

  python obs_portable.py start   copy the installed OBS to tests/.out/obsport (portable mode, its own
                                 config), websocket on port 4466, replay buffer on, start it, wait
  python obs_portable.py stop    close that copy (only a process running from tests/.out/obsport)
                                 and delete it with its recordings

The real OBS uses port 4455 and its own settings; this never reads or writes them. Windows only
(OBS's installer path); on other systems start a portable OBS on 4466 by hand.
"""
import os, shutil, socket, subprocess, sys, time

TESTS = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
P = os.path.join(TESTS, ".out", "obsport")
REC = os.path.join(TESTS, ".out", "obsrec")
INSTALLED = os.environ.get("OBS_DIR", r"C:\Program Files\obs-studio")
PORT = 4466


def up(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1): return True
    except OSError:
        return False


def start():
    if up(PORT):
        sys.exit(f"Something is already on port {PORT}. Stop it first (python obs_portable.py stop).")
    exe = os.path.join(P, "bin", "64bit", "obs64.exe")
    if os.path.isdir(P) and not os.path.exists(exe):
        shutil.rmtree(P, ignore_errors=True)  # a copy half-deleted by an earlier stop
    if not os.path.isdir(P):
        shutil.copytree(INSTALLED, P)
    c = os.path.join(P, "config", "obs-studio")
    for d in ("plugin_config/obs-websocket", "basic/profiles/Test", "basic/scenes"):
        os.makedirs(os.path.join(c, d), exist_ok=True)
    os.makedirs(REC, exist_ok=True)
    open(os.path.join(c, "plugin_config", "obs-websocket", "config.json"), "w").write(
        '{"server_enabled": true, "server_port": %d, "auth_required": false, "alerts_enabled": false, "first_load": false}' % PORT)
    ini = "[General]\nFirstRun=true\nLastVersion=999999999\nEnableAutoUpdates=false\n[Basic]\nProfile=Test\nProfileDir=Test\nSceneCollection=Test\nSceneCollectionFile=Test\n"
    for f in ("global.ini", "user.ini"): open(os.path.join(c, f), "w").write(ini)
    open(os.path.join(c, "basic", "profiles", "Test", "basic.ini"), "w").write(
        "[General]\nName=Test\n[Video]\nBaseCX=1920\nBaseCY=1080\nOutputCX=1280\nOutputCY=720\nFPSCommon=30\n"
        "[Output]\nMode=Simple\n[SimpleOutput]\nRecRB=true\nRecRBTime=30\nRecRBSize=512\nFilePath=%s\nRecFormat2=mp4\n" % REC)
    open(os.path.join(P, "portable_mode.txt"), "w").close()
    subprocess.Popen([exe, "--portable", "--disable-updater", "--disable-shutdown-check", "--minimize-to-tray", "--multi"],
                     cwd=os.path.dirname(exe), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        if up(PORT): print(f"throwaway OBS up on {PORT}"); return
        time.sleep(1)
    sys.exit("The throwaway OBS didn't start.")


def stop():
    ps = ("Get-Process obs64 -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\\.out\\obsport\\*' } | "
          "ForEach-Object { $_.CloseMainWindow() | Out-Null; Start-Sleep 3; if (-not $_.HasExited) { Stop-Process -Id $_.Id -Force } }")
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=False)
    for _ in range(10):  # Windows can hold files for a moment after OBS exits
        time.sleep(2)
        shutil.rmtree(P, ignore_errors=True)
        shutil.rmtree(REC, ignore_errors=True)
        if not os.path.exists(P) and not os.path.exists(REC): break
    print("throwaway OBS stopped and removed")


{"start": start, "stop": stop}[sys.argv[1] if len(sys.argv) > 1 else "start"]()
