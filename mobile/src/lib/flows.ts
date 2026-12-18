import type { Account, Expense, Income } from "./data";

/**
 * A month as money moving between accounts: what leaves each payment account
 * (so what has to be on it), what lands on each account, and what each person
 * has left once their accounts are covered.
 *
 * Every expense in the month counts, whatever its paid mark says: the app no
 * longer shows or changes that mark.
 */
export type AccountFlow = {
  key: string;
  id: number | null;
  name: string;
  owner: string | null;
  /** The account this one is topped up from, when that was set up on the website. */
  fundedBy: string | null;
  /** Whose budget it counts toward: the owner of the account at the start of the funding chain. */
  person: string;
  /** What lands on it this month. */
  in: number;
  /** What is paid from it this month. */
  out: number;
  /** What has to be moved onto it: what goes out, less what lands on it by itself. */
  need: number;
  expenses: Expense[];
  incomes: Income[];
};

export type PersonFlow = {
  key: string;
  name: string;
  in: number;
  out: number;
  left: number;
  accounts: AccountFlow[];
};

export type Flows = {
  /** Accounts that something is paid from, the biggest first. */
  paying: AccountFlow[];
  people: PersonFlow[];
  in: number;
  out: number;
  /** What has to be moved onto payment accounts in total. */
  need: number;
};

const NO_ACCOUNT = "No account";

export function buildFlows(expenses: Expense[], incomes: Income[], accounts: Account[]): Flows {
  const known = new Map(accounts.map((account) => [account.id, account]));

  /** The account at the start of the funding chain (itself when nothing funds it). A loop ends where it started. */
  const root = (id: number): Account | undefined => {
    const seen = new Set<number>();
    let at = id;
    for (;;) {
      seen.add(at);
      const next = known.get(at)?.funded_by_account_id;
      if (next == null || !known.has(next)) return known.get(at);
      if (seen.has(next)) return known.get(id);
      at = next;
    }
  };

  const byKey = new Map<string, AccountFlow>();
  const flowOf = (id: number | null, fallback?: { name: string; owner_name?: string | null } | null): AccountFlow => {
    const key = id == null ? "none" : String(id);
    const existing = byKey.get(key);
    if (existing) return existing;
    const account = id == null ? undefined : known.get(id);
    const owner = (account?.owner_name ?? fallback?.owner_name ?? "").trim() || null;
    const funding = account?.funded_by_account_id != null ? known.get(account.funded_by_account_id) : undefined;
    const person = id == null ? NO_ACCOUNT : ((root(id)?.owner_name ?? "").trim() || owner || NO_ACCOUNT);
    const flow: AccountFlow = {
      key,
      id,
      name: id == null ? NO_ACCOUNT : (account?.name ?? fallback?.name ?? "Account"),
      owner,
      fundedBy: funding && funding.id !== id ? funding.name : null,
      person,
      in: 0,
      out: 0,
      need: 0,
      expenses: [],
      incomes: [],
    };
    byKey.set(key, flow);
    return flow;
  };

  for (const expense of expenses) {
    const flow = flowOf(expense.account_id ?? null, expense.account);
    flow.out += expense.amount ?? 0;
    flow.expenses.push(expense);
  }
  for (const income of incomes) {
    const flow = flowOf(income.account_id ?? null);
    flow.in += income.amount ?? 0;
    flow.incomes.push(income);
  }

  const all = [...byKey.values()];
  for (const flow of all) {
    flow.need = Math.max(0, flow.out - flow.in);
    flow.expenses.sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0) || b.id - a.id);
  }

  // "Kamiar" and "KAMIAR" are one person.
  const people = new Map<string, PersonFlow>();
  for (const flow of all) {
    const key = flow.person.toUpperCase();
    const person = people.get(key) ?? { key, name: flow.person, in: 0, out: 0, left: 0, accounts: [] };
    person.in += flow.in;
    person.out += flow.out;
    person.accounts.push(flow);
    people.set(key, person);
  }
  for (const person of people.values()) {
    person.left = person.in - person.out;
    person.accounts.sort((a, b) => b.out - a.out || b.in - a.in);
  }

  return {
    paying: all.filter((flow) => flow.out > 0).sort((a, b) => b.out - a.out),
    // People with income first, then by how much moves; the catch-all last.
    people: [...people.values()]
      .filter((person) => person.in > 0 || person.out > 0)
      .sort((a, b) => Number(a.name === NO_ACCOUNT) - Number(b.name === NO_ACCOUNT) || Number(b.in > 0) - Number(a.in > 0) || b.in + b.out - (a.in + a.out)),
    in: all.reduce((sum, flow) => sum + flow.in, 0),
    out: all.reduce((sum, flow) => sum + flow.out, 0),
    need: all.reduce((sum, flow) => sum + flow.need, 0),
  };
}
