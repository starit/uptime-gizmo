# View All Monitors in One Place

_The full inventory first shipped in 3.0.0-beta.5. This guide shows the
current dashboard and inventory with sample data._

To find a failing check, select **Down** in the dashboard overview. This opens
**Monitors** with the status filter applied. To keep the dashboard in view
while you investigate, use its monitor list instead.

## Filter from the dashboard

On a wide screen, select the funnel beside **Search** in the left sidebar.
Open **Status** to choose a health state or to show only **Running** or
**Paused** monitors. Open **Tags** to narrow the results by service, team,
or environment.

In this example, scrolling to the last tag and choosing **Checkout** leaves
two matches. You can keep scrolling inside the menu even when the list has
only one match or none. Long tag names wrap inside the menu.

![Dashboard sidebar with the Tags menu scrolled to Checkout and two matching monitors](images/monitor-inventory/04-sidebar-tags.jpg)

Select a checked option again to remove it. Press **Esc** or click outside
the menu to close it. Closing the filter controls keeps your selections.
The number beside the funnel shows how many filters are active.

On a tablet, use the **Monitors** button above **Monitor overview** to open
the same controls in a dialog. The **Monitors** link in the top navigation
opens the full inventory.

![Tablet dashboard in dark mode with the Monitors dialog filtered to two down checks](images/monitor-inventory/06-tablet-picker.jpg)

## Search the full inventory

Choose **View all** in the sidebar or **Monitors** in the top navigation.
On a phone, tap **List** in the bottom navigation.

The sidebar search matches monitor names, tag names, and tag values. In the
full inventory you can also search for a target or type, such as a hostname,
contract address, or model. Use **All types** to limit the results to one
monitor type. The number beside each type shows how many checks use it.

![List view with monitor names, targets, tags, statuses, heartbeat history, uptime, last checks and intervals](images/monitor-inventory/01-list-view.jpg)

An HTTP check shows its URL, a TCP check shows `host:port`, and a group
shows its child count. Displayed targets omit URL credentials, common secret
query parameters, and credentials in supported database connection strings.
Review hostnames and tags before sharing screenshots.

Choose multiple tags to match **any** of them. Combine **Tags** with
**Status** to require both filters. For example, choosing **Production**
and **Down** in the sample inventory leaves only **Checkout API**.
Use **Clear current filters** (×) to start over.

## Compare monitors

On desktop, **List** lets you sort by status, name, uptime, last check, or
interval. **Grid** fits more monitors on screen. **Cards** keeps each
monitor’s heartbeat, uptime, last check, and interval together.

![Cards view with Comfortable density and heartbeat history enabled](images/monitor-inventory/02-cards-view.jpg)

**Grid** and **Cards** each remember their own **Comfortable** or **Dense**
setting in this browser. Use **Show history** to hide or restore heartbeat
bars when enabled under **Settings → Appearance**.

Expand a group to see its members. When a filter matches a child, its
parent path helps distinguish it from checks with similar names. To pause,
resume, or delete several monitors, select their checkboxes and open
**Actions**.

## Filter on a phone

Tap **List**, then tap **Filters** beside the search field to reveal
**Status**, **Tags**, and **All types**. Search stays visible when you
collapse the controls.

<img src="images/monitor-inventory/03-mobile-list.jpg" width="320" alt="Phone list with Filters expanded and the three filter controls below Search." />

Choose **Status → Down**. The heading now shows **2 of 11** monitors.
**Filters (1)** counts the active filter. Scroll inside the menu to reach
the remaining choices when space is tight, including in landscape.

<img src="images/monitor-inventory/05-mobile-status.jpg" width="320" alt="Open Status menu with Down checked, two matching monitors, and Running and Paused at the bottom." />

Tap outside the menu to close it, then tap a monitor name to open its details.

For design background, see the [monitor inventory plan](../plans/monitor-inventory.md).
