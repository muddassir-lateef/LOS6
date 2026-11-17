// Indie Coin numbers, with no imports, so the help wiki, the AI's server and the app all quote the
// same rules (the database enforces them: migrations 0032 and 0054). lib/coins.ts re-exports these.
export const START_COINS = 1000;
export const MIN_STAKE = 10;
export const VOTE_REWARD = 10;
/** The house adds this to every prediction's pot for its right callers (each gets at most their stake again from it). */
export const HOUSE_BONUS = 100;
/** ...and this on Grand Final predictions: the final-day jackpot. */
export const FINAL_JACKPOT = 2000;
/** Anyone under this (coins plus open stakes) is topped back up to it once a day. */
export const COMEBACK = 100;
/** The predictor-of-the-day bonus: fixed (lib/predictors.ts, migration 0054). */
export const PREDICTOR_BONUS = 250;
