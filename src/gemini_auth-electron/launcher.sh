#!/bin/bash

# 1. Dynamically locate the folder where this launcher script lives
APP_DIR="$(dirname "$(readlink -f "$0")")"
cd "$APP_DIR" || exit 1

# 2. If node_modules is missing, run a clean install
if [ ! -d "node_modules" ]; then
  echo "First-time setup: Fetching framework dependencies..."
  npm install
fi

# 3. IDENTIFY THE OS & ASSIGN THE BINARY TARGET PATH
OS_TYPE="$(uname -s)"
ELECTRON_PATH=""

if [ "$OS_TYPE" = "Darwin" ]; then
  # 🍏 macOS SPECIFIC TARGET PATH
  # On macOS, the direct running binary is nested deep inside the downloaded App package bundle structure
  MACOS_BIN="$APP_DIR/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
  
  if [ -f "$MACOS_BIN" ] && [ -x "$MACOS_BIN" ]; then
    ELECTRON_PATH="$MACOS_BIN"
  fi
else
  # 🐧 LINUX / WINDOWS WSL SPECIFIC TARGET PATH
  # Linux maps the binary to a direct file structure or inside the standard .bin folder
  LINUX_BIN="$APP_DIR/node_modules/.bin/electron"
  ALT_LINUX_BIN="$APP_DIR/node_modules/electron/dist/electron"
  
  if [ -f "$LINUX_BIN" ] && [ -x "$LINUX_BIN" ]; then
    ELECTRON_PATH="$LINUX_BIN"
  elif [ -f "$ALT_LINUX_BIN" ] && [ -x "$ALT_LINUX_BIN" ]; then
    ELECTRON_PATH="$ALT_LINUX_BIN"
  fi
fi

# 4. Fallback search loop if the direct paths missed it for some reason
if [ -z "$ELECTRON_PATH" ]; then
  echo "Direct path target missed. Running fallback search..."
  while read -r file; do
    if [ -x "$file" ]; then
      # On Mac, check if it's the executable inside the bundle. On Linux, check for lowercase electron.
      if [[ "$OS_TYPE" = "Darwin" && "$file" == *"MacOS/Electron" ]] || [[ "$OS_TYPE" != "Darwin" && "$(basename "$file")" == "electron" ]]; then
        ELECTRON_PATH="$file"
        break
      fi
    fi
  done < <(find "$APP_DIR/node_modules" -type f \( -name "Electron" -o -name "electron" \) 2>/dev/null)
fi

# 5. Verify we successfully captured the framework binary execution context
if [ -z "$ELECTRON_PATH" ] || [ ! -f "$ELECTRON_PATH" ]; then
  echo "Error: Could not dynamically locate the Electron binary wrapper inside node_modules." >&2
  echo "Try running 'npm install' manually inside: $APP_DIR" >&2
  exit 1
fi

echo "Dynamically located OS platform binary (${OS_TYPE}) at: $ELECTRON_PATH"

# 6. Detect environment profile structures and launch application framework natively
if grep -qi microsoft /proc/version 2>/dev/null; then
  # WINDOWS WSL OPTIMIZATION
  exec "$ELECTRON_PATH" . --no-sandbox "$@"
else
  # STANDARD MAC / NATIVE LINUX EXECUTION
  exec "$ELECTRON_PATH" . "$@"
fi