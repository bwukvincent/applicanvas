"""Everything that only works because the server runs on your own Mac. A hosted web app would have to replace this file."""
import subprocess
import sys


def open_in_finder(folder):
    """Returns whether it worked. Without Finder the files are still there, only the window does not open."""
    if sys.platform != "darwin":
        return False
    return subprocess.run(["open", folder.resolve()]).returncode == 0
