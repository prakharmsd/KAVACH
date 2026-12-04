# 01 — Understand

## Problem hypothesis
Maintainers may delay security upgrades when they cannot tell whether a proposed dependency change will break their own project. Kavach-PR will explore whether a project-specific verification report makes the decision easier.

## Current evidence
- The competition brief identifies dependency debt and breaking upgrades as the project problem. This is currently a hypothesis from the project brief, not user-interview validation.
- GitHub documents automated security update pull requests and compatibility scores. Kavach must therefore focus on transparent evidence from the maintainer's own checks rather than claim that vulnerability detection or update PRs are unique.
- Workshop attendance: 2026-11-22. Expected one-month challenge boundary: around 2026-12-22.

## User and success measures
- Initial user: maintainer of a Node.js/npm repository who wants to review a vulnerable dependency upgrade.
- Success: identify findings from a supported lockfile, show advisory details, run a controlled upgrade trial, and present a reviewable diff plus the exact checks and outcomes.

## Validation status
Not yet validated with external maintainers. Record any interviews or public issue evidence here; do not present this hypothesis as proven research.
