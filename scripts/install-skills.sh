#!/usr/bin/env bash
# Run from the repo root. Needs Node 22.20 or later.
set -e
for s in speech-to-text text-to-speech translate/text chat vibe-coding; do
  npx skills add sarvamai/skills --skill "$s" -a antigravity -y
done
npx skills add supabase/agent-skills -a antigravity -y
npx skills add vercel-labs/agent-skills --skill react-best-practices --skill web-design-guidelines -a antigravity -y
