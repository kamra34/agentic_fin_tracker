/**
 * Where the FinTrack server lives: the FastAPI backend on Railway, without a
 * trailing slash. Not the website's address.
 *
 * EXPO_PUBLIC_API_URL replaces it for local testing (see "Checking your work
 * without an iPhone" in AGENTS.md).
 */
const PRODUCTION_API_URL = "https://agenticfintracker-production.up.railway.app";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || PRODUCTION_API_URL).replace(/\/+$/, "");
