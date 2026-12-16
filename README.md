# PanAgenda v1.1.1 (by G. Tsakalos 2026)

A personal web organizer for life targets & projects. PanAgenda implements the desktop-style interface in a responsive browser GUI, using Python, Flask, Waitress, SQLite and a local HTML/CSS/JavaScript front-end. No third-party JS CDN, external database or cloud subscription is required.

## Quick start (Windows)

1. Extract/copy the App's files to a writable folder.
2. Install Python 3.10 or later with Python in PATH if needed.
3. Double-click **Install_Windows.bat** once to install the dependencies into your existing Python installation. No virtual environment is created or activated.
4. Double-click **StartPanAgenda.bat** to start the server and open PanAgenda in your default browser at **http://127.0.0.1:8008**. Keep the command window running; press Ctrl+C to stop the server.

Alternatively, from PowerShell or Command Prompt in the application directory:

```powershell
python -m pip install -r requirements.txt
python panagenda.py --open-browser
```

Omit `--open-browser` to launch only the server.

## Quick start (Ubuntu/Linux)

With Python 3.10+ & the venv package available, extract/copy the App's files, open a terminal in the PanAgenda directory, then:

```bash
chmod +x install_linux.sh start_linux.sh
./install_linux.sh
./start_linux.sh
```

For a headless server, instead of the desktop launcher:

```bash
.venv/bin/python panagenda.py --host 127.0.0.1 --port 8008
```

If Ubuntu reports that venv is missing, install the distro's Python venv package (commonly `python3-venv`).

## First use

The app opens with an empty database (no artificial personal records). Start with **New → Target**, then create projects and works underneath. An empty target/project is permitted during planning; children can be added whenever needed.

### Basic logic

There are 3 core nodes in this App's organizational method:

- Targets = Your core (strategic) life targets! (or whatever target you change or come up on your way through life...)
- Projects = Each life target, in order to be achieved, must be planned & get specified in actions. So, each target consists of a summary of projects. A project is an organized plan to contribute in achieving its parent life target.
- Works = Each project must get specified in a summary of day-2-day activity (tasks). These activities are named works.

This app doesn't care about the daily (or hour-2-hour) based planning (use a damn calendar)! The app focuses on macro-level (whole-life) planning. This way it makes you focus on the important things that you must be after in your life (NOT losing time in your everyday routine & daily life's zombie situation).

### 1. Tree & Infos

- Select a target, project or work in the expandable tree to inspect its information.
- The tree’s New button creates the same node type as the selected node, under the same parent if applicable. Use the main New menu to choose a different type.
- Edit unlocks the fields; Save writes the changes; Cancel discards edits. Navigating away from an edited form prompts you to stay, cancel edits, or save and continue. Double-click or right-click a node to open the editor in a popup.
- Drag projects into targets or other projects; drag works into projects. A project carries its entire subtree because only its parent reference changes. Drop validation rejects illegal parents or hierarchy cycles. On mobile, use the editor's Parent field instead of drag-and-drop.
- Priority 0 is highest; priority 3 is lowest. Status and Chance values can be changed in Options. Parent/dependency choices are live.
- Projects and works can select multiple predecessors and successors in their respective popups; Save commits the node and its relationship changes together. Targets have no dependencies.
- Finished is available on projects and works. Checking it records the completion date and hides the node from normal Tree, Gantt and Search views. Show finished reveals it. A project with unfinished descendants needs confirmation to finish them too; reopening a child requires its parent to be reopened first.
- The relationship MMap centers on the selected node. Predecessors are left, successors right, parent above and children below. Click a related node to navigate the map. Right-click/tap a line for its relation options.

### 2. Tree & Gantt

The tree and timeline are aligned row by row. Collapsing a project hides its rows and children in both panes.

- **Life:** multi-year macro timeline; choose date range or Fit all. Months are displayed.
- **Month:** daily timeline with a month navigation slider, previous/next month controls and Today. Browse horizontally across the displayed months or set a custom range.
- **Day:** initially today; all-day, not hourly.
- From/To and Apply set the visible range. Fit all uses all the visible nodes' dates. Life supports ranges up to 100 years; Month/Day range entry is capped at two years.
- Solid bars represent effective timelines: navy (Target), blue (Project), green (Work). An outline displays the official dates for targets/projects. Undated nodes remain in the tree but have no bar.
- Click a bar for its node editor. PDF Export uses the current visible Gantt rows and selected date range.

**Timeline calculations**

Works have actual initiate/deadline dates. A project or target has official dates stored independently. Child-derived actual start is the earliest effective start of the active or inactive live child nodes; actual end is the latest effective end. The calculation recurses through nested projects. Effective dates prefer child-derived values where available, otherwise fall back to official dates. An empty project with official dates can therefore contribute those dates to a parent's rollup. Inactive nodes remain part of calculations: inactivity is a display/time-attention filter, not deletion.

The official dates are indicative and remain visible even if the child-derived dates extend beyond them. Dates are inclusive and calendar-day-based. Dependencies are directional planning relationships, not an automatic scheduler; setting a dependency does not move dates or change priority/status.

### 3. Search

Global search matches titles, full parent paths and notes, and can filter by effective date overlap, status, node type (Nodes show), priority, chance, active state and completion state.

- **Tree waterfall** is the default search view, showing matching targets, projects and works with hierarchical indentation. Ancestors included solely to show the hierarchy are marked Context and excluded from matching-record counts, Mass changes and PDF results.
- **Works only** is a single toggle button. Click once to activate it (green) and show a flat list of matching works; click again to turn it off and return to Tree waterfall. Other search criteria remain applied. Selecting a specific node type in Nodes show likewise shows a flat list.
- Name, Parent, Priority and Status column headers toggle ascending/descending sorting locally in Search; waterfall sorting respects the hierarchy. Open selects the record in Tree & Infos.
- Tools → Sort configures up to three levels for all three organizer views. Default: project priority (0–3), work priority (0–3), then name. Targets use their own priority; project siblings appear before works.
- Save favorite search stores the current applied criteria. Select it from Favorite searches to run it again. Tools → Search favorites manage allows editing and deleting saved searches.
- Mass changes lets you check matching records and change selected fields in one transaction: status, priority, chance, active, finished and dates. Chance applies only to works; Finished applies only to projects and works. The operation is a single Undo step.
- PDF Export downloads the current matching search results.

### 4. Week schedule

The week schedule is a Monday–Sunday matrix, that lets you plan your recurring week-based program. It's totally independent from the rest Agenda elements.

| Period | Time |
|---|---|
| Morning | 07:00–14:00 |
| Noon | 14:00–17:00 |
| Afternoon | 17:00–20:00 |
| Night | 20:00–24:00 |

Click a cell to create an item, or use New → WeekSched item. Choose a color in the item editor to visually group related activities. Items are positioned vertically by their exact start/end time within each period; for example, 19:00–20:00 occupies the bottom third of Afternoon. An item spanning periods appears in each intersected cell. Times are entered as HH:MM; 24:00 is accepted as an end time. Overlapping items appear in side-by-side lanes. Click a card to edit; right-click for Edit/Delete. Week items do not belong to targets or projects.

### Hierarchy & dependency rules

- Targets are roots, never have a parent. Projects require exactly one target or project parent. Works require exactly one project parent. Works cannot have children.
- Targets have no predecessors or successors. Project and work dependencies can connect to other projects or works; self-dependencies and directed cycles are rejected.
- Parent links are distinct from predecessor/successor links. To remove a parent connection from the MMap, choose a valid replacement parent; orphan nodes would violate the tree model.
- Active/inactive: inactive nodes and descendants of inactive ancestors are hidden by default, across Tree, Gantt and Search. Enable Show inactive to see them.
- Status (Planning, Waiting, Ongoing, Hold) is independent from Active/Inactive and Finished. Chance values are None (empty, the default), v-area and S out. Status and chance lists remain editable in Options.

### Deletion & Trash

Deletion requires a second confirmation. If the node has direct children, choose among:

- **Delete child subtree too:** move the selected node and all descendants to Trash.
- **Create vertical chain:** promote children to the deleted node's parent, when all hierarchy types allow it.
- **Reassign children:** choose a replacement parent outside the deleted subtree.

For predecessor/successor relations, choose either Remove connections only (disconnect the deleted node) or Create horizontal chain (bridge live predecessors to live successors through the deleted nodes). Invalid bridges are rejected atomically rather than silently breaking type rules or introducing dependency cycles.

Tools → Trash shows deleted nodes and weekly items. Restore one record at a time. Parents must exist or a new valid parent must be selected. Original dependency links are restored when both endpoints are live and the relation is still valid. Restoring a record does not undo previously selected horizontal bridges or automatically relocate promoted children. Empty Trash permanently deletes all remaining Trash records after two confirmations and clears Undo history.

### Undo

Tools → Undo or Ctrl+Z reverses the latest saved database change, including edits, creation, reparenting, deletion, restoration, relation changes, weekly items, favorites and Mass changes. Up to 100 steps are persisted in the selected database across restarts. In editable text inputs Ctrl+Z keeps its normal text-editing behavior. Options/config changes and Empty Trash are not undoable. Undo is global to the selected database, including changes from other devices; the UI rejects a stale Undo request.

## Options & data

On first launch PanAgenda creates these files next to the program:

- `panagenda_config.json`: settings (database path, statuses, chances, sorting, shortcuts, visibility toggles, and authentication settings).
- `panagenda.sqlite3`: the default SQLite data store.

Use Options to provide an absolute database file path on the computer **running PanAgenda**, e.g. `D:/PanData/panagenda.sqlite3` or `/home/merlin/PanData/panagenda.sqlite3`. The parent directory must already exist and be writable by the server process. Selecting a different path opens an existing compatible PanAgenda database or creates a new one. It does not copy/move data. This is a server-side path text field, not a path on a remote phone or browser.

Finished records stay in the same SQLite database, with their completion date and original relationships intact. This keeps historical reports and backups simple; no separate archive database is created.

Use one local filesystem for the SQLite database; avoid a shared SMB/NFS path because SQLite WAL depends on local-file locking. To back up the organizer, stop the application and copy the database and config files to protected storage. Alternatively, use SQLite's online backup API if you must back up while the app is running. Keep the config private: it contains a password hash and session signing secret.

Options also includes configurable keyboard shortcuts for common actions. Browser/OS-reserved shortcuts may be intercepted by the browser. Native date pickers follow the browser's locale; dates are stored in ISO YYYY-MM-DD and rollup display uses DD/MM/YYYY.

## Direct PDF exports

Tools → PDF Export exports the current view: selected node's info (or the visible tree if no selection), Gantt in the chosen range, filtered search results, or weekly schedule. Files are generated in memory on the Python server and downloaded by the browser. Unicode DejaVu Sans is included for multilingual names and notes.

## Future deployment on PanServer via Tailscale

The app is ready for a local/private test deployment, but no existing server configuration is modified by this package. Do not expose an unauthenticated instance to the network. The default loopback binding is intentionally local-only.

1. Extract to a directory owned by a dedicated non-root service account, install dependencies into a virtual environment, and create a login password:

   ```bash
   .venv/bin/python panagenda.py --set-password
   ```

   Run this from the same installation/configuration as the service. The hash is stored in config; the password is not stored in plaintext. The command changes the session secret as well; restart the app to apply it.

2. Start the app with Waitress on loopback, enabling Secure cookies when it is accessed through HTTPS:

   ```bash
   PANAGENDA_SECURE_COOKIE=1 .venv/bin/python panagenda.py --host 127.0.0.1 --port 8008
   ```

3. If Tailscale is installed and connected on the server, check existing Serve routes first using `tailscale serve status`. If HTTPS port 8443 is unused and access policies allow it, publish the app privately from the server:

   ```bash
   tailscale serve --bg --https=8443 8008
   ```

   Follow any Tailscale HTTPS setup prompts. Use the HTTPS address printed by Serve, including the port, on a phone with Tailscale connected to the same tailnet. Do not use Funnel (public exposure). Adjust the Tailscale access policy to restrict access to your devices/account. If the server already uses the port, choose an available HTTPS port instead. This app expects to be mounted at the URL root (not a subpath).

4. Optionally install `deploy/panagenda.service.example` as a systemd service once the service user and folder exist. Edit User/Group and paths for your setup. It uses a dedicated account, local network binding and HTTPS-only secure cookies.

Reference: [Tailscale Serve CLI](https://tailscale.com/docs/reference/tailscale-cli/serve).

## Tests

From the application directory, run:

```bash
python -m unittest discover -s tests -v
```

Tests use temporary databases and cover core hierarchy, deletion, upgrade, completion, favorites, weekly colors, mass changes and Undo. The search toggle logic can also be checked with Node.js: `node --test tests/test_search_toggle.js`.

## App boundaries

This is a single-user personal app. Multiple devices access the same SQLite file via the Python server; updates are fetched after saves & whenever the page is reloaded. Simultaneous editing of the same record is last-save-wins (no real-time collaboration/version merging). No automatic scheduling, separate calendar events, notifications, or online integrations are included in this version.
