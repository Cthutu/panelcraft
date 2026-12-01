# PanelCraft

A local dashboard maintained by you and your LLM. The entire interface is `index.html`, with embedded CSS and JavaScript. A Rust/Axum companion server serves that file, stores state in SQLite, and exposes MCP using the official Rust SDK (`rmcp`).

## Run

Install Rust and `just`, then:

```sh
just start
```

The first run compiles the server and opens http://127.0.0.1:8765 once it is listening. Both `just start` and `just serve` print MCP connection instructions, including the transport, URL, authentication setting, available tools, and a sample prompt. Keep the terminal running; Ctrl+C stops the server.

- `just serve`: run the server without opening a browser.
- `just open`: open the UI of an already running server.
- `just test`: run Rust storage tests.
- `just dist`: build a native release ZIP in `dist/`, including the executable, HTML and [usage and MCP guide](docs/distribution.md). Packaging requires Python 3.8 or newer.

Create a space or select **Try the league demo**. The demo contains sample fixtures and a league table; saving a score updates both through shared data. No actual GitHub or game data is fetched automatically.

## Connect an LLM

Configure an MCP client that supports local Streamable HTTP with URL:

```text
http://127.0.0.1:8765/mcp
```

The server must run on the machine the MCP client can reach; a cloud-only client cannot reach your laptop's loopback address. This prototype is local-only and does not configure the client's MCP settings automatically.

Tools:

- `list_spaces`: discover names, IDs, revisions and panel counts.
- `panelcraft`: typed actions below. `read` returns panels including specifications and HTML, along with the space's shared data.

| Action | Required fields |
| --- | --- |
| `list` | None |
| `create_space` | `name` |
| `read`, `delete_space` | `space_id` |
| `update_space` | `space_id`, `name` |
| `create_panel` | `space_id`, `name`, `specification`, `html` |
| `update_panel` | `space_id`, `panel_id`, fields to change: `name`, `specification`, `html` |
| `delete_panel` | `space_id`, `panel_id` |
| `set_data` | `space_id`, `key`, `value` (JSON, including null) |
| `delete_data` | `space_id`, `key` |

Pass `expected_revision` on writes after reading the space to detect concurrent changes. A conflict makes no changes; read again and reconcile. Name and specification are nonempty. Names need not be unique: find existing items by purpose, then use their stable IDs. An update preserves unspecified fields.

Example instruction: “Find my PRs space. Read its panels and specifications. Fetch my authored PRs and review requests using GitHub, then update the existing panels with their latest statuses.” Include the data source and refresh procedure in each panel's specification so another session can resume the work.

## Optional refresh scripts

A panel with a nonempty `update_script` has a Refresh button. Supply the script
through MCP on `create_panel` or `update_panel`, or enter it in the panel editor.
Omitting it on update preserves the current script. An empty string removes it.

The script is an async JavaScript function body receiving `data` (the space
hashmap snapshot) and `html` (the existing markup). Return the replacement
HTML as a string. For example, `return '<p>Items: ' + data.items.length + '</p>';`
renders a count from a shared array. Escape untrusted text included in markup.
The sandboxed worker has a 15-second timeout. For open pull requests, put
`// @source github-authored-prs YOUR-LOGIN` on the first line. Before running the
script, the server invokes the local GitHub CLI with a fixed read-only query.
Sign in to github.com as the named account. The worker receives `source.account`
and `source.pullRequests`, including review requests and latest submitted reviews.
The credential stays with the CLI. See the [PR panel script](examples/github-authored-prs.js).

To update shared data, return `{setData: {branches: source.repos}}` instead
of HTML. PanelCraft applies the named JSON keys in one revision-checked write
and keeps the panel renderer and other keys intact. An identical result shows
**Already up to date** without adding an unread marker.

The `// @source local-git-branches` directive returns `source.repos` for
directories listed in `git-repos.txt` beside the database (one path per line,
blank lines and comments allowed). Alternatively, set `PANELCRAFT_GIT_REPOS`
to a PATH-separated list. Append a GitHub login to the directive to include
that author's PR metadata from the active GitHub CLI account. Git operations
are read-only. Ahead/behind counts compare against the last locally fetched
origin refs. A failed scan leaves the previous snapshot intact.

A panel can select a separate repository profile with
`// @source local-git-branches LOGIN PROFILE`. List its paths in
`git-repos-PROFILE.txt` beside the database. Profile names use letters, digits
and hyphens, with at most 39 characters. Profiles do not change the default
repository list used by other panels. Each profile result adds `repo.snapshot`:
deduplicated local and remote branches (commit metadata, integration, upstream
tracking and PRs) and all worktrees (including detached heads and exact modified/
untracked counts). Named remotes such as `hub` are supported. Profile PR matching
includes all authors; LOGIN selects that account's saved GitHub CLI credential
for this request without switching the globally active account. Credentials stay
on the server and are never passed to the script.
The scan uses locally fetched refs and never fetches, merges, checks out or
removes anything. See [the Nerd refresh script](examples/nerd-branches.js).

The automatic layout balances four ordinary panels in a 2×2 grid on a wide
screen. In the panel editor, a landscape hint favours width and a portrait
hint favours height. Maximum width and height are optional pixel values.
Blank limits let the panel fill its slot.

Use **Edit layout** to preview and save two columns, a full-height panel on
the right, or a full-width panel below its neighbours. Drag the divider or
adjust the share slider. Saving applies the arrangement to the space across
browsers. Narrow windows stack panels in reading order and restore the saved
arrangement as space becomes available.

During execution the button shows **Refreshing…** and disables repeat clicks.
A successful save triggers the panel and space update badges. On an error or
revision conflict, the dashboard reports the failure and keeps the saved content.

## Panel API

Panel HTML can include inline styles and scripts. The host injects this API before panel code executes:

```html
<div id="score"></div>
<script>
  function render(data) {
    document.getElementById('score').textContent = data.score ?? 0;
  }
  panelcraft.getData().then(render);
  const unsubscribe = panelcraft.subscribe(render);
  // In an interaction handler:
  // await panelcraft.setData('score', 3);
  // await panelcraft.deleteData('score');
</script>
```

Shared data is a JSON object; each key is replaced atomically. `setData` and `deleteData` resolve with the updated data. Handle rejected promises to show conflicts/errors. `subscribe` returns an unsubscribe function. The page polls the server every 1.5 seconds; data changes notify panels without reloading them. Changing a panel's HTML reloads that frame.

Each panel belongs to exactly one space. The host identifies frames by their window, never by a space ID supplied by panel code. Sandboxed frames cannot access the parent DOM or other spaces; a restrictive CSP blocks fetch, external scripts, styles, and forms. Inline code/styles and data-URL images are supported. Do not treat this as isolation from resource exhaustion by deliberately hostile scripts.

## Storage and development

State lives in `data/panelcraft.db` (SQLite, WAL mode). Stop the server before copying the database as a backup. Set `PANELCRAFT_DB` to choose another path. Deleting a space deletes its panels and data. There is no undo in this first version.

HTML is embedded at Rust compile time; restart with `just serve` after editing it. The HTML needs the companion API and should be opened through the server, not `file://`. It has no CDN dependencies or frontend build step.

The server binds only to 127.0.0.1 and rejects foreign Host/Origin headers. It trusts local non-browser clients; authentication and remote hosting are outside this initial implementation.

Optional browser integration tests (Node.js required): `npm ci`, `npx playwright install chromium`, then `npm test`. Tests launch their own server with a temporary database on port 8765, so stop any running instance first. They cover UI editing, demo score propagation, isolation, persistence, and MCP CRUD. Screenshots are written to `test-results/`.
