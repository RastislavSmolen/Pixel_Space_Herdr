#!/bin/bash
# Claude Code status line: saves the latest session JSON (limits, cost, context) for the
# Herdr "Moons" usage widget, and prints a short status line.
in=$(cat)
out="$HOME/.claude/herdr/usage.json"
tmp="$out.$$"
printf '%s' "$in" | jq -c --argjson t "$(date +%s)" '{saved_at:$t, model:.model, rate_limits:.rate_limits, context_window:{used_percentage:.context_window.used_percentage}, cost:{total_cost_usd:.cost.total_cost_usd}}' > "$tmp" && mv "$tmp" "$out"
printf '%s' "$in" | jq -r '.model.display_name // ""'
