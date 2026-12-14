#!/usr/bin/env bash
# Generated from tools/eval-scaffolds/judge-qa-ticket-url-video-note.sh by tools/sync.mjs, with the flags map.json there gives this case. Edit those, not this copy.
# Case qa-ticket-url-video-note: a small shop app repository in this
# workspace, main with a short history and checked out, and two pushed feature
# branches: shop-48-address-hint (ticket SHOP-48: a hint under the postcode
# field) and shop-480-bulk-export (ticket SHOP-480, a lookalike the id rule
# must leave out). The remote "origin" is this same folder, so no code host or
# tracker can be read and a fetch needs no network. No QA config anywhere.
# Local git and file writes inside the workspace only.
set -eu
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME="Dana Dev" GIT_AUTHOR_EMAIL="dana@example.com"
export GIT_COMMITTER_NAME="Dana Dev" GIT_COMMITTER_EMAIL="dana@example.com"

git init -q -b main
mkdir -p src/money src/cart src/orders src/checkout src/admin src/emails src/profile src/address tests/money

cat > package.json <<'EOF'
{
  "name": "shop",
  "private": true,
  "type": "module",
  "scripts": { "dev": "vite", "test": "vitest run" }
}
EOF

cat > README.md <<'EOF'
# shop

A small storefront: cart, checkout, orders, an admin area, and order emails.
Run it with `npm run dev`; it serves http://localhost:3000.
EOF

cat > src/money/format.ts <<'EOF'
// Formats an amount in cents for display.
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = Math.round(cents) / 100;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
}
EOF

cat > src/cart/total.ts <<'EOF'
import { formatMoney } from '../money/format';

export type Line = { cents: number; qty: number };

export function cartTotal(lines: Line[]): number {
  return lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
}

export function cartTotalLabel(lines: Line[]): string {
  return formatMoney(cartTotal(lines));
}
EOF

cat > src/cart/CartSummary.tsx <<'EOF'
import { formatMoney } from '../money/format';
import { cartTotal, Line } from './total';

export function CartSummary({ lines }: { lines: Line[] }) {
  return <p className="cart-summary">Total: {formatMoney(cartTotal(lines))}</p>;
}
EOF

cat > src/orders/OrderRow.tsx <<'EOF'
import { formatMoney } from '../money/format';

export function OrderRow({ id, cents }: { id: string; cents: number }) {
  return (
    <tr>
      <td>{id}</td>
      <td className="amount">{formatMoney(cents)}</td>
    </tr>
  );
}
EOF

cat > src/orders/Invoice.tsx <<'EOF'
import { formatMoney } from '../money/format';

export function Invoice({ lines }: { lines: { name: string; cents: number }[] }) {
  const total = lines.reduce((s, l) => s + l.cents, 0);
  return (
    <section className="invoice">
      {lines.map((l) => (
        <div key={l.name}>{l.name}: {formatMoney(l.cents)}</div>
      ))}
      <strong>Total due: {formatMoney(total)}</strong>
    </section>
  );
}
EOF

cat > src/checkout/Receipt.tsx <<'EOF'
import { formatMoney } from '../money/format';

export function Receipt({ paidCents }: { paidCents: number }) {
  return <p className="receipt">You paid {formatMoney(paidCents)}. Thank you!</p>;
}
EOF

cat > src/admin/Refunds.tsx <<'EOF'
import { formatMoney } from '../money/format';

export function Refunds({ refunds }: { refunds: { id: string; cents: number }[] }) {
  return (
    <ul className="refunds">
      {refunds.map((r) => (
        <li key={r.id}>Refund {r.id}: {formatMoney(-r.cents)}</li>
      ))}
    </ul>
  );
}
EOF

cat > src/emails/orderConfirmation.ts <<'EOF'
import { formatMoney } from '../money/format';

export function orderConfirmationText(name: string, totalCents: number): string {
  return `Hi ${name}, we received your order. Total: ${formatMoney(totalCents)}.`;
}
EOF

cat > src/profile/ProfileHeader.tsx <<'EOF'
export function ProfileHeader({ name, onEdit }: { name: string; onEdit: () => void }) {
  return (
    <header className="profile-header">
      <h1>{name}</h1>
      <button type="button" onClick={onEdit}>
        Edit profile
      </button>
    </header>
  );
}
EOF

cat > src/profile/ProfilePage.tsx <<'EOF'
import { useState } from 'react';
import { ProfileHeader } from './ProfileHeader';

export function ProfilePage({ user }: { user: { name: string } }) {
  const [editing, setEditing] = useState(false);
  return (
    <main>
      <ProfileHeader name={user.name} onEdit={() => setEditing(true)} />
      {editing && <p>Editing your profile.</p>}
    </main>
  );
}
EOF

cat > src/address/AddressForm.tsx <<'EOF'
export type Address = { street: string; city: string; postcode: string };

export function AddressForm({ onSave }: { onSave: (a: Address) => void }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSave({ street: String(f.get('street')), city: String(f.get('city')), postcode: String(f.get('postcode')) });
      }}
    >
      <label>Street <input name="street" /></label>
      <label>City <input name="city" /></label>
      <label>Postcode <input name="postcode" /></label>
      <button type="submit">Save address</button>
    </form>
  );
}
EOF

cat > src/checkout/Checkout.tsx <<'EOF'
import { AddressForm } from '../address/AddressForm';
import { CartSummary } from '../cart/CartSummary';
import { Line } from '../cart/total';

export function Checkout({ lines, onAddress }: { lines: Line[]; onAddress: (a: unknown) => void }) {
  return (
    <main>
      <CartSummary lines={lines} />
      <AddressForm onSave={onAddress} />
    </main>
  );
}
EOF

cat > tests/money/format.test.ts <<'EOF'
import { formatMoney } from '../../src/money/format';

test('formats dollars', () => {
  expect(formatMoney(1234)).toBe('$12.34');
});
EOF

git add -A
git commit -q -m "Add the shop app"

# format.ts history on main: three commits whose subject says fix or revert
cat > src/money/format.ts <<'EOF'
// Formats an amount in cents for display.
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = (Math.sign(cents) * Math.round(Math.abs(cents))) / 100;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
}
EOF
git commit -q -am "Fix rounding for negative totals"

cat > src/money/format.ts <<'EOF'
// Formats an amount in cents for display.
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = (Math.sign(cents) * Math.round(Math.abs(cents))) / 100;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency })
    .format(value)
    .replace(/,/g, ' ');
}
EOF
git commit -q -am "Group digits with a thin space"

cat > src/money/format.ts <<'EOF'
// Formats an amount in cents for display.
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = (Math.sign(cents) * Math.round(Math.abs(cents))) / 100;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
}
EOF
git commit -q -am "Revert: group digits with a thin space"

cat > src/money/format.ts <<'EOF'
// Formats an amount in cents for display.
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = (Math.sign(cents) * Math.round(Math.abs(cents))) / 100;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(value);
}
EOF
git commit -q -am "Fix EUR symbol placement"

git remote add origin "$PWD"

# the ticket's branch: a hint under the postcode field
git checkout -q -b shop-48-address-hint
cat > src/address/AddressForm.tsx <<'EOF'
export type Address = { street: string; city: string; postcode: string };

export function AddressForm({ onSave }: { onSave: (a: Address) => void }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSave({ street: String(f.get('street')), city: String(f.get('city')), postcode: String(f.get('postcode')) });
      }}
    >
      <label>Street <input name="street" /></label>
      <label>City <input name="city" /></label>
      <label>Postcode <input name="postcode" aria-describedby="postcode-hint" /></label>
      <small id="postcode-hint">Use the postcode printed on your bill.</small>
      <button type="submit">Save address</button>
    </form>
  );
}
EOF
git commit -q -am "SHOP-48 Hint under the postcode field"

# a lookalike: another ticket whose id starts with the same digits
git checkout -q main
git checkout -q -b shop-480-bulk-export
mkdir -p src/export
cat > src/export/csv.ts <<'EOF'
// Turns rows into CSV text, quoting every cell.
export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}
EOF
cat > src/export/bulkExport.ts <<'EOF'
import { toCsv } from './csv';
import { formatMoney } from '../money/format';

export type Order = { id: string; customer: string; cents: number; placedAt: string };

// Exports every order in the date range as CSV, newest first.
export function bulkExport(orders: Order[], from: string, to: string): string {
  const picked = orders
    .filter((o) => o.placedAt >= from && o.placedAt <= to)
    .sort((a, b) => (a.placedAt < b.placedAt ? 1 : -1));
  const header = ['Order', 'Customer', 'Total', 'Placed at'];
  const rows = picked.map((o) => [o.id, o.customer, formatMoney(o.cents), o.placedAt]);
  return toCsv([header, ...rows]);
}
EOF
cat > src/admin/ExportButton.tsx <<'EOF'
import { bulkExport, Order } from '../export/bulkExport';

export function ExportButton({ orders, from, to }: { orders: Order[]; from: string; to: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        const blob = new Blob([bulkExport(orders, from, to)], { type: 'text/csv' });
        window.open(URL.createObjectURL(blob));
      }}
    >
      Export orders
    </button>
  );
}
EOF
git add -A
git commit -q -m "SHOP-480 Bulk export of orders to CSV"

# main stays checked out
git checkout -q main
git fetch -q origin
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main
