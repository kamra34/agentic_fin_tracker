import { apiJson } from "./api";
import type { Income, SavingsAccount } from "./data";

/**
 * What the money is organised by: recurring bills, income that arrives every
 * month, payment accounts, categories, and savings accounts. The same server
 * calls as the website's Setup and Wealth pages.
 */

const send = <T>(method: "POST" | "PUT", path: string, json: unknown) => apiJson<T>(path, { method, json });
const remove = (path: string) => apiJson<void>(path, { method: "DELETE" });

/** A bill that comes back every month. "Add recurring" on a month copies the active ones in. */
export type Bill = {
  id: number;
  name: string;
  amount: number;
  category_id: number;
  subcategory_id: number | null;
  account_id: number | null;
  is_active: boolean;
  category_name?: string | null;
  subcategory_name?: string | null;
  account_name?: string | null;
};
export type BillInput = { name: string; amount: number; category_id: number; subcategory_id: number | null; account_id: number | null };

export const loadBills = async () => (await apiJson<Bill[]>("/api/expenses/templates")).filter((bill) => bill.is_active !== false);
export const saveBill = (id: number | null, input: BillInput) => (id === null ? send<Bill>("POST", "/api/expenses/templates", input) : send<Bill>("PUT", `/api/expenses/templates/${id}`, input));
export const deleteBill = (id: number) => remove(`/api/expenses/templates/${id}`);

/** Income that arrives every month, such as a salary. */
export type IncomeSource = { id: number; source_name: string; current_amount: number; account_id: number | null; is_active: boolean };
export type IncomeSourceInput = { source_name: string; current_amount: number; account_id: number | null };

export const loadIncomeSources = async () => (await apiJson<IncomeSource[]>("/api/incomes/templates")).filter((source) => source.is_active !== false);
export const saveIncomeSource = (id: number | null, input: IncomeSourceInput) =>
  id === null ? send<IncomeSource>("POST", "/api/incomes/templates", input) : send<IncomeSource>("PUT", `/api/incomes/templates/${id}`, input);
export const deleteIncomeSource = (id: number) => remove(`/api/incomes/templates/${id}`);

/** A payment account, with how much has been paid from it in all. */
export type PayAccount = { id: number; name: string; owner_name: string; funded_by_account_id: number | null; expense_count: number; total_amount: number };
export type PayAccountInput = { name: string; owner_name: string; funded_by_account_id: number | null };

export const loadPayAccounts = () => apiJson<PayAccount[]>("/api/accounts/with-stats");
export const savePayAccount = (id: number | null, input: PayAccountInput) => (id === null ? send<PayAccount>("POST", "/api/accounts/", input) : send<PayAccount>("PUT", `/api/accounts/${id}`, input));
export const deletePayAccount = (id: number) => remove(`/api/accounts/${id}`);

export type Sub = { id: number; name: string; is_active?: boolean };
export type CategoryStats = { id: number; name: string; category_type?: string | null; expense_count: number; total_amount: number; subcategories: Sub[] };

export const loadCategoryStats = async () =>
  (await apiJson<CategoryStats[]>("/api/categories/with-stats")).map((category) => ({ ...category, subcategories: (category.subcategories ?? []).filter((sub) => sub.is_active !== false) }));
export const createCategory = (name: string) => send<unknown>("POST", "/api/categories/", { name, category_type: "expense" });
export const renameCategory = (id: number, name: string) => send<unknown>("PUT", `/api/categories/${id}`, { name });
export const deleteCategory = (id: number) => remove(`/api/categories/${id}`);
export const createSub = (categoryId: number, name: string) => send<unknown>("POST", "/api/categories/subcategories", { name, category_id: categoryId });
export const renameSub = (id: number, name: string) => send<unknown>("PUT", `/api/categories/subcategories/${id}`, { name });
export const deleteSub = (id: number) => remove(`/api/categories/subcategories/${id}`);

/** The kinds of savings account, the same list as the website. Some count as investments from the start. */
export const SAVINGS_TYPES = [
  { value: "bank_savings", label: "Bank savings", investment: false },
  { value: "investment", label: "Investment", investment: true },
  { value: "stocks", label: "Stocks", investment: true },
  { value: "pension", label: "Pension", investment: true },
  { value: "crypto", label: "Crypto", investment: true },
  { value: "cash", label: "Cash", investment: false },
  { value: "other", label: "Other", investment: false },
] as const;

export type SavingsInput = { name: string; account_type: string; description: string | null; is_investment: 0 | 1 };

export const saveSavingsAccount = (id: number | null, input: SavingsInput) =>
  id === null ? send<SavingsAccount>("POST", "/api/savings/accounts", input) : send<SavingsAccount>("PUT", `/api/savings/accounts/${id}`, input);
export const deleteSavingsAccount = (id: number) => remove(`/api/savings/accounts/${id}`);

/** Income in one month: the copy of a recurring source, or a one-off such as a bonus. */
export type MonthIncomeInput = { source_name: string; amount: number; account_id: number | null };

export const addMonthIncome = (month: string, input: MonthIncomeInput) => send<Income>("POST", "/api/incomes/monthly", { ...input, month, is_one_time: true });
export const updateMonthIncome = (id: number, input: MonthIncomeInput) => send<Income>("PUT", `/api/incomes/monthly/${id}`, input);
export const deleteMonthIncome = (id: number) => remove(`/api/incomes/monthly/${id}`);
