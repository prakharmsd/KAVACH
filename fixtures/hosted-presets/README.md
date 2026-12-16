# Hosted preset fixtures

These three npm workspaces exercise the KAVACH frontend workflow using a shared root lockfile. Each trial upgrades `is-number` from `6.0.0` to `7.0.0` in one workspace and checks the rendered result before and after.

| Preset | Workspace | Browser ready selector | Required HTTP response text |
| --- | --- | --- | --- |
| Vite | `apps/workspace` | `output:text-is("Workspace dependency passed")` | `Workspace smoke check` |
| Astro | `apps/astro` | `h1:text-is("Astro dependency passed")` | `Astro dependency passed` |
| SvelteKit | `apps/svelte` | `h1:text-is("SvelteKit dependency passed")` | `SvelteKit dependency passed` |

Use `fixtures/hosted-presets` for the workflow's project directory and the saved scan fingerprint for this folder's `package-lock.json`. Use `/` for both the browser route and the required HTTP check. Each hosted run should return both installed lockfiles. Verify in those artifacts that the selected workspace resolves `7.0.0` and both sibling workspaces retain `6.0.0`.
