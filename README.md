# PanAgenda v3.2 (by G. Tsakalos 2026)

PanAgenda is a personal projects assistant for planning life goals, projects and the relationships between them. It combines a desktop-style interface with a smartphone-friendly browser GUI, using Python, Flask, Waitress, SQLite and a local HTML/CSS/JavaScript front-end.

**1 application = 1 database = 1 codebase**

The same application and data are available on a desktop computer, smartphone or tablet. No separate mobile application, external database, third-party JavaScript CDN or cloud subscription is required.

## Quick start (Windows)

1. Extract/copy the application's files to a writable folder.
2. Install Python 3.10 or later, with Python in PATH if needed.
3. Double-click **Install_Windows.bat** once to install the dependencies into your existing Python installation. No virtual environment is created or activated.
4. Double-click **StartPanAgenda.bat** to start the server and open PanAgenda in your default browser at **http://127.0.0.1:8008**. Keep the command window running; press Ctrl+C to stop the server.

Alternatively, from PowerShell or Command Prompt in the application directory:

```powershell
python -m pip install -r requirements.txt
python panagenda.py --open-browser
```

Omit `--open-browser` to launch only the server.

## Quick start (Linux / Ubuntu)

With Python 3.10+ and the venv package available, extract/copy the application's files, open a terminal in the PanAgenda directory, then run:

```bash
chmod +x install_linux.sh start_linux.sh
./install_linux.sh
./start_linux.sh
```

For a headless server, instead of the desktop launcher:

```bash
.venv/bin/python panagenda.py --host 127.0.0.1 --port 8008
```

If Ubuntu reports that venv is missing, install the distribution's Python venv package (commonly `python3-venv`).

## First use

A fresh installation opens with an empty database, without custom test personal records. Start with **New → Master project**, then create Projects underneath it. An empty Master project or Project is permitted during planning; children can be added whenever needed.

### Basic logic

There are two types of nodes in PanAgenda's organizational method:

- **Master projects:** the main strategic life goals or areas of activity. They are the roots of the organizational tree and have no parent. They are always active and may contain any number of Projects.
- **Projects:** the organized plans, initiatives, actions or smaller tasks that contribute to achieving a Master project or another Project. Each Project has exactly one parent, which may be a Master project or another Project. A Project can contain further Projects at any depth.

There is no separate Work or Task node type (as in previous versions). A small action and a complex multi-level program are represented by the same flexible (multi-level parent-child) Project model.

PanAgenda focuses on macro-level, whole-life planning: identifying what matters, breaking it down into manageable projects, understanding how those projects interact, and monitoring their course over time. It is not designed to replace a daily appointment calendar or an hourly task manager. The independent Week schedule and CalPrint views complement the organizational model without making every everyday activity part of the project hierarchy.

### 1. Tree & Infos

Tree & Infos is the main organizational workspace. On startup, the expandable tree displays the Master projects with their branches collapsed, on desktop and mobile alike.

- Select a Master project or Project to inspect its information.
- Expand or collapse individual branches, or use the tree's expand/collapse-all controls.
- The tree's **New** button creates the same node type as the selected node, under the same parent if applicable. Use the main New menu to choose the required node type explicitly.
- **Edit** unlocks the fields; **Save** commits the changes; **Cancel** discards edits. Navigating away from an unsaved inline edit prompts for a decision. Double-click or right-click a node to open its editor in a popup.
- Drag a Project to a Master project or another Project outside its own subtree to move the complete subtree. Alternatively, use the **Parent** button in the editor. Its searchable single-selection dialog identifies potential parents by name or full hierarchical path. Invalid parents, orphan nodes and hierarchy cycles are rejected.
- The **Child projects** button displays the direct children of the selected node, including a count. Selecting a child opens its information screen (or the editor on a phone).

#### Project properties

| Property | Master project | Project |
| --- | --- | --- |
| Title | Yes | Yes |
| Priority | 0–3 | 0–3 |
| Status | Yes | Yes |
| Chance | — | Yes |
| Initiate / Deadline (official) | Yes | Yes |
| Actual start / end | Child-derived | Own dates or child-derived |
| Active | Always active | Configurable |
| Finished / completion date | — | Yes |
| Notes | Yes | Yes |
| Parent | — | Exactly one |
| Child projects | Yes | Yes |
| Predecessors / Successors | — | Yes |
| Relatives | — | Yes |

Priority 0 is highest and priority 3 is lowest. The default Status values are Planning, Waiting/Hold and Ongoing; the default Chance choices are None (empty), v-area and S out. Customize the Status and Chance lists through Options.

The desktop editor places compact project fields, relation buttons and action buttons on the left and Notes on the right. The responsive mobile editor stacks these elements into a touch-friendly form with the main actions accessible at the bottom.

All official project dates can be entered directly as DD/MM/YYYY or chosen through the adjacent calendar button. Actual dates are calculated automatically and are not independently editable.

#### Activity & completion

- **Active:** inactive Projects and the descendants of inactive Projects are hidden by default. Use **Show inactive** to inspect them. Inactivity does not remove a record or exclude its dates from timeline calculations.
- **Finished:** checking Finished records a completion date and hides the Project from normal Tree, Gantt and Search views. Use **Show finished** to display completed Projects.
- Finishing a Project with unfinished descendants requires confirmation to finish those descendants as well. A finished ancestor must be reopened before reopening a descendant that would otherwise violate the completion rules.
- Status, Active and Finished are separate properties. Master projects are never marked Finished and are always Active.

#### Project relationships

PanAgenda supports five distinct types of connection:

| Relation | Meaning | Direction / cardinality |
| --- | --- | --- |
| Parent | The node immediately above a Project in the hierarchy. | Exactly one parent per Project. |
| Child | A Project immediately below a Master project or Project. | Zero or more. |
| Predecessor | A Project that precedes the selected Project in a planning sequence. | Zero or more; directed. |
| Successor | A Project that follows the selected Project in a planning sequence. | Zero or more; directed. |
| Relative | An explicitly chosen association with another Project, without implying hierarchy or scheduling order. | Zero or more; reciprocal, direct only. |

Use the **Predecessors**, **Successors** and **Relatives** buttons to open searchable multi-selection dialogs. Select the required Projects and save the record to commit its properties and relationship changes together.

Dependency connections may cross branches and hierarchy levels, but cannot include Master projects, self-dependencies or directed cycles. Relative connections may also cross branches and hierarchy levels; they are independent of dependency connections and must not reference the same Project or a Master project.

**Relatives are reciprocal, but not transitive.** If Project A is linked to B and C, both B and C show A as a relative. B and C are not linked to each other unless that relationship is explicitly created. Each pair is stored once and deleting it from either endpoint removes the same link for both.

Relative connections do not change dates, priority, status, hierarchy, descendant counts or Gantt dependencies. Predecessor and successor relations describe planning sequences; they do not automatically reschedule Projects.

#### MMap (focused relationship map)

MMap visualizes the direct connections around the currently selected node. The selected node is at the center, with:

- Parent above.
- Predecessors to the left.
- Successors to the right.
- Relatives below-left.
- Child projects below-right.

Parent/child and predecessor/successor connections use **solid directional arrows**; relative connections are displayed as **dashed, undirected lines**.

Click a connected node to open its own MMap. Click or right-click a connection (tap on mobile) to manage it. Dependency and relative links can be removed. A parent connection must be changed to another valid parent rather than simply removed, because a Project cannot become an orphan.

MMap shows the selected node's direct connections. Eagle view provides a broader, system-wide view of the project hierarchy.

### 2. Tree & Gantt

The expandable tree and timeline are aligned row by row. Collapsing a Project hides its descendant rows in both panes.

- **Life:** a multi-year macro timeline with monthly divisions. The initial Life range covers the dated visible nodes and the current year, or defaults to the current year plus four years when no dates are available.
- **Month:** daily divisions with month navigation and Today controls. Browse horizontally or set a custom date range.
- **From / To / Apply:** set a custom visible range. Life supports up to 100 years; Month supports up to two years.
- Solid bars represent official planning dates where available, with calculated Actual dates used for missing boundaries. Master projects are navy and Projects are blue. A dashed outline displays the Actual timeline when it differs from the planning bar. A single-date bar occupies one day. Undated nodes remain in the tree without a bar.
- Dependency arrows connect from the end of the predecessor's planning bar to the start of the successor's planning bar. Forward gaps and overlapping/backward dates use appropriate orthogonal routes so the connection targets the correct bar endpoints.
- Relative links are not Gantt dependencies and are not drawn as scheduling arrows.
- Click a bar to open the node editor. PDF Export uses the selected range, visible rows, planning bars and dependency connections.

#### Timeline calculations

Official Initiate and Deadline dates are stored independently for both node types.

- For a Project without children, Actual start and end are its own official dates.
- For a Project with children, Actual start is the earliest available Actual start among its direct children and Actual end is the latest available Actual end. Each child may itself contain descendants, so these calculations propagate through the entire tree.
- The same child-derived calculation applies to Master projects. An empty Master project, or a parent whose descendants have no dates, has no child-derived Actual dates.
- A parent's own official dates never feed into its child-derived Actual dates. They express its independent planned time frame.
- Missing start and end boundaries are handled independently. Inactive and finished children still contribute to the calculations; records in Trash do not.

For example, a parent with official dates 16/12/2026–24/12/2026 and a leaf child dated 31/12/2026–10/01/2027 has an Actual timeline of 31/12/2026–10/01/2027. Its original official dates remain unchanged.

Dates are inclusive calendar days. Actual timelines are recalculated after edits, reparenting, deletion and restoration. Search can internally fall back to official boundaries when Actual boundaries are missing; there is no separate editable Effective date property.

### 3. Search

Global search matches titles, full parent paths and Notes. Filters include overlapping From/To dates, node type (Nodes show), Status, Priority, Chance, Active and Finished. The **Week** and **Month** shortcuts select the respective current calendar date ranges.

- **Tree waterfall** is the default search view. It shows matching Master projects and Projects with hierarchical indentation. Ancestors included purely to establish context are marked Context and are excluded from matching-record counts, Mass changes and PDF results. The Parent column is not needed in this view.
- **Projects only** is a toggle. Activate it to display a flat list of matching Projects at any hierarchy depth, including the Parent column; turn it off to return to the waterfall. Other search filters remain applied. A specific node-type filter also uses a flat list.
- Name, Parent (where available), Priority and Status column headers toggle ascending/descending sorting locally. The waterfall retains the hierarchy, while flat lists can be sorted directly.
- Open selects the record in Tree & Infos and expands its ancestor path; mobile result cards open the Project editor.
- Reset clears the criteria. PDF Export downloads the matching search records.

#### Favorite searches

Use **Save favorite** to store frequently used searches with a descriptive name. The saved criteria include the view mode and filters. Choose a favorite from the Favorite searches list to run it.

Favorites automatically refresh from the shared database when entering Search and every three seconds while an active saved search is displayed. Edits saved through the application immediately update the search results. The automatic refresh does not overwrite unsaved search inputs or interrupt an open dialog, and pauses when the browser page is hidden.

Use **Tools → Search favorites manage…** to edit or delete saved searches. Status-based favorites are useful for maintaining a live list of focused or ongoing Projects.

#### Mass changes

Select **Mass changes** in the search results, check the records to update, choose the properties and confirm the operation.

Supported changes include Status, Priority, Chance, Active, Finished and Initiate/Deadline dates. Chance, Active and Finished changes apply only to Projects. Unselected properties remain unchanged; an explicitly selected date change with an empty date clears that boundary.

Only actual search matches are eligible, not ancestors marked Context. The operation is executed as a single transaction and can be reversed with one Undo step.

#### Global sorting

**Tools → Sort…** applies up to three shared sorting levels to Tree & Infos, Tree & Gantt, Eagle view and Search. The default is Priority (0–3), then Name.

Available properties are Priority, Name, Parent, Childs' load, Status, Initiate, Deadline, Node type, Active, Finished, Chance and Finished date. Each level can be ascending or descending.

- **Parent:** sorts by the containing Master project's priority, then its name.
- **Childs' load:** compares the number of priority-0 descendants first and priority-1 descendants second within the owning Master project. All hierarchy depths are included, including inactive and finished records but excluding Trash. Ascending orders heavier loads first; descending reverses that order.
- Search column-header sorting temporarily overrides the global search ordering. The local Parent column uses the record's parent path.

### 4. Eagle view

Eagle view is the overall visual map of the organization. Master projects and their descendants appear from left to right, with each column representing a hierarchy depth. Solid gray lines represent parent/child hierarchy; dashed purple arrows represent predecessor/successor dependencies whose endpoints are visible.

The map uses the shared Active/Finished visibility filters but is independent of the collapsed or expanded state of the tree. Direct relative connections can be inspected separately in MMap.

- **Depth:** All levels displays the complete visible map. Level 0 displays Master projects only; Through level 1 adds their direct Projects; Through level 2 adds grandchildren, and so on. The depth selection is a hierarchy ceiling, not a priority setting.
- **Priority:** select All priorities or priority 0–3. The map shows matching nodes within the chosen depth and retains their full ancestor paths to Master projects, even if those ancestors have a different priority. Ancestors included for context are marked separately.
- Depth and Priority can be applied together.
- **Fit** brings the visible map into the viewport. **Zoom in / Zoom out** provide a 5–250% range with a live zoom percentage. Drag empty canvas space on desktop or scroll/pan on touch devices.
- Click a node to open its editor.
- **SVG** downloads the currently displayed diagram in a resolution-independent vector format.

### 5. Week schedule

The Week schedule is a Monday–Sunday matrix for planning a recurring weekly program. It is independent of the other PanAgenda elements and is not tied to calendar dates or Project nodes.

| Period | Time |
| --- | --- |
| Morning | 07:00–14:00 |
| Noon | 14:00–17:00 |
| Afternoon | 17:00–20:00 |
| Night | 20:00–24:00 |

Click a cell to create an item, or use **New → WeekSched item**. Choose its weekday, title, start/end times, Notes and color. The color helps to visually group related activities.

Items are positioned vertically according to their exact time within each period. A 19:00–20:00 activity, for example, occupies the bottom third of Afternoon. Items spanning multiple periods appear in each intersected cell. Overlapping items are displayed in side-by-side lanes. Times are entered as HH:MM; 24:00 is accepted as an end time.

Click a card to edit it or right-click for Edit/Delete. Week items can be exported to PDF, moved to Trash, restored and managed through Undo.

### 6. CalPrint

CalPrint creates an independent Greek calendar for viewing and printing, without importing Project information, Week schedule items or other personal appointments.

1. Select the **From** and **To** months using the text fields or the month picker where supported by the browser.
2. Enter months as YYYY-M or YYYY-MM; for example, both `2027-2` and `2027-02` mean February 2027. Valid entries normalize to YYYY-MM.
3. Click **Display** to preview the inclusive month range.
4. Select **PDF A4** to download a printable landscape A4 calendar.

Ranges can cross calendar years, cover up to 120 months in total and use years 1900–2199. Up to 12 months are arranged on each A4 page; longer ranges automatically continue on additional pages.

The calendar includes Monday-first weeks, Greek month and weekday labels, Sundays, Greek national holidays and customary/special holiday dates with separate visual indicators. Orthodox Easter and related dates are computed offline, including Clean Monday, Good Friday, Easter Sunday, Easter Monday and Holy Spirit Monday.

CalPrint distinguishes the holiday categories; it does not claim that every employer closes on all listed dates. May Day is shown on its nominal date (1 May): official decisions may transfer the observance and are not retrieved automatically. Local or employer-specific holidays are not included.

Calendar references: [Greek Ministry of Labour](https://ypergasias.gov.gr/ergasiakes-scheseis/atomikes-ergasiakes-sxeseis/chronika-oria-ergasias/) and [KEPEA/GSEE customary holidays](https://www.kepea.gr/kat-ethimon-argies).

### Smartphone & tablet interface

PanAgenda uses a responsive browser interface. A small or touch-first screen automatically receives the mobile layout while accessing the same server, login, configuration and SQLite database as the desktop GUI.

The bottom navigation gives quick access to:

| Button | Function |
| --- | --- |
| Search | Search Projects, run favorites, edit records and apply filters. |
| Organizer | Tree & Infos, with the expandable project hierarchy. |
| New project | Create a Project using the searchable Parent selector. |
| Week | View and manage the independent weekly program. |

The **More** menu provides New master project, Gantt, Eagle view, Week schedule, CalPrint, favorites management, Undo, Sort, PDF Export, Trash, Options and About.

Search result cards and full-screen editor dialogs are adapted for touch. Extra search filters can be expanded or collapsed. Select a child Project to open its information/editor directly; use the **Parent** button to reassign it without drag-and-drop. Relation selection dialogs support searching by project name or path.

The refresh controls fetch changes made on another device. All saved changes use the same underlying database, without exporting or synchronizing a separate mobile copy. An already-open browser may need refreshing to show changes from another device; an active favorite search refreshes automatically.

### Deletion & Trash

Deletion requires a second confirmation. If the selected node has direct children, choose among:

- **Delete child subtree too:** move the selected node and all its descendants to Trash.
- **Create vertical chain:** promote the children to the deleted node's parent, when the hierarchy permits it.
- **Reassign children:** select a replacement parent outside the deleted subtree.

For predecessor/successor connections, choose either **Remove connections only** (disconnect the deleted node) or **Create horizontal chain** (bridge live predecessors to live successors through deleted nodes). An invalid bridge or hierarchy change is rejected atomically.

Direct relative links are never bridged or propagated. A relative link is hidden while either of its endpoints is in Trash, becomes visible again when both endpoints are restored, and is removed permanently if either Project is permanently deleted.

**Tools → Trash…** displays deleted nodes and Week items. Restore one record at a time; a Project needs its existing parent or a valid replacement parent. Original dependency links are restored when both endpoints are live and the relation remains valid. Restoration does not automatically undo previously created horizontal bridges or relocate promoted children.

**Empty Trash** permanently deletes all remaining Trash records after two confirmations and clears the Undo history.

### Undo

**Tools → Undo** or Ctrl+Z reverses the latest saved database change, including creation, edits, reparenting, deletion, restoration, dependency and relative changes, Week items, favorites and Mass changes.

Up to 100 Undo steps are persisted in the active SQLite database across application restarts. Undo is global to that database, including changes made from other devices; stale Undo requests are rejected. In editable text fields Ctrl+Z preserves normal text-editing behavior.

Options/configuration changes and Empty Trash are not undoable. Undo is not a substitute for regular database backups.

## Options & data

On first launch PanAgenda creates the following files next to the program:

- `panagenda_config.json`: settings, database path, Status and Chance lists, sorting, shortcuts, visibility filters, password hash and session signing secret.
- `panagenda.sqlite3`: the default SQLite data store.

**Options** allows the user to select the database file by its absolute path on the computer **running PanAgenda**, customize Status and Chance values, and configure keyboard shortcuts. For example, use `D:/PanData/panagenda.sqlite3` on a Windows host or `/home/merlin/PanData/panagenda.sqlite3` on a Linux host.

The database directory must already exist and be writable by the server process. Selecting a different path opens an existing compatible database or creates a new file. It does not move or copy the existing data. The path is not a path on a remotely connected smartphone or browser.

### Default keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New Master project | Alt+Shift+T |
| New Project | Alt+Shift+P |
| Search | Alt+Shift+F |
| Tree & Gantt | Alt+Shift+G |
| Eagle view | Alt+Shift+E |
| Week schedule | Alt+Shift+S |
| Undo | Ctrl+Z |

Change the configurable view/creation shortcuts in Options. Browser or operating system shortcuts may be intercepted before reaching the application.

### Dates, storage & backups

Project date fields display DD/MM/YYYY independently of the browser locale (native calendar popovers may follow the browser language). Dates are validated and stored internally in ISO YYYY-MM-DD format. CalPrint uses month-based input as described in its own section.

Finished records remain in the same SQLite database with their completion dates, original relationships and other stored properties. No separate archive database is created.

Use a filesystem local to the server for SQLite. Avoid accessing the database directly through shared SMB/NFS paths, because SQLite WAL depends on local file locking. Clients should connect to the Python web server rather than directly opening the database.

To back up PanAgenda, stop the application and copy the database and configuration to protected storage. Alternatively, use SQLite's online backup API for a consistent backup while the app is running. Keep the configuration private because it contains the password hash and session signing secret.

### Database compatibility

PanAgenda uses SQLite schema 5. Existing compatible schema-4 databases are upgraded in place by adding the direct-relative table and index, retaining their projects, relations, preferences, favorites, Week items and Undo history. The Waiting and Hold status values are normalized to Waiting/Hold where necessary, including saved status filters and Undo records.

Older, incompatible database schemas are rejected without conversion; they must not be overwritten. Fresh installations initialize a compatible database automatically.

Before updating an existing installation, stop the application, make a backup of the database and configuration, replace only the application files and restart. Keep the existing database path and configuration. If returning to an older application that cannot open schema 5, use the pre-update backup.

## Direct PDF & SVG exports

PanAgenda supports downloadable reports, generated from the current view and user selections.

| View | Export |
| --- | --- |
| Tree & Infos | PDF of the selected node's information (or visible tree if no node is selected). |
| Tree & Gantt | PDF of the visible Gantt rows and selected timeline range. |
| Search | PDF of the actual matching search results. |
| Eagle view | SVG of the displayed, filtered map (via the Eagle toolbar). |
| Week schedule | PDF of the recurring weekly program. |
| CalPrint | Landscape A4 PDF of the selected Greek calendar months. |

Use **Tools → PDF Export**, or the corresponding dedicated export button. PDF files are generated in memory on the Python server and downloaded by the browser. The included Unicode DejaVu Sans font supports multilingual names and Notes.

## Deployment on a Server via Tailscale

PanAgenda supports a private server deployment in which desktop, smartphone and tablet browsers access the same web service. The package does not modify existing server, Docker, firewall or Tailscale settings. Do not expose an unauthenticated instance to the network.

### Existing Server installation

For the configured Docker deployment, stop the `panagenda` container and back up the existing database and configuration before replacing the application files in the mounted application directory (for the existing setup, `/opt/panagenda`). Copy the contents of the application folder, not a nested version folder.

Keep the existing `/data/panagenda.sqlite3` database mapping, host data directory, `panagenda_config.json`, container port mapping and Tailscale Serve route. Restart the container and verify the desktop and mobile login, project records and favorites. No new runtime dependencies are required for an installation that already satisfies the included requirements file.

### Example standalone installation

For a fresh, private server installation without Docker:

1. Extract into a directory owned by a dedicated non-root service account and install the dependencies into a virtual environment. Set a login password (at least 10 characters):

   ```bash
   .venv/bin/python panagenda.py --set-password
   ```

   Use the same configuration as the service. The password is stored as a hash, not plaintext. Changing the password also changes the session secret; restart the service to apply the change.

2. Start the Waitress server on loopback with Secure cookies when accessed exclusively over HTTPS:

   ```bash
   PANAGENDA_SECURE_COOKIE=1 .venv/bin/python panagenda.py --host 127.0.0.1 --port 8008
   ```

   The default loopback binding is local-only. The `--config` argument can select an alternative configuration file when required. Non-loopback binding requires a password.

3. With Tailscale installed and connected on the server, check the existing private Serve routes using `tailscale serve status`. If HTTPS port 8443 is unused and your access policies allow it, an example private Serve route is:

   ```bash
   tailscale serve --bg --https=8443 8008
   ```

   Follow the Tailscale HTTPS setup prompts and use the HTTPS address it prints on devices connected to the same tailnet. Do not use Funnel or public port forwarding. Restrict access through Tailscale policies and use an available port. PanAgenda expects to be mounted at the URL root rather than a subpath.

   In this example, direct access via the server's ordinary LAN IP is intentionally not enabled. If needed, use an appropriately configured private HTTPS reverse proxy and firewall rules rather than removing the protections.

## App boundaries

PanAgenda is deliberately single-user personal organizer, not a multi-user collaboration or automatic scheduling system. This is because user must focus on his projects & their implementation (not getting abstracted by daily-life low tasks). Multiple devices access one server-side SQLite database. Concurrent changes to the same record are not automatically merged; edits can overwrite one another and normal refreshes or the active-favorite refresh retrieve saved changes.

The application does not automatically reschedule Projects, synchronize external calendars or accounts, send notifications, or rely on public cloud services. Relatives express direct associations, not dependency chains. Very large, interconnected maps can become visually dense; use Eagle view's depth and priority filters, zoom and pan to examine specific parts of the organization.
