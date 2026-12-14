#!/usr/bin/env bash
# Generated from tools/eval-scaffolds/judge-label-change-dev-repo-config.sh by tools/sync.mjs, with the flags map.json there gives this case. Edit those, not this copy.
# Case label-change-dev-repo-config: a small shop app repository in this
# workspace. main has a short history and carries the team's own QA config
# under .claude/qa/ (committed, never approved on this machine). The feature
# branch shop-41-profile-button-label is checked out: one button label changed
# in one file, a component one other file uses. The remote "origin" is this
# same folder, so a fetch needs no network. No personal QA config. Local git and
# file writes inside the workspace only.
set -eu
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME="Dana Dev" GIT_AUTHOR_EMAIL="dana@example.com"
export GIT_COMMITTER_NAME="Dana Dev" GIT_COMMITTER_EMAIL="dana@example.com"

git init -q -b main
mkdir -p src/money src/cart src/orders src/checkout src/admin src/emails src/profile src/address tests/money .claude/qa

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

# the team's QA config, committed to the repo by a teammate
cat > .claude/qa/qa.config.mjs <<'EOF'
// How the Flawless plugin tests the shop on a developer's machine. Local only.
export default {
  project: 'shop',
  audience: 'dev',
  app: {
    baseURL: 'http://localhost:3000',
    start: 'npm run dev',
    healthChecks: [
      { name: 'web', command: "curl -sf -m 5 http://localhost:3000/ >/dev/null" },
    ],
    ready: { path: '/', waitFor: 'main', timeoutMs: 60000 },
    servesWorkingTree: true,
  },
  users: {
    default: 'owner@example.com',
    list: [
      { id: 'owner@example.com', role: 'owner', note: 'seeded admin' },
      { id: 'viewer@example.com', role: 'viewer', note: 'seeded read-only member' },
    ],
  },
  async login({ page, user, baseURL }) {
    await page.goto(`${baseURL}/login`);
    await page.getByLabel('Email').fill(user);
    await page.getByLabel('Password').fill('seed-password');   // the seed value from seed/users.json
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(`${baseURL}/`);
    return user;
  },
  git: { remote: 'origin', base: 'main' },
  tracker: { kind: 'none' },
  codeHost: { kind: 'none' },
};
EOF

cat > .claude/qa/notes.md <<'EOF'
## Known failures
| Symptom | What fixes it | Whose step |
|---|---|---|
| A blank page after a dependency change | Restart the dev server | user |

## App quirks
- The profile page loads the user after the first paint.

## Words
- Use: profile, address, postcode, order, refund.

## Stakes
- `src/checkout/`: money is charged here; a wrong verdict costs the most.

## External services
- None.
EOF

git add -A
git commit -q -m "Add the team's QA config for Flawless"
git remote add origin "$PWD"

# the case: one label changed on a pushed feature branch, checked out
git checkout -q -b shop-41-profile-button-label
cat > src/profile/ProfileHeader.tsx <<'EOF'
export function ProfileHeader({ name, onEdit }: { name: string; onEdit: () => void }) {
  return (
    <header className="profile-header">
      <h1>{name}</h1>
      <button type="button" onClick={onEdit} aria-label="Edit your profile">
        Edit your profile
      </button>
    </header>
  );
}
EOF
git commit -q -am "SHOP-41 Clearer label on the profile edit button"
git fetch -q origin
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main
