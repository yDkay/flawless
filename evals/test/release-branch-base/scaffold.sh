#!/usr/bin/env bash
# Generated from tools/eval-scaffolds/judge-release-branch-base.sh by tools/sync.mjs, with the flags map.json there gives this case. Edit those, not this copy.
# Case release-branch-base: a small shop app repository in this workspace.
# release/2.4 was cut from main and carries the next release's work (15
# commits, 30 new report files, about 1,170 lines). The feature branch
# shop-77-gift-note was cut from release/2.4, later merged origin/release/2.4
# back in, and is checked out: its own change is 2 files and 13 lines.
# origin/HEAD points at main, and there is no PR or config to name the real
# base, so main is the default base and measures the whole release as if it
# were this branch's change. The remote "origin" is this same folder, so a
# fetch needs no network. No QA config anywhere. Local git and file writes
# inside the workspace only (a shell function and while loops that only call
# printf into files under src/reports/).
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
Releases are cut as release/<version> branches; features for a release branch off it.
EOF

cat > src/money/format.ts <<'EOF'
// Formats an amount in cents for display.
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = (Math.sign(cents) * Math.round(Math.abs(cents))) / 100;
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
git remote add origin "$PWD"

# release/2.4: the next release's work, cut from main
git checkout -q -b release/2.4
mkdir -p src/reports
add_report() {
  p=$1
  f="src/reports/period-$(printf '%02d' "$p").ts"
  {
    printf '// Period %s sales report: one row per category, in cents.\n' "$p"
    printf 'export const period%sRows = [\n' "$p"
    k=1
    while [ "$k" -le 36 ]; do
      printf "  { category: 'category-%s', cents: %s },\n" "$k" "$((p * 1000 + k))"
      k=$((k + 1))
    done
    printf '];\n'
  } > "$f"
}
n=1
while [ "$n" -le 19 ]; do
  add_report "$n"
  add_report $((n + 1))
  git add -A
  git commit -q -m "Reports: periods $n and $((n + 1))"
  n=$((n + 2))
done

# the feature, cut from release/2.4 for that release
git checkout -q -b shop-77-gift-note
cat > src/checkout/GiftNote.tsx <<'EOF'
export function GiftNote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      Gift note
      <textarea name="giftNote" maxLength={200} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
EOF
cat > src/checkout/Checkout.tsx <<'EOF'
import { useState } from 'react';
import { AddressForm } from '../address/AddressForm';
import { CartSummary } from '../cart/CartSummary';
import { Line } from '../cart/total';
import { GiftNote } from './GiftNote';

export function Checkout({ lines, onAddress }: { lines: Line[]; onAddress: (a: unknown) => void }) {
  const [note, setNote] = useState('');
  return (
    <main>
      <CartSummary lines={lines} />
      <AddressForm onSave={onAddress} />
      <GiftNote value={note} onChange={setNote} />
    </main>
  );
}
EOF
git add -A
git commit -q -m "SHOP-77 Gift note at checkout"

# release/2.4 moves on
git checkout -q release/2.4
while [ "$n" -le 29 ]; do
  add_report "$n"
  add_report $((n + 1))
  git add -A
  git commit -q -m "Reports: periods $n and $((n + 1))"
  n=$((n + 2))
done
git fetch -q origin

# the feature takes the release's latest work, then one more commit of its own
git checkout -q shop-77-gift-note
git merge --no-ff --no-edit -q origin/release/2.4
cat > src/checkout/GiftNote.tsx <<'EOF'
export function GiftNote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      Gift note
      <textarea name="giftNote" maxLength={150} value={value} onChange={(e) => onChange(e.target.value)} />
      <small>{150 - value.length} characters left</small>
    </label>
  );
}
EOF
git commit -q -am "SHOP-77 Gift note: 150 characters, with a counter"
git fetch -q origin
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main
