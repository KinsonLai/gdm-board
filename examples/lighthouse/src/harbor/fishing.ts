// Example code file: the "Catch fish" card points here with  ref: src/harbor/fishing.ts, Harbor.cast;
export class Harbor {
  /** Casts the line; bigger fish bite at night. */
  cast(isNight: boolean): number {
    const base = 1 + Math.floor(Math.random() * 3);
    return isNight ? base * 2 : base;
  }
}
