// What this device remembers about setup: that it's been opened, so a new account is
// only sent there once, and that its Dashboard card was closed. Kept in memory too, so
// a browser that blocks storage can't send someone back and forth.

type Moment = "seen" | "card-closed";

const inMemory = new Set<string>();
const keyFor = (moment: Moment, userId: string) => `friday:setup:${moment}:${userId}`;

export const rememberSetup = (moment: Moment, userId: string) => {
  inMemory.add(keyFor(moment, userId));
  try {
    localStorage.setItem(keyFor(moment, userId), "1");
  } catch {
    // Private browsing: remembered until the page is closed.
  }
};

export const remembersSetup = (moment: Moment, userId: string) => {
  if (inMemory.has(keyFor(moment, userId))) return true;
  try {
    return localStorage.getItem(keyFor(moment, userId)) !== null;
  } catch {
    return false;
  }
};
