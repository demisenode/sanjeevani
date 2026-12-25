# Prompts for Antigravity

## Kickoff (paste first)
You are building Sanjeevani with me for the Sarvam Year-End Hackathon. Today is Dec 25, 2026;
submissions close 12 AM IST on Dec 30.

First read AGENTS.md, docs/SPEC.md, docs/SARVAM.md, docs/TASKS.md and
supabase/migrations/0001_init.sql. Use the skills in .agents/skills.

Then, before writing code:
1. Summarise the product loop in five lines.
2. List anything in the docs that is wrong, contradictory or risky, checking Sarvam and Next.js
   details against current official docs.
3. List exactly what you need from me (accounts, keys, manual steps). I will put keys in
   .env.local myself; never ask me to paste them into chat.
4. Give a plan for Day 1 only, with a check for each step.
Wait for my approval of the plan. After that, work through Day 1 without stopping for routine
choices. Stop and ask only for the cases listed in AGENTS.md.

The repo already holds the docs and migration. Scaffold Next.js into it without overwriting them
(scaffold in a temporary folder and move the files over if needed).

Finish Day 1 with: what works, how you checked it, the live URL, and what is left.

## Each later day
Read docs/TASKS.md and the git log. Plan today's section, then build it in small verified slices.
When done, run the daily-ship skill.

## When something breaks
Reproduce it, show me the exact error, state the cause with evidence, then fix only that.
Add a check so it cannot silently return.

## Before recording the demo
Act as a sceptical judge. Walk the whole loop on a phone and a desktop against the live URL.
List everything that looks broken, slow, confusing or untrue, worst first. Fix only the top five.
