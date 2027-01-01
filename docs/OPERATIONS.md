# TwinSpace operations guide

[Open the public studio](https://twinspace-studio.ornatemerit16.chatgpt.site) and select **Northline Works → Operations** to try a sample factory register. The assets, work orders and dates in this sample are illustrative. Resetting the example discards local sample edits.

## Choose where to run

| Capability | Public studio | Self-hosted server |
| --- | --- | --- |
| Reconstruction | Local browser worker | CPU worker on your server |
| Projects and photos | Current browser profile | Server volume, private by default |
| Equipment, measurements, maintenance and reports | Yes | Yes |
| Readings | Manual | Manual and authenticated device submissions |
| Team roles and activity | No | Existing accounts on the same installation |
| Portable project file | Export and restore | Owners can export to the browser edition |

A building model represents a capture at a moment in time. Photos cannot establish equipment state, recover hidden systems or verify that a job was completed. The studio records what a user enters or a connected device submits. It has no machinery control path.

## Capture, check and measure

1. Capture 12–40 consecutive, overlapping photos of a connected area. Walk around features and include one or more reliable dimensions measured on site. Review flagged thumbnails for exposure, low contrast or soft detail. These checks sample the displayed photos and can miss problems or flag an intentional exposure.
2. Open **Operations → Scan quality**. Look for unaligned photo numbers, the average projection error and the top-down camera map. Select a camera to inspect its viewpoint. The largest gap is the widest spacing of camera bearings around the model center. It is most useful on exterior orbits. Interior layouts may legitimately have large gaps. Projection error in pixels has no direct conversion to a distance on site.
3. Choose **Set model scale**. Pick the endpoints of a long, measured span and enter its length in metres or feet. A longer baseline usually reduces the effect of picking uncertainty. Use **M** for additional spans, then **Compare with a known site length** to record checks without changing the scale.
4. With at least two saved reference lengths, use **Scan quality → Preview least-squares fit**. The proposal minimizes the sum of squared differences in metres. For model lengths `d` and observed site lengths `L`, the scale is `sum(d × L) / sum(d²)`. Longer spans affect the result more. Review the changes and root mean square error, then choose **Apply fit** or **Keep current scale**. A single scale factor cannot repair local distortion. Check a separate span that was excluded from the fit.
5. Press **A** for an area. Pick 3–64 corners in order, press Backspace to undo, then Enter to finish. The reported area is projected onto the polygon plane. Perimeter follows the 3D edges. Uneven corners produce a warning. Split bent surfaces into separate measurements.

Uncalibrated area and length values are relative. A changed scale updates all displayed dimensions and calibrated exports. Deleting a reference preserves the last scale. If alignment or coverage is poor, rebuild from additional photos. The new project uses a new coordinate frame. Existing annotations stay on the original to avoid silently moving them to an incorrect surface.

## Register assets and schedule work

- Select **Operations → Assets → Add asset**, then pick a 3D location. Give the pin a name and a unique tag such as `AHU-02`. Choose a system and criticality, then enter a zone and responsible person or team. Tags are case-insensitive within the twin. An existing pin can also be registered as an asset.
- Filter by system or search tag, name, zone, owner and notes. Use the crosshair to locate an item in the model. **Open work** includes both open and in-progress records. **Overdue** uses the viewer’s local calendar date and excludes completed work.
- Add a work order from the asset row or **Work orders**. Choose an assignee, priority, due date and optional repeat interval of 1–3,650 days. Assignees are text labels. Saving does not send a message or grant access.
- Choose **Start** when work begins. To finish, choose **Close order**, select the outcome, add a completion note and confirm. A repeating task creates a new open record due the specified number of calendar days after completion. For outstanding issues, use the linked corrective order described below.
- Closed records cannot be edited in place. The project owner can permanently delete the entire asset and its work records or delete the project. Export records before retiring assets. Each project holds up to 250 annotations and 500 work orders, with a maximum of 250 orders per asset.

## Bring in a spreadsheet

Try [the Northline practice CSV](northline-equipment.csv) on **Northline Works**. In **Operations → Assets → Import**, choose the file. On a fresh example, the preview shows one update and two new tags. Select **Place 2 in 3D**. Pick a surface for each new item, then choose **Review**. Use **Undo position** for a misplaced point. Inspect the proposed values. **Apply changes** saves the whole batch at once. Cancel to discard it.

For a live project, back up your twin and download its current asset CSV first. Only use coordinates from that same reconstruction. The location of an existing tag stays fixed. Importing a register never removes tags omitted from the sheet. It leaves readings, orders and calibrated distances intact.

| Column | Interpretation |
| --- | --- |
| Tag | Required. Unique within the file, matched ignoring case. Start with a letter or digit. Up to 40 letters, digits, dots, dashes, underscores and slashes. |
| Asset | Name, required for new tags, up to 80 characters. |
| System | Mechanical, Electrical, HVAC, Plumbing, Structure, Fire safety, Controls or Other. Omit this column to default new tags to Mechanical. |
| Zone, Responsible | Optional text, up to 80 characters per field. |
| Criticality | Low, normal, high or critical. Defaults to normal on new tags if omitted. |
| Next due | Derived from work orders and ignored on import. |
| Model XYZ | Three original Y-up model coordinates separated by a slash, such as 1.2 / 0.8 / -0.4. Leave blank for surface picking. Existing tags keep their full precision. |
| Notes | Up to 1,500 characters. Quote commas and line breaks. Double any quotation marks inside a quoted field. |

Use comma-delimited UTF-8 with one header row, at most 250 data rows and up to 2 MiB. Existing values survive when you **omit a column**. Blank cells in Zone, Responsible and Notes clear those fields. The importer rejects unrecognized columns, ambiguous tags, invalid values and changes that exceed the 250-annotation project limit. Download the issue list to locate invalid lines. Review again if another person has saved the project in the meantime.

## Run a field inspection

1. Open **Operations → Work orders**. Add up to 12 checklist items or choose the asset system’s template. Adapt each prompt to your approved procedures. Use qualified personnel and approved access methods. The templates cover visible observations only.
2. Record **Pass**, **Fail** or **N/A** for each item. Save partial work to return to it. Each finding can have a note up to 240 characters. Use **With checklist** or **Failed checks** to find saved entries.
3. Complete every item before closing. For each failure, describe the finding. The order must close as **Follow-up needed**. A recurring inspection starts with the same prompts and empty findings. Its next due date counts from completion.
4. Reopen the completed record, choose **Create corrective order**, check assignment and due date, then save. Only one direct corrective order can follow each finding record. If the repair also needs follow-up, continue the chain from that order. A repeat inspection and corrective work are independent.
5. In **Reports**, download **Inspection checklist** for per-item CSV records or print the site report. **Maintenance calendar** produces a one-time ICS file of open due dates in the local calendar. Reimporting can duplicate entries in some calendars. Completed work, future occurrences and automatic reminders are excluded.

An inspection record is a site note. Continue to use the site’s required permits, certifications, escalation channels and independent checks.

## Monitor readings

Use **P** to place a sensor pin on your own project. Optionally register it as an asset. Enter a unit, low and high thresholds and an optional number of minutes after which the latest reading is stale. Zero disables the freshness check. A value equal to either threshold is in range. A pin without readings shows **No reading**.

Open **Operations → Sensors** to see the latest timestamp, value, recent trend and alerts. A stale reading can also be outside the permitted range. These are in-app indicators. There are no background alarms or automatic shutdowns. [Device setup and API](SENSORS.md) explains server enrollment, rotation and revocation.

## Exchange data

| Action | Output and units |
| --- | --- |
| **Export → 3D model** | Textured GLB with annotation and work metadata in node extras. Metres after calibration, otherwise relative. |
| **Export → BIM reference** | IFC4 STEP with an open triangulated reference mesh, asset proxies, annotations and linked maintenance tasks. Requires calibration. Local Z-up metres. |
| **Export → Point cloud** | Colored binary PLY in the same Y-up frame as the model. |
| **Export → Project data** | JSON with original Y-up model coordinates, scale, cameras, measurements, notes, assets and orders. |
| **Operations → Reports → CAD annotations** | ASCII DXF with points, text, lines and closed 3D polylines. Separate layers for assets, sensors, notes, dimensions, areas and labels. |
| **Operations → Reports → Inspection report** | Self-contained HTML with site information, scan checks, equipment register, maintenance, sensor summary, measurements and notes. Open locally to print or save as PDF. |
| **Operations → Reports → CSV** | Full project tables, independent of the current filters. Includes an option to export the retained reading history in UTC. |

IFC and DXF use local axes `(x, −z, y)` and the scale in metres per model unit, including when the viewer displays feet. Before calibration, DXF uses unitless coordinates. Check the importing application’s unit setting. No georeferencing or survey control is implied. The IFC model represents one measured surface and separately located references. It does not classify walls, structural systems or hidden services. Work orders become IfcTask records associated with the asset. Dates, completion details, corrective order references and numbered inspection items are property values. IFC omits photo textures. Use the GLB for visual review.

Photos, textures, labels, assignee names and notes can reveal sensitive operational details. Review the selected output before sharing. Spreadsheet exports quote text and prefix potentially active formula text with an apostrophe.

## Back up a project

1. On a completed project that you own, choose **Export → Project backup → Download backup**. Samples use the built-in reset workflow.
2. Store the `.twinspace` file securely. It is **unencrypted** and contains normalized source photos, GLB, PLY, camera results, measurements, asset records, work history and up to 1,000 readings per sensor. Account credentials, team permissions, activity events and device keys are excluded.
3. In the public studio, open **On this device → Restore a backup**, or drop a single backup on the workspace. Choose **Restore copy**. Restoration checks the file and creates a separate project without running reconstruction. The source remains unchanged. Imported sensor histories have no live connections.
4. Open the restored project and check the photos, records and dimensions before clearing any original data. Keep an independent backup outside browser storage.

Read backups only from trusted sources. SHA-256 checks detect file corruption, without authenticating the sender. This version accepts TwinSpace-generated geometry, up to 80 images and archives up to 768 MiB subject to available memory and browser storage. Use HTTPS or localhost. Back up the entire server volume separately for disaster recovery.

## Share on a self-hosted installation

Both parties need accounts on the same installation. From a completed project, open **Operations → Team & activity**, enter the exact existing username and select the least privileged role that meets the need. Refresh the receiving workspace after access changes.

| Permission | Viewer | Editor | Owner |
| --- | --- | --- | --- |
| See project, source photos, files, team, activity and sensor history | Yes | Yes | Yes |
| Export geometry, tables and reports | Yes | Yes | Yes |
| Edit annotations, scale, equipment, work orders and manual readings | No | Yes | Yes |
| Remove an asset with work records or remove a connected sensor | No | No | Yes |
| Manage membership, rotate write keys, rebuild or delete | No | No | Yes |

The API checks membership on each request. Revoking membership prevents future requests. It cannot retrieve previously downloaded files or erase copies already displayed. Concurrent edits use project revisions. If someone else saves first, reopen the project to review their changes before reapplying yours.

The activity list retains the latest 500 recorded project events. Device data is retained separately. The list is a working history and can be removed with the project. For a regulated installation, maintain appropriate external audit, retention and safety systems.

## Review a portfolio

Use **Open portfolio** next to **My twins**. The default scope contains completed projects in the current workspace. If there are no completed projects, the portfolio opens the separate sample workspace. Records from an active build stay out until reconstruction finishes.

- **Open work** is sorted by due date, then priority. Filter by site, assignee, priority and local date. **Today** includes the current day. **Next 7 days** starts tomorrow. Select a count in **Workload by assignee** to review that group across the selected sites. This counts orders. It does not estimate labor hours.
- **Overdue** includes open orders due before today. **Unassigned fixes** lists completed orders needing follow-up without a corrective order. Select one to review its resolution and create the next order.
- **Assets** searches tags, names, zones, systems and responsible people across sites. Select a record to open the register on that twin. The server enforces the same project role on edits from this view.
- **Export CSV** and **Calendar · ICS** include all records matching the current portfolio filters. The per-project reports include all records on that twin. Keep these files private when they contain facility details.
- **Capture review** covers all completed twins in the chosen workspace, independent of work filters. Select a site for its scan-quality review. The exported CSV includes the site revision, number of source and aligned photos, reference error in metres and scale. Review distances against independent field measurements.

For a server project, **Team & activity** shows the latest 500 retained events. Search by actor or summary and filter by category or inclusive local dates. **Export activity** writes only matching records with UTC timestamps. The log is a bounded operational history. Use separate controlled records for statutory audits.

## Repeat a visual walkthrough

Choose **Layers → Saved views** or press **V**. To try the built-in route, open a fresh Northline Works sample and choose **Visitor entrance**. Use the previous and next buttons or the bracket keys. Select the current stop name to return to the saved angle after panning. Escape ends the walkthrough. Return to Saved views to choose another route position.

Set up to 24 stops per project. Frame a point of interest, set a section cut and choose visible layers. Open Saved views, enter a unique name and save. Use a view’s menu to reorder it, rename it, replace its camera and display settings, or delete it. These operations leave measurements, assets and inspection history intact. Viewers can follow a route. Editors and owners can change it.

- A copied link contains project and view identifiers. On the self-hosted server, grant project access separately. The public studio and samples keep records in the current browser profile. For another browser, transfer the project backup and create a fresh bookmark in the restored copy.
- **Reports → Inspection route** exports the stop sequence, layer and section settings and Y-up camera coordinates. The printable report lists the stops. Portable files and project metadata retain the complete camera state.
- Narrow displays expand the field of view to fit the saved framing. Walkthroughs show recorded model geometry. Confirm locations and hazards on site before planning access.
