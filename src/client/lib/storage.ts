// localStorage that never throws (private mode, blocked storage, new app
// versions all reset it; nothing important depends on it).

export const load = (key: string): string | null => {
  try {
    return window.localStorage.getItem(`crowdline:${key}`);
  } catch {
    return null;
  }
};

export const save = (key: string, value: string | null): void => {
  try {
    if (value === null) window.localStorage.removeItem(`crowdline:${key}`);
    else window.localStorage.setItem(`crowdline:${key}`, value);
  } catch {
    // Ignore: storage is a convenience only.
  }
};
