// 30 short, branded grey-subtext phrases used under recommendation dish descriptions.
// Picked once per recommendation result (in state) so render is stable.

export const RECOMMENDATION_GREY_PHRASES: string[] = [
  "Tuned to your profile",
  "A Sage-approved match",
  "Plays nicely with your goals",
  "Reads well across the menu",
  "A confident, easy yes",
  "Lands cleanly with your style",
  "A thoughtful midweek pick",
  "Quietly punches above its weight",
  "Sage's gut says go for it",
  "Fits the moment you're in",
  "Balanced where it counts",
  "Familiar, but not boring",
  "A clean little win",
  "Built for how you eat",
  "Sage gave this one a nod",
  "Easy on the system, big on flavor",
  "A solid, no-regret order",
  "Reads cozy without the crash",
  "An honest, well-made choice",
  "Tastes like it's on your team",
  "Worth the order in our books",
  "Comfortable confidence on a plate",
  "A thoughtful crowd-pleaser",
  "Plays to your strengths",
  "Sage-tested, profile-approved",
  "Clean, calm, satisfying",
  "Hits the sweet spot tonight",
  "An easy lean-in",
  "Quietly impressive",
  "A grounded, smart pick",
];

/** Pick `count` distinct phrases at random. Falls back gracefully if not enough. */
export function pickGreyPhrases(count: number): string[] {
  const pool = [...RECOMMENDATION_GREY_PHRASES];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    if (pool.length === 0) pool.push(...RECOMMENDATION_GREY_PHRASES);
    const idx = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

// Hard-set labels under recommendation names by rank (#1, #2, #3).
export const RANK_LABEL_BY_RANK: Record<number, string> = {
  1: "🥇 Best fit right now",
  2: "👨‍🍳 Worth your fork",
  3: "✨ Sleeper pick",
};
