import { apiJson } from "./api";

/** What the server sends, as far as the app reads it. */

export type ExpenseLine = {
  id: number;
  date: string;
  amount: number;
  paid: boolean;
  category_id: number;
  category_name: string;
  subcategory_name: string | null;
  account_name: string | null;
};

export type Insight = { kind: string; tone: string; title: string; detail: string; amount?: number; percent?: number; goal?: number };

export type HealthPart = { key: string; label: string; max: number; points: number; value: number | null; unit: string; hint: string };

export type Overview = {
  today: string;
  month: {
    year: number;
    month: number;
    day: number;
    days_in_month: number;
    income: number;
    spent: number;
    planned: number;
    unpaid_count: number;
    net: number;
    prev_spent: number;
    avg3_spent: number;
    projected_spend: number;
    cumulative: number[];
    prev_cumulative: number[];
    categories: { id: number; name: string; amount: number; prev: number; avg3: number }[];
    unpaid: ExpenseLine[];
    recent: ExpenseLine[];
    expense_count: number;
  };
  series: { year: number; month: number; income: number; expenses: number; net: number }[];
  /** What the recurring income and recurring bills add up to each month. */
  recurring: { income_total: number; income_count: number; expense_total: number; expense_count: number };
  wealth: {
    summary: { total_value: number; total_invested: number; total_profit_loss: number; profit_loss_percentage: number; total_buffer?: number; investment_value?: number; account_count: number };
    history: WealthPoint[];
    /** The accounts Home shows by themselves. Missing from a server that does not have them yet. */
    portfolios?: HomePortfolios | null;
  };
  health: { score: number; savings_rate: number | null; fixed_cost_ratio: number | null; buffer_months: number | null; parts: HealthPart[] };
  insights: Insight[];
};

export type Portfolio = {
  id: number;
  name: string;
  account_type: string;
  current_value: number;
  net_invested: number;
  profit_loss: number;
  profit_loss_percentage: number;
  /** Month-end value over the last year, oldest first. An older server sends none. */
  history?: { year: number; month: number; value: number; invested: number }[];
};

/** Up to three investments and one savings account, each with its own figures. Until the user has chosen, the largest. */
export type HomePortfolios = {
  investments: Portfolio[];
  savings: Portfolio | null;
  chosen: { investments: boolean; savings: boolean };
  available: { investments: number; savings: number };
  limits: { investments: number; savings: number };
};

export type WealthPoint = { year: number; month: number; value: number; invested: number; investment_value: number; buffer: number };

export type Expense = {
  id: number;
  amount: number | null;
  date: string;
  status: boolean;
  category_id: number;
  category_name?: string | null;
  subcategory_id: number | null;
  subcategory?: string | null;
  subcategory_obj?: { name: string } | null;
  account_id: number | null;
  account?: { name: string; owner_name?: string | null } | null;
};

export type Income = { id: number; source_name: string; amount: number; is_one_time?: boolean; description?: string | null; account_id?: number | null };

export type MonthData = {
  expenses: Expense[];
  incomes: Income[];
  income_total: { total: number } | null;
  comparison?: { prev_total: number; avg3_total: number; months_used: number; by_category: Record<string, { prev: number; avg3: number }> };
};

export type Category = { id: number; name: string; is_active?: boolean; category_type?: string | null; subcategories?: { id: number; name: string; is_active?: boolean }[] };
export type Account = { id: number; name: string; owner_name?: string | null; is_active?: boolean; funded_by_account_id?: number | null };

export type SavingsTransaction = { id: number; transaction_type: "deposit" | "withdrawal" | "value_update"; amount: number; transaction_date: string; notes: string | null };

export type SavingsAccount = {
  id: number;
  name: string;
  account_type: string;
  is_active: number;
  is_investment: number;
  total_deposits: number;
  total_withdrawals: number;
  current_value: number;
  profit_loss: number;
  profit_loss_percentage: number;
  transactions: SavingsTransaction[];
};

export function subcategoryOf(expense: Expense): string | null {
  return expense.subcategory_obj?.name ?? expense.subcategory ?? null;
}

export const loadOverview = () => apiJson<Overview>("/api/dashboard/overview");

/** What one month's expenses add up to: all of them, and the part that is paid. */
export type MonthTotal = { year: number; month: number; total: number; paid: number; count: number };

/** Every month with expenses in it, oldest first (for the month picker). */
export const loadMonthTotals = () => apiJson<MonthTotal[]>("/api/expenses/monthly/totals");

/** Every payment account, with the account each one is topped up from. */
export const loadAccounts = () => apiJson<Account[]>("/api/accounts/");

export const loadMonth = (year: number, month: number) => apiJson<MonthData>(`/api/expenses/monthly/all-data?year=${year}&month=${month}`);

/** The lists an expense is filed under: active categories with their subcategories, and payment accounts. */
/** How often each choice was used for an expense in the past year, most used first, and the names typed by hand. */
export type Usage = {
  categories: { id: number; count: number }[];
  subcategories: { id: number; count: number }[];
  accounts: { id: number; count: number }[];
  names: { name: string; category_id: number; count: number }[];
};
const NO_USAGE: Usage = { categories: [], subcategories: [], accounts: [], names: [] };

export type Choices = { categories: Category[]; accounts: Account[]; usage: Usage };

/** The account the last expense was paid from, kept while the app is open: the next one most likely is too. */
let lastAccount: number | null = null;
export const lastAccountUsed = (): number | null => lastAccount;
export function rememberAccount(id: number | null): void {
  lastAccount = id;
}

/** What an expense can be filed under and paid from, the most used first. */
export async function loadChoices(): Promise<Choices> {
  const [categories, accounts, usage] = await Promise.all([
    apiJson<Category[]>("/api/categories/"),
    apiJson<Account[]>("/api/accounts/"),
    // Only decides the order things are offered in: without it the lists are in name order.
    apiJson<Usage>("/api/expenses/usage").catch(() => NO_USAGE),
  ]);
  const byUse = <T extends { id: number; name: string }>(items: T[], counts: { id: number; count: number }[]): T[] => {
    const used = new Map(counts.map((entry) => [entry.id, entry.count]));
    return [...items].sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  };
  return {
    categories: byUse(
      categories
        // Income sources are categories too on the server; an expense is never filed under one.
        .filter((category) => category.is_active !== false && category.category_type !== "income")
        .map((category) => ({ ...category, subcategories: (category.subcategories ?? []).filter((sub) => sub.is_active !== false) })),
      usage.categories ?? [],
    ),
    accounts: byUse(
      accounts.filter((account) => account.is_active !== false),
      usage.accounts ?? [],
    ),
    usage: { ...NO_USAGE, ...usage },
  };
}

/** `subcategory` is a name typed by hand, used when the expense has no `subcategory_id`. */
export type ExpenseInput = { date: string; amount: number; category_id: number; subcategory_id: number | null; subcategory?: string | null; account_id: number; status: boolean };

export const createExpense = (input: ExpenseInput) => apiJson<Expense>("/api/expenses/", { json: input });
export const updateExpense = (id: number, patch: Partial<ExpenseInput>) => apiJson<Expense>(`/api/expenses/${id}`, { method: "PUT", json: patch });
export const deleteExpense = (id: number) => apiJson<void>(`/api/expenses/${id}`, { method: "DELETE" });

/** Create this month's rows from the recurring bills and recurring income. Resolves with how many were added. */
export async function fillMonth(year: number, month: number): Promise<number> {
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const [expenses, incomes] = await Promise.all([
    apiJson<unknown>(`/api/expenses/generate/${year}/${month}`, { method: "POST" }),
    apiJson<unknown>(`/api/incomes/generate/${key}`, { method: "POST" }).catch(() => []),
  ]);
  return (Array.isArray(expenses) ? expenses.length : 0) + (Array.isArray(incomes) ? incomes.length : 0);
}

export const loadSavings = () => apiJson<SavingsAccount[]>("/api/savings/accounts");
export const setHomePortfolios = (investmentIds: number[], savingsId: number | null) =>
  apiJson<HomePortfolios>("/api/savings/home", { method: "PUT", json: { investment_ids: investmentIds, savings_id: savingsId } });
export const loadWealthHistory = (months = 24) => apiJson<WealthPoint[]>(`/api/savings/history?months=${months}`);

export const addSavingsTransaction = (input: { account_id: number; transaction_type: SavingsTransaction["transaction_type"]; amount: number; notes?: string | null }) =>
  apiJson<SavingsTransaction>("/api/savings/transactions", { json: { ...input, transaction_date: new Date().toISOString() } });
