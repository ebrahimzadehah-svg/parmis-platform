#!/usr/bin/env bash
# Daily copy of the encrypted PAX backups to this Mac (launchd; owner's choice 1405/09/05). Nothing here can open them.
#   tools/ops/backup/mac-schedule.sh install   every day at 09:00 (or at the next wake if the Mac was asleep or off)
#   tools/ops/backup/mac-schedule.sh remove    stops and removes the schedule (the backups in ~/PAX-Backups stay)
#   tools/ops/backup/mac-schedule.sh status    shows whether it is installed and the last run
# The pull script is copied to ~/.pax so the schedule does not depend on where the repository lives.
set -euo pipefail
LABEL="fr.pax-parmis.backup-pull"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
BIN="$HOME/.pax/pull-backups.sh"
LOG="$HOME/Library/Logs/pax-backup-pull.log"
HERE="$(cd "$(dirname "$0")" && pwd)"

case "${1:-}" in
  install)
    mkdir -p "$HOME/.pax" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"; chmod 700 "$HOME/.pax"
    cp "$HERE/pull-backups.sh" "$BIN"; chmod 700 "$BIN"
    cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$BIN</string></array>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
PLIST
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "installed: daily at 09:00; log $LOG; remove with: $0 remove"
    ;;
  remove)
    launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
    rm -f "$PLIST" "$BIN"
    echo "removed: no more daily copies (the backups already in ~/PAX-Backups are kept; delete that folder to remove them)"
    ;;
  status)
    if launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then echo "installed (daily at 09:00)"; else echo "not installed"; fi
    [[ -f "$LOG" ]] && tail -n 3 "$LOG" || true
    ;;
  *) sed -n '2,6p' "$0"; exit 2 ;;
esac
