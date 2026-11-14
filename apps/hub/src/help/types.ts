// The LOS6 help wiki (/help): short pages in Markdown, one topic each. The same text is shown in
// the app (/help, the dashboard's "?" buttons, the Crew guide tab) and given to Ask Shaheen and
// Copilot (server/assistant.ts), so the app, the guide and the AI never disagree.
//
// Markdown supported (components/HelpArticle.tsx): ## and ### headings, paragraphs, - and 1. lists,
// "- [ ]" checklists (ticks remembered for the day), | tables |, > notes, **bold**, *italic*,
// `keys` (shown as keycaps when short), [links](/help/slug). {site} becomes the site's address.

export type Audience = "everyone" | "crew" | "organisers";
export type HelpPage = {
  slug: string;
  title: string;
  audience: Audience;
  /** one line, shown in lists and search results */
  summary: string;
  /** extra words people might search for */
  keywords?: string;
  body: string;
};

export const AUDIENCES: { id: Audience; label: string; hint: string }[] = [
  { id: "everyone", label: "Spectators & players", hint: "The app, predictions, Indie Coins, photos, the draft" },
  { id: "crew", label: "Broadcast crew", hint: "The dashboard, running a match, replays, polls, TVs" },
  { id: "organisers", label: "Organisers", hint: "Before, during and after the event" },
];
