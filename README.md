# Geet

A Chrome Manifest V3 extension that automatically commits an accepted LeetCode
solution and its problem statement to a GitHub repository.

## What it does

1. Captures code when you click **Submit** on a LeetCode problem.
2. Waits for LeetCode to report the submission as **Accepted**.
3. Loads the title, difficulty, tags, and problem statement.
4. Creates one Git commit containing:
   - `solution.<language extension>`
   - `README.md`

By default, files are written to:

```text
LeetCode/{problem-id}-{problem-slug}/
```

## Install locally

Use a permanent folder for the extension. Do not load it from Downloads, a
temporary zip extraction folder, or a folder you plan to move.

### Install from GitHub

1. Open this project's GitHub repository.
2. Click **Code**.
3. Click **Download ZIP**.
4. Unzip the downloaded file.
5. Move the unzipped folder somewhere permanent, such as Documents.
6. Open `chrome://extensions`.
7. Enable **Developer mode**.
8. Click **Load unpacked**.
9. Select the unzipped `Geet` folder.
10. The settings page opens automatically.

### Install from this folder

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this project directory.
5. The settings page opens automatically.
6. After changing or reloading the extension, reload any already-open LeetCode tabs.

After this, Chrome keeps the extension installed across browser restarts. If it
does not appear after restarting, make sure you are using the same Chrome profile
and not a Guest or temporary browser profile.

This extension includes a fixed extension key in `manifest.json`, so Chrome keeps
the same extension ID even if the unpacked extension is reloaded. That prevents
GitHub settings from looking empty after a local reload.

## Reinstall without losing setup

If you already loaded this extension before this change, Chrome may have created
it with a different extension ID. To move to the permanent ID:

1. Open the current extension settings and note your GitHub owner, repo, branch,
   and folder template.
2. Remove the old extension from `chrome://extensions`.
3. Click **Load unpacked** and select this project directory again.
4. Enter the settings once and save.

Future browser restarts should not require re-uploading or reconfiguring it.

## GitHub setup

Create a fine-grained personal access token:

1. In GitHub, open **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens**.
2. Limit repository access to the destination repository.
3. Grant **Repository permissions → Contents: Read and write**.
4. Copy the token into the extension settings.

The destination repository and configured branch must already exist and contain
at least one commit. When creating it on GitHub, selecting **Add a README file**
is sufficient.

## Usage

Open a LeetCode problem, submit normally, and leave the tab open until the result
is shown. Accepted submissions are pushed immediately. Click the extension icon
to see the last sync result and commit link.

## Security

The GitHub token is stored in local Chrome extension storage and is not synced
through your browser account. It is not present in the source code. Use a
fine-grained token scoped to one repository and revoke it if the browser profile
or computer is compromised.

## Current limitations

- The sync depends on LeetCode's current submission endpoints. A major LeetCode
  frontend change may require updating `injected.js`.
- The extension is configured for `leetcode.com`.
- Existing solution files are replaced by the newest accepted submission for
  the same problem and language.
