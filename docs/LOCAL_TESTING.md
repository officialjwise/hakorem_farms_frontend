# Testing everything on your Mac, against the real API

The deployment is on hold until you have tried every part on your own computer. This guide runs the console (the back office and the till), the shop and the investor portal against the API running on your Mac with the backend's demo data, not the mock. It is the frontend half: **the backend's own guide** starts the API, fills it with demo data and gives you a login for each role. Start that first.

How it works, in one paragraph: online, each app calls the API at `/api` on its own address, and the server in front sends those calls on to the API. Here each app's own local server does the same, sending `/api` on to the API at `http://localhost:3000`. So sign-in cookies stay on each app's own address, as they will online (ADR 0063).

## 1. Once: what the Mac needs

1. **Google Chrome.** Use Chrome for all of this: it keeps the sign-in cookies on a local address without a certificate. Safari may not.
2. **Node 22.** Check with `node --version` (22.12 or later, not 23). If it is missing, install Node 22 LTS from nodejs.org.
3. **pnpm**, the version the repository names. Turn on Node's own manager for it:

```bash
corepack enable
```

4. **The repository's packages**, from the frontend folder:

```bash
pnpm setup
```

5. **Chromium for the automated run** (section 5), once:

```bash
pnpm --filter @hakorem/e2e exec playwright install chromium
```

## 2. Tell the API about the three addresses

The API checks where every change comes from. The backend's guide sets the list of allowed addresses; it must hold these three:

| App                            | Address                 |
| ------------------------------ | ----------------------- |
| The console: back office, till | `http://localhost:4173` |
| The investor portal            | `http://127.0.0.1:4174` |
| The shop                       | `http://localhost:3100` |

The API itself stays on `http://localhost:3000`. The portal has `127.0.0.1` rather than `localhost` on purpose: a browser keeps cookies per address name, so the portal gets its own jar, as it does online at its own subdomain.

## 3. Build and start the three apps

With the API running, from the frontend folder:

```bash
pnpm build:local
```

```bash
pnpm serve:local
```

The first builds the three apps for the local API (a few minutes). The second checks the API answers, starts all three and prints their addresses; leave it running and stop it with Ctrl+C. Build again after you pull new frontend code.

| Open in Chrome              | What it is          |
| --------------------------- | ------------------- |
| `http://localhost:4173`     | The back office     |
| `http://localhost:4173/pos` | The till            |
| `http://127.0.0.1:4174`     | The investor portal |
| `http://localhost:3100`     | The shop            |

**The settings behind those commands**, in case you start an app by hand:

| App             | Build setting                                                  | Served by                                                          |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| Console         | `HK_API_BASE_URL=/api/v1`, `HK_SHOP_URL=http://localhost:3100` | `vite preview` on port 4173, forwarding `/api` to `localhost:3000` |
| Investor portal | `HK_API_BASE_URL=/api/v1`                                      | `vite preview --host 127.0.0.1` on port 4174, the same forwarding  |
| Shop            | `HK_API_BASE_URL=http://localhost:3100/api/v1`                 | `next start` on port 3100, the same forwarding                     |

## 4. Walk through each role

**One Chrome profile per person you play** (Chrome menu, Profiles, Add). Cookies belong to a profile, so the cashier on the till and the manager in the back office stay signed in side by side, and the shop's visitor is nobody on staff. A Guest window does for a quick look.

The logins come from the backend's guide. The Owner, the Manager, the Accountant and the investor sign in with a code from an authenticator app: at the first sign-in the screen shows a QR code to scan with your phone, and under it a Key to keep for the automated run (section 5).

**To test the till offline**, use Chrome's own switch: More tools, Developer tools, Network, then choose Offline. Turning off the Mac's Wi-Fi does not cut the till off from an API on the same Mac.

**Where each person lands after signing in** (ADR 0064): the Owner on the dashboard, the Cashier on the till's sale screen, the Driver on today's run, and everyone else on the first page of their own menu. Nobody but the Owner should ever see "The dashboard is for the owner", or a Dashboard item in their menu; if anyone does, write it down.

Tick each line as you go. Every failure should leave words on the screen saying what happened; a page that only flashes a message and forgets it, a figure that looks wrong, or a page you cannot read at phone width is worth writing down with the time.

### Owner (back office)

- [ ] Sign in with the password and the code. The dashboard shows today's figures.
- [ ] Approvals: open one that waits and approve or refuse it, with a reason.
- [ ] Users: add a staff member, give them a role at a branch. Sign in as them in another profile.
- [ ] Reports: run "Sales by day, channel and payment method" on screen, then as a PDF.
- [ ] Exception report: today's, every item in words.
- [ ] Settings: the business profile and system settings read correctly.

### Manager (back office, then the till)

- [ ] Stock on hand at your branch. Price lists: the active list and its prices.
- [ ] Cash registers: the registers and who is on them.
- [ ] On the device that will be the till, open `http://localhost:4173/pos`, choose "Set up this till", pick the register, confirm with your code. Press **Install this till**: the till gets its own icon and opens at the sale.
- [ ] Orders: take one online order from the shop (below) through picking and on to delivery.

### Cashier (the till)

- [ ] Sign in on the till. Open a shift with the float.
- [ ] Ring up an item by tapping it, one found by search, a weighed pack, and an animal by its tag.
- [ ] Take cash (the change is shown), then mobile money. Send the receipt by SMS; print it if a printer is set up.
- [ ] Hold a sale, start another, bring the held one back.
- [ ] A return against a receipt.
- [ ] Offline (Developer tools, Offline): make two sales. The header says they wait. Back online: "All sent".
- [ ] Reload the till while offline: it starts locked, and your PIN opens it.
- [ ] Close the shift: declare the cash counted before the till shows what it expected. A manager signs the close off.

### Sales (back office)

- [ ] Requests for quote: open one from the shop's quote form.
- [ ] Quotes: price it, send it, open its link in the customer's profile and accept it. It becomes an order.
- [ ] Business accounts: a buyer's credit, statement and ageing.

### Storekeeper (back office)

- [ ] Goods receipts: receive a delivery from a supplier.
- [ ] Transfers: send stock to another branch; receive it there, noting any shortfall.
- [ ] Stock takes: count a location blind, review the differences, post.
- [ ] Adjustments with a reason; lots and expiry; print labels.

### Farm hand (back office, on a phone)

- [ ] Weights: record an animal's weight.
- [ ] Health: record a treatment. Feed and rations: record a feed.
- [ ] Report a death, with a photograph.

### Driver (back office, on a phone)

- [ ] Today's run: the stops in order.
- [ ] A stop delivered with proof of delivery; another not delivered, with the reason.
- [ ] The cash collected on the run.

### Accountant (back office)

- [ ] Invoices and receipts: open one, its PDF; a credit note.
- [ ] Customer statements and ageing.
- [ ] Supplier invoices: enter one, prepare its payment.
- [ ] Reconciliation of payments; the accounting export.
- [ ] Scheduled reports: schedule one to yourself and to a colleague.

### Investor (the portal, `http://127.0.0.1:4174`)

- [ ] Sign in with the password, then set up the authenticator at the first sign-in.
- [ ] Capital, distributions, the statement and documents: only your own figures.
- [ ] Try `http://localhost:4173` in the same profile: you are not signed in there.

### A customer (the shop, `http://localhost:3100`)

- [ ] Browse a category, search, open a product.
- [ ] Add to the basket, check out with an address and a delivery slot, pay by a method the backend's guide says works locally.
- [ ] Open the tracking link the order gives.
- [ ] Ask for a quote with the quote form.

Photographs show only where the backend's demo data points them at something your Mac can reach; the online media address does not exist yet.

## 5. The automated run against the local API

```bash
pnpm test:e2e:local
```

It builds the three apps for the local API, starts them (or uses them if `pnpm serve:local` is already running), and runs `e2e/local/` in Chromium at phone width, 360 px:

- every staff role signs in, **lands on its own first page** (the Owner the dashboard, the Cashier the till, the Driver today's run, everyone else the first page of their menu), and opens **every page in its own menu**, each checked for an error on the page, the accessibility rules (axe) and sideways scroll;
- the till: a manager sets the browser up as a till, the cashier opens a shift, rings up one item, takes cash and sees the sale reach the server;
- the investor opens every page of the portal;
- a visitor finds a product, adds it to the basket (a real cart) and reaches checkout. Nothing is ordered.

**Before the first run**, copy the logins file and fill it in from the backend's guide:

```bash
cp e2e/.env.example e2e/.env.local
```

`e2e/.env.local` is never committed. For the roles that sign in with a code it needs the authenticator's secret: the **Key** the setup screen shows under the QR code ("If your phone cannot scan it…"), unless the backend's guide gives one. So when you set up the authenticator for the Owner, the Manager, the Accountant or the investor, scan the code with your phone **and** copy that Key into `e2e/.env.local`; the test then makes the same six-digit codes your phone does. Two optional lines name the till's register and an item sold by count; without them the test takes the first of each.

It checks the API is up and every role has a login before it opens a browser, and says what is missing. It uses one browser at a time and does not retry: the tests share one database. Each run sets up a new till device and opens a shift on it; revoke the test devices in Cash registers now and then.

This is not the mock suite. `pnpm test:e2e` scripts the API's answers to test every screen's every state; against real data those answers do not exist. The local run proves the screens work with what the real API sends.
