# 0064. Every role starts on the first page of its own menu

- Status: accepted (the owner, 2026-12-03, on F13b's recommendation 3)
- Date: 2026-12-03
- Session: F13c
- Extends: ADR 0030 (two documents), F1's role-aware routing (BUILD_PROMPT F1)

## Context

The back office's start page, `/`, was the dashboard for every signed-in person. Its figures need `rpt.dashboard.owner`, which only the Owner holds, so every other role met "The dashboard is for the owner" as the first thing after signing in, every day. The owner decided: after sign-in every role lands on its own first useful page, never on that refusal. The Cashier lands on the till's sale screen, the Driver on today's run, every other role on the first page of its own menu, and the Owner keeps the dashboard.

F1's rule still holds: a page a person may not open shows the permission-denied state on its own address, never a silent redirect. This decision is about where a person starts, not about refusing a page.

## Options considered

1. **A start path per role name** (Cashier to `/pos`, Driver to `/driver`, and so on). Roles are data the business can change; a renamed or new role would start on the refusal again.
2. **Change only the sign-in screens' default destination.** The sign-in screens are shared by the back office, the till and the investor portal, and the sidebar's name, "Go to the start page" and the not-found page all lead to `/`, so a person would still meet the refusal there later in the day.
3. **`/` itself sends each person to the first page of their own menu, from their permissions.** One rule for sign-in and for every link to the start; the menu already lists only what a person's permissions open, in the owner's order (F5b).

## Decision

Option 3.

- **The menu as data** (`routing/menu.ts`): each destination's key, path and permission in sidebar order, without icons. `nav.ts` adds the icons for the sidebar; a test keeps the two one list.
- **The dashboard is in a person's menu only with `rpt.dashboard.owner`** (`DASHBOARD_PERMISSION`). For anyone else it is not offered, and their breadcrumbs start at the page's own section instead of a "Dashboard" crumb that would lead elsewhere.
- **`firstPage(can)`** is the first destination of a person's menu, Settings when nothing else is offered (it needs no permission). With the owner's order this gives the Owner `/`, a Cashier `/pos` (the till is the first item a Cashier holds) and a Driver `/driver`, from the same rule as everyone else.
- **`/` is `StartPage`:** the dashboard when `firstPage` is `/`, otherwise a replacing redirect to the first page. Only the Owner downloads the dashboard's code. A `next` the person was going to still wins over the start page.
- **The till's "Back office" button** goes to `firstBackOfficePage(can)`, the first menu page that is not the till. For a Cashier `/` is the till, so the button would otherwise come straight back.
- The dashboard keeps its own permission-denied state, as every screen keeps its four states; no menu or sign-in now leads a person without the permission to it.

## Consequences

- The menu's order is now also each role's start page. With the fake API's roles: the Manager and the Accountant start on Approvals, Sales on Orders, the Storekeeper on Picking, the Farm hand on Weights. Reordering the menu changes them; `menu.test.ts` names each one, so a reorder is a visible decision.
- **Amended 2026-12-03 (the owner):** Labels moved from the Stock group into Catalogue, beside Products, so the Farm hand starts on Weights instead of Labels. No other role's start changed; `menu.test.ts` and `start-page.spec.ts` prove it.
- The till's bundle carries the menu data (no icons) for its "Back office" button.
- Revisit if the owner wants a role to start somewhere its menu does not put first: that would be a per-role start setting, which this deliberately avoids.
