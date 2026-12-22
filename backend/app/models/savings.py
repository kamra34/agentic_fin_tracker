from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Enum, UniqueConstraint
from sqlalchemy.orm import relationship
from datetime import datetime
from app.core.database import Base
import enum


class TransactionType(str, enum.Enum):
    DEPOSIT = "deposit"  # Money added to savings
    WITHDRAWAL = "withdrawal"  # Money taken out
    VALUE_UPDATE = "value_update"  # Current value update (for calculating profit/loss)


class SavingsAccount(Base):
    """
    Represents a savings/investment account
    Examples: Avanza, Binance, Bank Savings Account, etc.
    """
    __tablename__ = "savings_accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String(100), nullable=False)  # e.g., "Avanza ISK", "Binance", "Nordea Savings"
    account_type = Column(String(50), nullable=False)  # e.g., "investment", "crypto", "bank_savings"
    description = Column(String(255), nullable=True)  # Optional notes
    is_active = Column(Integer, default=1)  # 1 = active, 0 = inactive
    # 1 = counts toward Total Invested & Total Profit/Loss (real investment);
    # 0 = cash buffer (value still counts toward Total Portfolio Value only)
    is_investment = Column(Integer, default=1)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="savings_accounts")
    transactions = relationship("SavingsTransaction", back_populates="account", cascade="all, delete-orphan")


class SavingsTransaction(Base):
    """
    Represents transactions in a savings account
    - Deposits: Money you add to the account
    - Withdrawals: Money you take out
    - Value Updates: Current market value updates for profit/loss calculation
    """
    __tablename__ = "savings_transactions"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(Integer, ForeignKey("savings_accounts.id"), nullable=False)
    transaction_type = Column(String(20), nullable=False)  # deposit, withdrawal, value_update
    amount = Column(Float, nullable=False)  # Amount deposited/withdrawn or current value
    transaction_date = Column(DateTime, nullable=False)
    notes = Column(String(255), nullable=True)  # Optional description
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    account = relationship("SavingsAccount", back_populates="transactions")


class HomePortfolio(Base):
    """
    A savings or investment account the user chose to see by itself on the home screen.
    At most three investments and one savings account per user (the service enforces it).
    A table of its own, so that nothing about savings_accounts had to change.
    """
    __tablename__ = "home_portfolios"
    __table_args__ = (UniqueConstraint("user_id", "savings_account_id", name="uq_home_portfolio"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    savings_account_id = Column(Integer, ForeignKey("savings_accounts.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
