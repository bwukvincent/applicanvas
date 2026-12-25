"""Tells the Claude desktop app on this Mac about mcp_server.py. Quit Claude first, then run this once.

Usage: python3 connect_claude.py [data folder]    default: sample_data
Everything else in Claude's settings stays, and a copy of the old file is kept next to it.
"""
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONFIG = Path.home() / "Library/Application Support/Claude/claude_desktop_config.json"

folder = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE / "sample_data"
if not folder.is_dir():
    sys.exit(f"This folder does not exist: {folder}")
if not CONFIG.parent.is_dir():
    sys.exit("The Claude desktop app was not found. Install and open it once first.")

try:
    text = CONFIG.read_text(encoding="utf-8") if CONFIG.exists() else ""
    config = json.loads(text) if text.strip() else {}
except json.JSONDecodeError as error:
    sys.exit(f"Nothing was changed, because the file is not valid JSON ({error}): {CONFIG}")

if CONFIG.exists():
    shutil.copy2(CONFIG, CONFIG.with_suffix(".backup.json"))
config.setdefault("mcpServers", {})["application-map"] = {
    "command": sys.executable,    # the Python of this .venv, because only that one knows the installed packages
    "args": [str(HERE / "mcp_server.py"), str(folder)],
}
CONFIG.write_text(json.dumps(config, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("Done. Open Claude and ask it to suggest a job.")
