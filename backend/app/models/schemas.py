from pydantic import BaseModel, Field, EmailStr, field_validator
from datetime import datetime, date
from datetime import date as date_type  # alias: fields named "date" shadow the type inside a class body
from typing import Optional, List


# User Schemas
class UserBase(BaseModel):
    email: EmailStr
    full_name: str
    currency: str = "SEK"
    timezone: Optional[str] = "UTC"


class UserCreate(UserBase):
    password: str = Field(..., min_length=4)


class UserUpdate(BaseModel):
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    currency: Optional[str] = None
    timezone: Optional[str] = None
    password: Optional[str] = Field(None, min_length=4)
    is_active: Optional[bool] = None
    household_members: Optional[int] = None
    num_vehicles: Optional[int] = None
    housing_type: Optional[str] = None
    house_size_sqm: Optional[int] = None
    monthly_income_goal: Optional[float] = None
    monthly_savings_goal: Optional[float] = None


class UserResponse(UserBase):
    id: int
    is_active: bool
    is_superuser: bool
    created_at: datetime
    updated_at: datetime
    last_login: Optional[datetime] = None
    timezone: Optional[str] = None
    household_members: Optional[int] = None
    num_vehicles: Optional[int] = None
    housing_type: Optional[str] = None
    house_size_sqm: Optional[int] = None
    monthly_income_goal: Optional[float] = None
    monthly_savings_goal: Optional[float] = None

    class Config:
        from_attributes = True


# Token Schemas
class Token(BaseModel):
    access_token: str
    token_type: str
    refresh_token: Optional[str] = None
    expires_in: Optional[int] = None  # access-token lifetime in seconds


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenData(BaseModel):
    email: Optional[str] = None


# Expense Schemas
class ExpenseBase(BaseModel):
    date: date
    category_id: int
    subcategory_id: Optional[int] = None
    subcategory: Optional[str] = Field(None, max_length=50, description="Custom subcategory text (alternative to subcategory_id)")
    amount: Optional[float] = Field(None, ge=0)
    status: Optional[bool] = True


class ExpenseCreate(ExpenseBase):
    account_id: int = Field(..., description="Payment account from which expense is deducted (required)")

    class Config:
        json_schema_extra = {
            "example": {
                "date": "2025-01-15",
                "category_id": 1,
                "subcategory_id": 1,
                "amount": 100.0,
                "status": True,
                "account_id": 1
            }
        }


class ExpenseUpdate(BaseModel):
    # NOTE: annotated with the alias on purpose. "date: Optional[date] = None" makes pydantic
    # resolve the type to None (the default shadows the class name), which rejected every
    # real date with a 422 and made the date impossible to edit.
    date: Optional[date_type] = None
    category_id: Optional[int] = None
    subcategory_id: Optional[int] = None
    subcategory: Optional[str] = Field(None, max_length=50, description="Custom subcategory text (alternative to subcategory_id)")
    amount: Optional[float] = Field(None, ge=0)
    status: Optional[bool] = None
    account_id: Optional[int] = Field(None, description="Payment account from which expense is deducted")


class ExpenseResponse(BaseModel):
    id: int
    user_id: int
    date: date
    category_id: int
    subcategory_id: Optional[int] = None
    subcategory: Optional[str] = None  # custom free-text label, when no subcategory_id is set
    amount: Optional[float]
    status: Optional[bool]
    account_id: Optional[int] = Field(None, description="Payment account (optional for backward compatibility with old data)")
    # Include names for display
    category_name: Optional[str] = None
    subcategory_name: Optional[str] = None
    account_name: Optional[str] = None

    class Config:
        from_attributes = True


# Dashboard Schemas
class DashboardStats(BaseModel):
    total_expenses: float
    expense_count: int
    active_expense_count: int
    categories_summary: dict


class CategorySummary(BaseModel):
    category: str
    total_amount: float
    count: int


# Monthly Account Allocation Schemas
class AccountAllocation(BaseModel):
    account_id: Optional[int]
    account_name: Optional[str]
    owner_name: Optional[str]
    total_amount: float
    expense_count: int


class MonthlyAccountAllocation(BaseModel):
    year: int
    month: int
    total_expenses: float
    allocations: List[AccountAllocation]


# Category Schemas
class SubcategoryBase(BaseModel):
    name: str
    is_active: bool = True


class SubcategoryCreate(SubcategoryBase):
    category_id: int


class SubcategoryUpdate(BaseModel):
    name: Optional[str] = None
    is_active: Optional[bool] = None


class SubcategoryResponse(SubcategoryBase):
    id: int
    category_id: int

    class Config:
        from_attributes = True


class CategoryBase(BaseModel):
    name: str
    category_type: str = 'expense'  # expense, income, saving
    is_active: bool = True


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    category_type: Optional[str] = None
    is_active: Optional[bool] = None


class CategoryResponse(CategoryBase):
    id: int
    user_id: int
    subcategories: List[SubcategoryResponse] = []

    class Config:
        from_attributes = True


class CategoryWithStats(CategoryResponse):
    expense_count: int
    total_amount: float


# Payment Account Schemas
class AccountBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Payment account name (e.g., 'Main Bank Account', 'Credit Card')")
    owner_name: str = Field(..., min_length=1, max_length=100, description="Account owner name")


class AccountCreate(AccountBase):
    funded_by_account_id: Optional[int] = None


class AccountUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    owner_name: Optional[str] = Field(None, min_length=1, max_length=100)
    funded_by_account_id: Optional[int] = None


class AccountResponse(AccountBase):
    id: int
    user_id: int
    funded_by_account_id: Optional[int] = None

    class Config:
        from_attributes = True


class AccountWithStats(AccountResponse):
    expense_count: int
    total_amount: float


# Income Template Schemas (Recurring income sources)
class IncomeTemplateBase(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=100)
    current_amount: float = Field(..., ge=0)
    account_id: Optional[int] = None  # Default account income lands in (None = unassigned)


class IncomeTemplateCreate(IncomeTemplateBase):
    pass


class IncomeTemplateUpdate(BaseModel):
    source_name: Optional[str] = Field(None, min_length=1, max_length=100)
    current_amount: Optional[float] = Field(None, ge=0)
    is_active: Optional[bool] = None
    account_id: Optional[int] = None


class IncomeTemplateResponse(IncomeTemplateBase):
    id: int
    user_id: int
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Monthly Income Schemas (Actual income entries per month)
class MonthlyIncomeBase(BaseModel):
    month: str = Field(..., pattern=r'^\d{4}-\d{2}$')  # Format: YYYY-MM
    source_name: str = Field(..., min_length=1, max_length=100)
    amount: float = Field(..., ge=0)
    is_one_time: bool = False
    description: Optional[str] = Field(None, max_length=255)
    account_id: Optional[int] = None  # Account income lands in (None = unassigned)


class MonthlyIncomeCreate(BaseModel):
    month: str = Field(..., pattern=r'^\d{4}-\d{2}$')
    template_id: Optional[int] = None  # If from template
    source_name: str = Field(..., min_length=1, max_length=100)
    amount: float = Field(..., ge=0)
    is_one_time: bool = False
    description: Optional[str] = Field(None, max_length=255)
    account_id: Optional[int] = None


class MonthlyIncomeUpdate(BaseModel):
    source_name: Optional[str] = Field(None, min_length=1, max_length=100)
    amount: Optional[float] = Field(None, ge=0)
    description: Optional[str] = Field(None, max_length=255)
    account_id: Optional[int] = None


class MonthlyIncomeResponse(MonthlyIncomeBase):
    id: int
    user_id: int
    template_id: Optional[int]

    class Config:
        from_attributes = True


# Expense Template Schemas
class ExpenseTemplateBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    amount: float = Field(..., ge=0)
    category_id: int
    subcategory_id: Optional[int] = None
    account_id: Optional[int] = None


class ExpenseTemplateCreate(ExpenseTemplateBase):
    pass


class ExpenseTemplateUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    amount: Optional[float] = Field(None, ge=0)
    category_id: Optional[int] = None
    subcategory_id: Optional[int] = None
    account_id: Optional[int] = None
    is_active: Optional[bool] = None


class ExpenseTemplateResponse(ExpenseTemplateBase):
    id: int
    user_id: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
    # Include names for display
    category_name: Optional[str] = None
    subcategory_name: Optional[str] = None
    account_name: Optional[str] = None

    class Config:
        from_attributes = True


# Savings Account Schemas
class SavingsAccountBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Savings account name")
    account_type: str = Field(..., min_length=1, max_length=50, description="Account type (investment, crypto, bank_savings, etc.)")
    description: Optional[str] = Field(None, max_length=255)


class SavingsAccountCreate(SavingsAccountBase):
    # 1 = investment (counts toward invested/profit-loss), 0 = cash buffer.
    # If omitted, the service derives a default from account_type.
    is_investment: Optional[int] = None


class SavingsAccountUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    account_type: Optional[str] = Field(None, min_length=1, max_length=50)
    description: Optional[str] = Field(None, max_length=255)
    is_active: Optional[int] = None
    is_investment: Optional[int] = None


class SavingsAccountResponse(SavingsAccountBase):
    id: int
    user_id: int
    is_active: int
    is_investment: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Savings Transaction Schemas
class SavingsTransactionBase(BaseModel):
    transaction_type: str = Field(..., description="Transaction type: deposit, withdrawal, value_update")
    amount: float = Field(..., ge=0, description="Amount deposited/withdrawn or current value")
    transaction_date: datetime = Field(..., description="Date of transaction")
    notes: Optional[str] = Field(None, max_length=255)


class SavingsTransactionCreate(SavingsTransactionBase):
    account_id: int = Field(..., description="Savings account ID")


class SavingsTransactionUpdate(BaseModel):
    transaction_type: Optional[str] = None
    amount: Optional[float] = Field(None, ge=0)
    transaction_date: Optional[datetime] = None
    notes: Optional[str] = Field(None, max_length=255)


class SavingsTransactionResponse(SavingsTransactionBase):
    id: int
    account_id: int
    created_at: datetime

    class Config:
        from_attributes = True


class HomePortfolioChoice(BaseModel):
    """Which accounts the home screen shows by themselves: up to three investments and one savings account."""
    investment_ids: List[int] = Field(default_factory=list, max_length=3)
    savings_id: Optional[int] = None


# Savings Account with Stats
class SavingsAccountWithStats(SavingsAccountResponse):
    total_deposits: float
    total_withdrawals: float
    current_value: float
    profit_loss: float
    profit_loss_percentage: float
    transaction_count: int
    transactions: List[SavingsTransactionResponse] = []
