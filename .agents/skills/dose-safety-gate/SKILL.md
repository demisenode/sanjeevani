---
name: dose-safety-gate
description: Use when writing or changing anything that produces patient-facing text or audio, including templates, translation, publishing, and family questions.
---
1. Dose, drug, time and duration come only from database fields and lib/templates.
2. Run the checks in docs/SPEC.md "Safety gate"; never weaken them to make a test pass.
3. Add or update tests: changed number, missing drug name, native digits, "do not" advice,
   order changed after draft, unapproved or stale instruction requested by the family page.
4. Run the tests and show the output before committing.
5. Flag any new template string for native-speaker review in docs/TEMPLATE_REVIEW.md.
