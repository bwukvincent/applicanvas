"""Everything that only works because the server runs on your own Mac. A hosted web app would have to replace this file."""
import subprocess
import sys
from pathlib import Path


def open_in_finder(folder):
    """Returns whether it worked. Without Finder the files are still there, only the window does not open."""
    if sys.platform != "darwin":
        return False
    return subprocess.run(["open", folder.resolve()]).returncode == 0


def can_choose_folder():
    return sys.platform == "darwin"


def choose_folder(prompt):
    """Shows the folder window of the Mac. Returns None if you cancel. A browser never tells where a chosen folder is."""
    script = ["on run arguments", "activate", "POSIX path of (choose folder with prompt (item 1 of arguments))", "end run"]
    command = ["osascript", *(part for line in script for part in ("-e", line)), prompt]
    result = subprocess.run(command, capture_output=True, text=True)
    return Path(result.stdout.strip()) if result.returncode == 0 else None
