// Indie Coin numbers, with no imports, so the help wiki, the AI's server and the app all quote the
// same rules (the database enforces them: migration 0032). lib/coins.ts re-exports these.
export const START_COINS = 1000;
export const MIN_STAKE = 10;
export const VOTE_REWARD = 10;
/** Right callers always get at least this many times their stake back. */
export const MIN_ODDS = 1.5;
/** Default predictor-of-the-day bonus (lib/predictors.ts). */
export const PREDICTOR_BONUS = 250;
