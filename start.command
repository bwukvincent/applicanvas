#!/bin/bash
# Double-click this file on a Mac to start the app in its own window. Closing the window stops it.
# start-in-browser.command calls this file too, with --browser.
# Your data folder: write its path into data-folder.txt next to this file. Without it, the sample jobs are shown.

cd "$(dirname "$0")" || exit 1
ADDRESS=http://127.0.0.1:8000

stop() {
    echo "$1"
    read -r -p "Press Enter to close. "
    exit 1
}

if curl --silent --output /dev/null "$ADDRESS"; then
    echo "The app is already running. To restart it, close its window first."
    open "$ADDRESS"
    exit
fi

# .venv holds the packages of this project. Its Python finds them by itself, so nothing has to be activated.
PYTHON=.venv/bin/python
if [ ! -x "$PYTHON" ]; then
    python3 -c "import sys; sys.exit(sys.version_info < (3, 11))" || stop "Please install Python 3.11 or newer from python.org."
    python3 -m venv .venv || stop "The folder .venv could not be created."
fi
if [ ! -e .venv/installed ] || [ pyproject.toml -nt .venv/installed ]; then
    echo "Installing packages, only needed once and after updates ..."
    "$PYTHON" -m pip install --quiet --disable-pip-version-check --editable . \
        || stop "The packages could not be installed. Are you online?"
    touch .venv/installed
fi

FOLDER=sample_data
if [ -s data-folder.txt ]; then
    read -r FOLDER < data-folder.txt || true    # false if the line has no end, the path is read anyway
    FOLDER="${FOLDER/#\~/$HOME}"
else
    "$PYTHON" -m applicanvas.seed
fi
[ -d "$FOLDER" ] || stop "This folder from data-folder.txt does not exist: $FOLDER"

if [ "$1" != --browser ]; then
    "$PYTHON" -m applicanvas.window "$FOLDER" || stop "The app has stopped because of the error above."
    exit
fi

# Open the browser as soon as the server answers
(
    for _ in $(seq 50); do
        curl --silent --output /dev/null "$ADDRESS" && { open "$ADDRESS"; break; }
        sleep 0.2
    done
) &
"$PYTHON" -m applicanvas "$FOLDER" || stop "The app has stopped because of the error above."
