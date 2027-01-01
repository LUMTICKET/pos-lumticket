# Lumticket Agent POS

A Next.js app for Lumticket agents. An agent sells and prints bus and event tickets for customers at the counter. It is for customers who have no phone or who cannot use a phone to buy a ticket. The agent takes the payment on the customer's behalf, then prints the ticket.

The payment flow is the same as the customer website:

1. The agent picks the trip or event, the seats (or quantity) and types the passenger name.
2. The agent types the mobile money number to charge (the customer's number, or the agent's own number when the customer has no phone).
3. PayChangu sends a mobile-money PIN prompt to that phone. The customer (or the agent) approves it on the phone.
4. PayChangu confirms the payment. The ticket is issued, the agent sees it, and prints it.

The agent never types a mobile-money PIN in this app.

## Sign in

The agent signs in with the email and the password that Lumticket emailed when the admin created the agent. Only active agents can use this app:

- A normal account (business owner or customer) is refused.
- A suspended agent cannot sign in, and cannot use sales or ticket pages.

## Pages

- `/login` — agent email and password sign in.
- `/pos` — the POS counter:
  - **Sell** — Buses and Events tabs. Pick a service, pick seats or ticket type, enter passenger name and the phone to charge, then **Take payment**. The app waits for PayChangu, then shows the ticket with a **Print ticket** button.
  - **Today** — sales totals and the list of recent sales. Click a sale to view and print its ticket again.
  - **Lock** — sign out.

There is no scanning in this app. It only sells and prints.

## Run locally

```bash
cd agent-pos
npm install
cp .env.example .env.local     # then set NEXT_PUBLIC_API_URL (e.g. http://127.0.0.1:3000 for a local API)
npm run dev
```

Open http://localhost:3001.

## Build and deploy

```bash
npm run build
npm run start
```

Set `NEXT_PUBLIC_API_URL` to your API URL (for example `https://api.lumticket.com`) at build time. This app talks only to the Lumticket API; it has no database of its own. Suggested URL: `pos.lumticket.com`.

## API endpoints used

- `POST /api/auth/login`, `POST /api/auth/2fa`, `POST /api/auth/logout` (existing)
- `GET /api/agent-pos/me` — the signed-in agent and counter
- `POST /api/agent-pos/sales` — start a bus or event sale and send the mobile-money prompt
- `GET /api/agent-pos/sales/:paymentId` — poll the payment and issue the ticket
- `GET /api/agent-pos/sales` — recent sales of this agent
- `GET /api/agent-pos/tickets/:reference` and `.../image?i=` — ticket details and printable PNG
- `GET /api/catalog/routes`, `/api/catalog/schedules`, `/api/catalog/schedules/:id/seats`, `/api/catalog/events` — public catalog (existing)
