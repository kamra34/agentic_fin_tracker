# Financial Tracker

A full-stack financial tracker application built with FastAPI (backend) and Vite + React (frontend).

## Project Structure

```
agentic_fin_tracker/
├── backend/
│   ├── app/
│   │   ├── api/              # API endpoints
│   │   │   ├── transactions.py
│   │   │   ├── categories.py
│   │   │   └── dashboard.py
│   │   ├── models/           # Database models and schemas
│   │   │   ├── transaction.py
│   │   │   ├── category.py
│   │   │   └── schemas.py
│   │   ├── services/         # Business logic
│   │   │   ├── transaction_service.py
│   │   │   ├── category_service.py
│   │   │   └── dashboard_service.py
│   │   └── core/             # Core configuration
│   │       ├── config.py
│   │       └── database.py
│   ├── tests/
│   ├── main.py               # FastAPI application entry point
│   ├── requirements.txt      # Python dependencies
│   ├── .env                  # Environment variables
│   └── .env.example          # Example environment variables
├── frontend/
│   ├── src/
│   │   ├── components/       # Shell, charts, dialogs, command palette, assistant
│   │   ├── context/          # App-wide state: user, theme, privacy, toasts
│   │   ├── lib/              # API client, data cache, formatting, quick-add parser
│   │   ├── pages/            # Home, Month, Control, Insights, Wealth, Settings, Admin, auth
│   │   ├── styles/           # Design tokens (dark + light) and shared styles
│   │   ├── App.jsx           # Routes
│   │   └── main.jsx
│   ├── public/               # Icons and web app manifest
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   └── .env.example
├── venv/                     # Python virtual environment
├── .gitignore
└── README.md
```

## Setup Instructions

### Backend Setup

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```

2. Install Python dependencies (make sure venv is activated):
   ```bash
   # On Windows
   ..\venv\Scripts\activate

   # On Linux/Mac
   source ../venv/bin/activate

   # Install dependencies
   pip install -r requirements.txt
   ```

3. Configure environment variables:
   - Copy `.env.example` to `.env`
   - Update the `DATABASE_URL` with your PostgreSQL credentials
   - Update the `SECRET_KEY` with a secure key
   - Set `ANTHROPIC_API_KEY` to a Claude API key to switch the assistant on (the rest of the app works without it)

4. Run the FastAPI server:
   ```bash
   uvicorn main:app --reload --host 0.0.0.0 --port 8001
   ```

   The API will be available at `http://localhost:8001`
   API documentation at `http://localhost:8001/docs`

### Frontend Setup

1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   - Copy `.env.example` to `.env`
   - Set `VITE_API_URL` to the API's base URL (defaults to `http://localhost:8001`)

4. Run the development server:
   ```bash
   npm run dev
   ```

   The application will be available at `http://localhost:5174`

## Features

### Backend
- RESTful API with FastAPI
- PostgreSQL database integration
- SQLAlchemy ORM
- Pydantic for data validation
- CORS middleware for frontend communication
- Environment-based configuration

### Frontend
- React 18 with Vite, React Router, hand-built SVG charts
- Home overview: what is left this month, spending pace, money health score, insights
- Home opens with three rows, each drawn its own way: the monthly sum (income − recurring expenses = what is left, with a bar of how income splits and the savings rate), net worth with what it is made of beside all investments against what was put in over a year, and single portfolios each with its own trend (the phone app's Home has the same three as cards)
- Home also shows single portfolios beside the totals: up to three investments, each with its own value and return, and one savings account. "Choose" picks which (`PUT /api/savings/home`); until then the largest are shown
- Month view: money flow, one-tap "paid", recurring bills and income, per-account and per-person totals, CSV export
- Insights: trends, year-on-year per category, spending calendar, yearly cost of recurring bills
- Wealth: net worth history, allocation, one-step value check-in
- Control: recurring bills, income, payment accounts, categories, and savings and investment accounts, each in its own part of one page (in the sidebar, and in the bottom bar on a phone)
- Dark and light themes, privacy mode (blurs amounts), command palette (Ctrl/Cmd+K), one-line expense entry
- Phone layout with bottom navigation; installable as a web app
- Assistant: a full-page chat that answers from your own data and shows each step while it works (see below)
- Sessions stay signed in through refresh tokens (`POST /api/auth/refresh`)

### iPhone app (`mobile/`)
- Expo (React Native) app that uses the same server and account as the website
- Home, Month, Wealth and Control tabs, and a + button that adds an expense from anywhere, with a name you can type or pick and the most used categories and accounts first
- Control is where recurring bills, income, payment accounts, categories and savings accounts are added, changed and removed (the website has the same page under Control); Settings is behind the gear on Home and Control
- The Month screen leads with the money flows: what to put on each account and what each person has left, with the items behind each one a tap away
- Ask, in the middle of the tab bar: the assistant, with the same live view of the team at work, charts and saved chats as on the website
- The assistant's models can be changed from the phone too (the gear, then "Models and web research"; admins only)
- A month picker on the Month screen: years as small charts, months as tiles that show what each month cost
- The password is typed once; after that the app opens with Face ID, which can be switched off in the app's Settings
- Amounts can be hidden, and are covered in the app switcher while the lock is on
- Project notes, identifiers and how it ships to TestFlight: `mobile/AGENTS.md`

## The assistant

The Assistant page answers questions about your money in plain words. It runs on Claude, as a small team:

| Member | What it does | Default model |
|---|---|---|
| Coordinator | Reads the question, decides who to ask, writes the answer and draws charts | Claude Opus 5.5, medium effort |
| Data analyst | Looks things up in your data by writing its own database queries | Claude Sonnet 5.5, medium effort |
| Market researcher | Searches the web for current prices and rates | Claude Sonnet 5.5, low effort |
| Helper | Names each chat and suggests follow-up questions | Claude Haiku 5.5, low effort |

- **Switching it on:** set `ANTHROPIC_API_KEY` on the server (Railway: the service, then Variables). Until then the page says it is not connected.
- **Changing models:** Settings, then Assistant. An admin picks the model and effort for each member, switches web research on or off, and can test the connection. The choice is stored in the database and applies to everyone.
- **How it finds answers:** the coordinator starts with a briefing of your real category, account, income and savings names plus this month's headline figures, so loose wording maps to the right rows. The analyst gets a description of every table and column it may read.
- **What the analyst can touch:** only read-only views that hold the signed-in user's rows, one `SELECT` at a time, checked before it runs, with a time limit and a row limit (`backend/app/assistant/sql.py`, tests in `backend/tests/`).
- **What you see while it works:** every step streams to the page: who is working, on which model, the query being written, the rows it returned, web searches and their sources.
- **Chats are saved** per user (tables `chat_conversations`, `chat_messages`; settings in `assistant_settings`). The three tables are created automatically when the server starts.
- Code: `backend/app/assistant/` (team, prompts, query sandbox, engine), `backend/app/api/chat.py` (streaming endpoint), `frontend/src/pages/Assistant.jsx`.

Run the server tests with `python -m pytest tests -q` from `backend/`.

## API Endpoints

### Transactions
- `GET /api/transactions` - Get all transactions
- `POST /api/transactions` - Create a transaction
- `GET /api/transactions/{id}` - Get a specific transaction
- `PUT /api/transactions/{id}` - Update a transaction
- `DELETE /api/transactions/{id}` - Delete a transaction

### Categories
- `GET /api/categories` - Get all categories
- `POST /api/categories` - Create a category
- `GET /api/categories/{id}` - Get a specific category
- `DELETE /api/categories/{id}` - Delete a category

### Dashboard
- `GET /api/dashboard/stats` - Get dashboard statistics

## Technologies Used

### Backend
- FastAPI
- SQLAlchemy
- Pydantic
- PostgreSQL (psycopg2-binary)
- Uvicorn

### Frontend
- React
- Vite
- React Router
- CSS3

## Next Steps

1. Update the PostgreSQL connection in `backend/.env`
2. Create the database tables (will be done after reviewing existing PostgreSQL schema)
3. Start development with your existing PostgreSQL records
